//! Property tree de Factorio et fichier `mod-settings.dat`.
//!
//! `mod-settings.dat` : version du jeu (4 × u16), un octet (0), puis un property tree : un
//! dictionnaire à trois entrées (`startup`, `runtime-global`, `runtime-per-user`) qui associe à
//! chaque nom de réglage un dictionnaire `{ value = … }` (voir tools/spike/RESULTS.md).
//!
//! Chaque nœud : type (u8), drapeau « any-type » (u8), puis le contenu. Les chaînes ont un octet
//! « vide », puis une longueur sur 1 octet (ou 0xFF suivi d'un u32) et les octets UTF-8. Les
//! dictionnaires gardent leur ordre pour que lecture puis écriture redonnent les mêmes octets.

use anyhow::{Result, anyhow, bail};
use serde_json::{Map, Value, json};

#[derive(Clone, Debug, PartialEq)]
pub enum Tree {
    None,
    Bool(bool),
    Double(f64),
    String(String),
    List(Vec<Tree>),
    Dict(Vec<(String, Tree)>),
    Int(i64),
    UInt(u64),
}

/// Sections de `mod-settings.dat`, dans l'ordre où le jeu les écrit.
pub const SECTIONS: [&str; 3] = ["startup", "runtime-global", "runtime-per-user"];

const MAX_DEPTH: usize = 64;

impl Tree {
    pub fn get(&self, key: &str) -> Option<&Tree> {
        match self {
            Tree::Dict(d) => d.iter().find(|(k, _)| k == key).map(|(_, v)| v),
            _ => None,
        }
    }

    pub fn get_mut(&mut self, key: &str) -> Option<&mut Tree> {
        match self {
            Tree::Dict(d) => d.iter_mut().find(|(k, _)| k == key).map(|(_, v)| v),
            _ => None,
        }
    }

    /// Insère ou remplace une entrée (le nœud devient un dictionnaire s'il ne l'était pas).
    pub fn insert(&mut self, key: &str, value: Tree) {
        if !matches!(self, Tree::Dict(_)) {
            *self = Tree::Dict(Vec::new());
        }
        let Tree::Dict(d) = self else { unreachable!() };
        match d.iter_mut().find(|(k, _)| k == key) {
            Some((_, v)) => *v = value,
            None => d.push((key.to_string(), value)),
        }
    }

    pub fn remove(&mut self, key: &str) -> Option<Tree> {
        let Tree::Dict(d) = self else { return None };
        let i = d.iter().position(|(k, _)| k == key)?;
        Some(d.remove(i).1)
    }

    /// Valeur JSON (les nombres perdent leur type : `int` et `double` deviennent des nombres).
    pub fn to_json(&self) -> Value {
        match self {
            Tree::None => Value::Null,
            Tree::Bool(b) => json!(b),
            Tree::Double(f) => serde_json::Number::from_f64(*f).map(Value::Number).unwrap_or(Value::Null),
            Tree::String(s) => json!(s),
            Tree::List(l) => Value::Array(l.iter().map(Tree::to_json).collect()),
            Tree::Dict(d) => Value::Object(d.iter().map(|(k, v)| (k.clone(), v.to_json())).collect::<Map<_, _>>()),
            Tree::Int(i) => json!(i),
            Tree::UInt(u) => json!(u),
        }
    }

    fn read(r: &mut Reader, depth: usize) -> Result<Tree> {
        if depth > MAX_DEPTH {
            bail!("property tree trop profond");
        }
        let t = r.u8()?;
        r.u8()?; // any-type
        Ok(match t {
            0 => Tree::None,
            1 => Tree::Bool(r.u8()? != 0),
            2 => Tree::Double(f64::from_le_bytes(r.take(8)?.try_into().unwrap())),
            3 => Tree::String(r.string()?),
            4 | 5 => {
                let n = r.u32()? as usize;
                // Chaque entrée occupe au moins 3 octets : borne contre un compteur aberrant.
                if n > r.remaining() / 3 + 1 {
                    bail!("property tree : {n} entrées annoncées, données trop courtes");
                }
                let mut entries = Vec::with_capacity(n.min(4096));
                for _ in 0..n {
                    let k = r.string()?;
                    entries.push((k, Tree::read(r, depth + 1)?));
                }
                if t == 4 { Tree::List(entries.into_iter().map(|(_, v)| v).collect()) } else { Tree::Dict(entries) }
            }
            6 => Tree::Int(i64::from_le_bytes(r.take(8)?.try_into().unwrap())),
            7 => Tree::UInt(u64::from_le_bytes(r.take(8)?.try_into().unwrap())),
            other => bail!("type de property tree inconnu ({other}) à l'octet {}", r.pos - 2),
        })
    }

    fn write(&self, out: &mut Vec<u8>) {
        let code = match self {
            Tree::None => 0,
            Tree::Bool(_) => 1,
            Tree::Double(_) => 2,
            Tree::String(_) => 3,
            Tree::List(_) => 4,
            Tree::Dict(_) => 5,
            Tree::Int(_) => 6,
            Tree::UInt(_) => 7,
        };
        out.extend_from_slice(&[code, 0]);
        match self {
            Tree::None => {}
            Tree::Bool(b) => out.push(*b as u8),
            Tree::Double(f) => out.extend_from_slice(&f.to_le_bytes()),
            Tree::String(s) => write_string(out, s),
            Tree::List(l) => {
                out.extend_from_slice(&(l.len() as u32).to_le_bytes());
                for v in l {
                    write_string(out, "");
                    v.write(out);
                }
            }
            Tree::Dict(d) => {
                out.extend_from_slice(&(d.len() as u32).to_le_bytes());
                for (k, v) in d {
                    write_string(out, k);
                    v.write(out);
                }
            }
            Tree::Int(i) => out.extend_from_slice(&i.to_le_bytes()),
            Tree::UInt(u) => out.extend_from_slice(&u.to_le_bytes()),
        }
    }
}

fn write_string(out: &mut Vec<u8>, s: &str) {
    if s.is_empty() {
        out.push(1);
        return;
    }
    out.push(0);
    let n = s.len();
    if n < 0xFF {
        out.push(n as u8);
    } else {
        out.push(0xFF);
        out.extend_from_slice(&(n as u32).to_le_bytes());
    }
    out.extend_from_slice(s.as_bytes());
}

struct Reader<'a> {
    data: &'a [u8],
    pos: usize,
}

impl<'a> Reader<'a> {
    fn remaining(&self) -> usize {
        self.data.len() - self.pos
    }
    fn take(&mut self, n: usize) -> Result<&'a [u8]> {
        if self.remaining() < n {
            bail!("property tree tronqué (octet {})", self.pos);
        }
        let s = &self.data[self.pos..self.pos + n];
        self.pos += n;
        Ok(s)
    }
    fn u8(&mut self) -> Result<u8> {
        Ok(self.take(1)?[0])
    }
    fn u16(&mut self) -> Result<u16> {
        Ok(u16::from_le_bytes(self.take(2)?.try_into().unwrap()))
    }
    fn u32(&mut self) -> Result<u32> {
        Ok(u32::from_le_bytes(self.take(4)?.try_into().unwrap()))
    }
    fn string(&mut self) -> Result<String> {
        if self.u8()? != 0 {
            return Ok(String::new());
        }
        let n = match self.u8()? {
            0xFF => self.u32()? as usize,
            n => n as usize,
        };
        String::from_utf8(self.take(n)?.to_vec()).map_err(|_| anyhow!("chaîne non UTF-8 dans le property tree"))
    }
}

/// Type d'un réglage de mod (prototype `bool-setting`, `int-setting`…).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SettingKind {
    Bool,
    Int,
    Double,
    String,
    Color,
}

impl SettingKind {
    pub fn from_prototype(t: &str) -> Option<SettingKind> {
        Some(match t {
            "bool-setting" => SettingKind::Bool,
            "int-setting" => SettingKind::Int,
            "double-setting" => SettingKind::Double,
            "string-setting" => SettingKind::String,
            "color-setting" => SettingKind::Color,
            _ => return None,
        })
    }

    pub fn label(self) -> &'static str {
        match self {
            SettingKind::Bool => "bool",
            SettingKind::Int => "int",
            SettingKind::Double => "double",
            SettingKind::String => "string",
            SettingKind::Color => "color",
        }
    }

    /// Valeur JSON vers le nœud que le jeu attend pour ce type de réglage.
    pub fn tree_from_json(self, v: &Value) -> Result<Tree> {
        let bad = || anyhow!("valeur {v} invalide pour un réglage {}", self.label());
        Ok(match self {
            SettingKind::Bool => Tree::Bool(v.as_bool().ok_or_else(bad)?),
            SettingKind::Int => {
                let i = v.as_i64().or_else(|| v.as_f64().filter(|f| f.fract() == 0.0 && f.abs() < 9.0e15).map(|f| f as i64));
                Tree::Int(i.ok_or_else(bad)?)
            }
            SettingKind::Double => Tree::Double(v.as_f64().filter(|f| f.is_finite()).ok_or_else(bad)?),
            SettingKind::String => Tree::String(v.as_str().ok_or_else(bad)?.to_string()),
            SettingKind::Color => {
                let o = v.as_object().ok_or_else(bad)?;
                let c = |k: &str, d: f64| o.get(k).map(|x| x.as_f64().ok_or_else(bad)).unwrap_or(Ok(d));
                Tree::Dict(vec![
                    ("r".into(), Tree::Double(c("r", 0.0)?)),
                    ("g".into(), Tree::Double(c("g", 0.0)?)),
                    ("b".into(), Tree::Double(c("b", 0.0)?)),
                    ("a".into(), Tree::Double(c("a", 1.0)?)),
                ])
            }
        })
    }
}

/// Contenu de `mod-settings.dat`.
#[derive(Clone, Debug, PartialEq)]
pub struct ModSettings {
    /// Version du jeu qui a écrit le fichier.
    pub version: [u16; 4],
    pub tree: Tree,
}

impl ModSettings {
    /// Fichier vide (les trois sections, sans réglage).
    pub fn empty(version: [u16; 4]) -> ModSettings {
        ModSettings { version, tree: Tree::Dict(SECTIONS.iter().map(|s| (s.to_string(), Tree::Dict(Vec::new()))).collect()) }
    }

    pub fn parse(data: &[u8]) -> Result<ModSettings> {
        let mut r = Reader { data, pos: 0 };
        let version = [r.u16()?, r.u16()?, r.u16()?, r.u16()?];
        r.u8()?;
        let tree = Tree::read(&mut r, 0)?;
        if r.remaining() != 0 {
            bail!("{} octets en trop après le property tree", r.remaining());
        }
        if !matches!(tree, Tree::Dict(_)) {
            bail!("mod-settings.dat : la racine n'est pas un dictionnaire");
        }
        Ok(ModSettings { version, tree })
    }

    pub fn to_bytes(&self) -> Vec<u8> {
        let mut out = Vec::with_capacity(1024);
        for v in self.version {
            out.extend_from_slice(&v.to_le_bytes());
        }
        out.push(0);
        self.tree.write(&mut out);
        out
    }

    /// Valeur d'un réglage (`section` : `startup`, `runtime-global` ou `runtime-per-user`).
    pub fn get(&self, section: &str, name: &str) -> Option<&Tree> {
        self.tree.get(section)?.get(name)?.get("value")
    }

    pub fn set(&mut self, section: &str, name: &str, value: Tree) {
        if self.tree.get(section).is_none() {
            self.tree.insert(section, Tree::Dict(Vec::new()));
        }
        let sec = self.tree.get_mut(section).unwrap();
        sec.insert(name, Tree::Dict(vec![("value".into(), value)]));
    }

    /// Retire un réglage : le jeu reprend sa valeur par défaut.
    pub fn remove(&mut self, section: &str, name: &str) -> bool {
        self.tree.get_mut(section).and_then(|s| s.remove(name)).is_some()
    }

    /// Valeurs par section : `{ "startup": { nom: valeur }, … }`.
    pub fn values_json(&self) -> Value {
        let mut out = Map::new();
        for s in SECTIONS {
            let mut m = Map::new();
            if let Some(Tree::Dict(d)) = self.tree.get(s) {
                for (k, v) in d {
                    if let Some(x) = v.get("value") {
                        m.insert(k.clone(), x.to_json());
                    }
                }
            }
            out.insert(s.to_string(), Value::Object(m));
        }
        Value::Object(out)
    }
}

/// Version `a.b.c` (ou `a.b.c.d`) en quatre u16, pour l'en-tête d'un nouveau fichier.
pub fn version_words(version: &str) -> [u16; 4] {
    let mut w = [0u16; 4];
    for (i, p) in version.split('.').take(4).enumerate() {
        w[i] = p.parse().unwrap_or(0);
    }
    w
}

#[cfg(test)]
mod tests {
    use super::*;

    const CUSTOM: &[u8] = include_bytes!("../../../tools/spike/fixtures/saves/2.1.25/mod-settings.custom.dat");
    const DEFAULT: &[u8] = include_bytes!("../../../tools/spike/fixtures/saves/2.1.25/mod-settings.default.dat");
    const OLD: &[u8] = include_bytes!("../../../tools/spike/fixtures/saves/2.0.77/mod-settings.custom.dat");

    #[test]
    fn reads_spike_fixture() {
        let ms = ModSettings::parse(CUSTOM).unwrap();
        assert_eq!(ms.version, [2, 1, 25, 10]);
        assert_eq!(ms.get("startup", "fmm-spike-mult"), Some(&Tree::Int(3)));
        assert_eq!(ms.get("startup", "fmm-spike-mode"), Some(&Tree::String("fast".into())));
        assert_eq!(ms.get("startup", "fmm-spike-flag"), Some(&Tree::Bool(true)));
        assert_eq!(ms.get("runtime-global", "fmm-spike-rt"), Some(&Tree::Int(42)));
        let v = ms.values_json();
        assert_eq!(v["startup"]["fmm-spike-mult"], json!(3));
        assert_eq!(v["runtime-per-user"], json!({}));
    }

    #[test]
    fn round_trips_bytes() {
        for data in [CUSTOM, DEFAULT, OLD] {
            let ms = ModSettings::parse(data).unwrap();
            assert_eq!(ms.to_bytes(), data);
        }
    }

    #[test]
    fn edits_like_the_game() {
        // Le fichier par défaut, modifié comme le fait savetool.py, donne le fichier « custom ».
        let mut ms = ModSettings::parse(DEFAULT).unwrap();
        let custom = ModSettings::parse(CUSTOM).unwrap();
        ms.set("startup", "fmm-spike-mult", SettingKind::Int.tree_from_json(&json!(3)).unwrap());
        ms.set("startup", "fmm-spike-mode", SettingKind::String.tree_from_json(&json!("fast")).unwrap());
        ms.set("startup", "fmm-spike-flag", SettingKind::Bool.tree_from_json(&json!(true)).unwrap());
        ms.set("runtime-global", "fmm-spike-rt", SettingKind::Int.tree_from_json(&json!(42)).unwrap());
        assert_eq!(ms.values_json(), custom.values_json());
        let again = ModSettings::parse(&ms.to_bytes()).unwrap();
        assert_eq!(again, ms);
    }

    #[test]
    fn empty_file_and_removal() {
        let mut ms = ModSettings::empty(version_words("2.0.77"));
        ms.set("runtime-global", "x", Tree::Double(0.5));
        ms.set("startup", "c", SettingKind::Color.tree_from_json(&json!({ "r": 1, "g": 0.5, "b": 0 })).unwrap());
        let back = ModSettings::parse(&ms.to_bytes()).unwrap();
        assert_eq!(back.get("runtime-global", "x"), Some(&Tree::Double(0.5)));
        assert_eq!(back.values_json()["startup"]["c"], json!({ "r": 1.0, "g": 0.5, "b": 0.0, "a": 1.0 }));
        assert!(ms.remove("runtime-global", "x"));
        assert!(!ms.remove("runtime-global", "x"));
        assert!(ms.get("runtime-global", "x").is_none());
    }

    #[test]
    fn rejects_garbage() {
        assert!(ModSettings::parse(&[1, 2, 3]).is_err());
        let mut bad = CUSTOM.to_vec();
        bad.push(0);
        assert!(ModSettings::parse(&bad).is_err());
        // Compteur d'entrées aberrant.
        let mut huge = vec![2, 0, 1, 0, 25, 0, 10, 0, 0, 5, 0];
        huge.extend_from_slice(&u32::MAX.to_le_bytes());
        assert!(ModSettings::parse(&huge).is_err());
        assert!(SettingKind::Int.tree_from_json(&json!(1.5)).is_err());
        assert!(SettingKind::Bool.tree_from_json(&json!("yes")).is_err());
    }

    #[test]
    fn long_strings() {
        let s = "x".repeat(300);
        let mut ms = ModSettings::empty([2, 0, 0, 0]);
        ms.set("startup", "long", Tree::String(s.clone()));
        let back = ModSettings::parse(&ms.to_bytes()).unwrap();
        assert_eq!(back.get("startup", "long"), Some(&Tree::String(s)));
    }
}
