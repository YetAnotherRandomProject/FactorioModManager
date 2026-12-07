//! Modpacks, état persistant et résolution de l'ensemble de mods à charger.

use anyhow::Result;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use crate::config::write_atomic;
use crate::store::Index;
use crate::version::{Version, is_builtin};

fn t() -> bool {
    true
}

fn is_false(b: &bool) -> bool {
    !*b
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct PackEntry {
    pub name: String,
    pub version: String,
    #[serde(default = "t")]
    pub enabled: bool,
    /// Version choisie à la main : le modpack ne suit pas les mises à jour de ce mod.
    #[serde(default, skip_serializing_if = "is_false")]
    pub pinned: bool,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct Modpack {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub description: String,
    /// Mod du portail (catégorie "mod-packs") dont ce modpack est dérivé.
    #[serde(default)]
    pub base_mod: Option<String>,
    /// Adresse du serveur multijoueur dont ce modpack reprend les mods.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub server: Option<String>,
    #[serde(default)]
    pub factorio_version: Option<String>,
    #[serde(default)]
    pub mods: Vec<PackEntry>,
    /// Mods intégrés (DLC) désactivés par ce modpack.
    #[serde(default)]
    pub disabled_builtins: Vec<String>,
    #[serde(default)]
    pub saves: Vec<PathBuf>,
    /// États précédents des mods (avant chaque mise à jour), le plus récent en dernier.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub history: Vec<PackSnapshot>,
    /// Rôle des autres modpacks lors de la synchronisation depuis Factorio (mémorisé).
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub sync_roles: BTreeMap<String, SyncRole>,
}

/// Rôle d'un modpack dans une synchronisation depuis les mods installés.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum SyncRole {
    /// Non concerné : ses mods sont traités comme les autres (ajoutés à la cible s'ils sont installés).
    #[default]
    Skip,
    /// Ses mods sont laissés de côté : ni ajoutés à la cible, ni modifiés dans la cible.
    Ignore,
    /// Ses propres mods suivent aussi l'état installé (versions, activation, retraits),
    /// sans recevoir les nouveaux mods.
    Update,
    /// Modpack synchronisé : reçoit en plus les nouveaux mods et l'état des DLC.
    Target,
}

impl SyncRole {
    pub const CHOICES: [SyncRole; 3] = [SyncRole::Skip, SyncRole::Ignore, SyncRole::Update];

    pub fn label(self) -> &'static str {
        match self {
            SyncRole::Skip => "Non concerné",
            SyncRole::Ignore => "Ignorer ses mods",
            SyncRole::Update => "Synchroniser aussi",
            SyncRole::Target => "Cible",
        }
    }
}

/// Un mod présent dans le dossier mods/ de Factorio (version chargée par le jeu).
#[derive(Clone, Debug, PartialEq)]
pub struct InstalledMod {
    pub version: Version,
    pub enabled: bool,
    pub path: PathBuf,
}

#[derive(Clone, Debug, Default)]
pub struct Installed {
    pub mods: BTreeMap<String, InstalledMod>,
    /// Mods intégrés désactivés dans mod-list.json (None : pas de mod-list.json).
    pub disabled_builtins: Option<BTreeSet<String>>,
}

/// Modifications d'un modpack pour qu'il corresponde aux mods installés.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct PackSync {
    pub pack_id: String,
    pub pack_name: String,
    pub add: Vec<(String, Version)>,
    /// (nom, ancienne version, nouvelle version)
    pub update: Vec<(String, String, Version)>,
    pub enable: Vec<String>,
    pub disable: Vec<String>,
    pub remove: Vec<String>,
    /// Nouvelle liste des DLC désactivés, si elle change.
    pub builtins: Option<Vec<String>>,
}

impl PackSync {
    pub fn is_empty(&self) -> bool {
        self.add.is_empty()
            && self.update.is_empty()
            && self.enable.is_empty()
            && self.disable.is_empty()
            && self.remove.is_empty()
            && self.builtins.is_none()
    }

    pub fn count(&self) -> usize {
        self.add.len() + self.update.len() + self.enable.len() + self.disable.len() + self.remove.len()
            + self.builtins.is_some() as usize
    }

    pub fn summary(&self) -> String {
        self.summary_from("de Factorio")
    }

    /// Résumé des modifications ; `source` nomme l'origine des mods (« de Factorio », « du serveur »).
    pub fn summary_from(&self, source: &str) -> String {
        let mut s = format!("« {} » :\n", self.pack_name);
        if self.is_empty() {
            s.push_str("  déjà à jour\n");
            return s;
        }
        for (n, v) in &self.add {
            s.push_str(&format!("  + {n} {v}\n"));
        }
        for (n, old, new) in &self.update {
            s.push_str(&format!("  ↑ {n} {old} → {new}\n"));
        }
        for n in &self.enable {
            s.push_str(&format!("  ✓ {n} (réactivé)\n"));
        }
        for n in &self.disable {
            s.push_str(&format!("  ✗ {n} (désactivé)\n"));
        }
        for n in &self.remove {
            s.push_str(&format!("  − {n} (absent {source}, retiré)\n"));
        }
        if let Some(b) = &self.builtins {
            let b = if b.is_empty() { "aucun".to_string() } else { b.join(", ") };
            s.push_str(&format!("  DLC désactivés : {b}\n"));
        }
        s
    }

    pub fn apply(&self, pack: &mut Modpack) {
        pack.mods.retain(|e| !self.remove.contains(&e.name));
        for (n, _, v) in &self.update {
            if let Some(e) = pack.mods.iter_mut().find(|e| &e.name == n) {
                e.version = v.to_string();
            }
        }
        for e in pack.mods.iter_mut() {
            if self.enable.contains(&e.name) {
                e.enabled = true;
            }
            if self.disable.contains(&e.name) {
                e.enabled = false;
            }
        }
        for (n, v) in &self.add {
            pack.set_mod(n, v);
        }
        if let Some(b) = &self.builtins {
            pack.disabled_builtins = b.clone();
        }
    }
}

/// Calcule les modifications à apporter aux modpacks pour refléter les mods installés.
/// `roles` : rôle de chaque modpack (absent = non concerné) ; un seul doit être `Target`.
/// Les mods des modpacks ignorés ne sont jamais touchés ; les nouveaux mods installés et activés
/// vont dans la cible, sauf s'ils appartiennent déjà à un modpack synchronisé aussi.
pub fn sync_from_installed(state: &State, roles: &BTreeMap<String, SyncRole>, inst: &Installed) -> Vec<PackSync> {
    let role = |p: &Modpack| roles.get(&p.id).copied().unwrap_or_default();
    let ignored: BTreeSet<&str> = state
        .packs
        .iter()
        .filter(|p| role(p) == SyncRole::Ignore)
        .flat_map(|p| p.mods.iter().map(|e| e.name.as_str()))
        .collect();
    let ignored_builtins: BTreeSet<&str> = state
        .packs
        .iter()
        .filter(|p| role(p) == SyncRole::Ignore)
        .flat_map(|p| p.disabled_builtins.iter().map(|s| s.as_str()))
        .collect();
    let claimed: BTreeSet<&str> = state
        .packs
        .iter()
        .filter(|p| matches!(role(p), SyncRole::Update | SyncRole::Target))
        .flat_map(|p| p.mods.iter().map(|e| e.name.as_str()))
        .collect();
    let mut out = Vec::new();
    for pack in state.packs.iter().filter(|p| matches!(role(p), SyncRole::Update | SyncRole::Target)) {
        let mut ch = PackSync { pack_id: pack.id.clone(), pack_name: pack.name.clone(), ..Default::default() };
        for e in pack.mods.iter().filter(|e| !ignored.contains(e.name.as_str())) {
            let Some(m) = inst.mods.get(&e.name) else {
                ch.remove.push(e.name.clone());
                continue;
            };
            if e.version.parse::<Version>().ok() != Some(m.version) {
                ch.update.push((e.name.clone(), e.version.clone(), m.version));
            }
            match (e.enabled, m.enabled) {
                (false, true) => ch.enable.push(e.name.clone()),
                (true, false) => ch.disable.push(e.name.clone()),
                _ => {}
            }
        }
        if role(pack) == SyncRole::Target {
            for (name, m) in &inst.mods {
                if m.enabled && !ignored.contains(name.as_str()) && !claimed.contains(name.as_str()) {
                    ch.add.push((name.clone(), m.version));
                }
            }
            if let Some(off) = &inst.disabled_builtins {
                // Les DLC désactivés par un modpack ignoré ne sont pas repris (sauf s'ils l'étaient déjà).
                let mut new: BTreeSet<String> =
                    off.iter().filter(|b| !ignored_builtins.contains(b.as_str())).cloned().collect();
                new.extend(pack.disabled_builtins.iter().filter(|b| ignored_builtins.contains(b.as_str())).cloned());
                let old: BTreeSet<String> = pack.disabled_builtins.iter().cloned().collect();
                if new != old {
                    ch.builtins = Some(new.into_iter().collect());
                }
            }
        }
        out.push(ch);
    }
    out.sort_by_key(|c| roles.get(&c.pack_id) != Some(&SyncRole::Target));
    out
}

/// Modifications d'un modpack pour qu'il ait exactement les mods d'un serveur.
/// `server_mods` : mods du serveur (intégrés compris) ; `builtins` : mods intégrés de l'installation.
pub fn sync_from_server(pack: &Modpack, server_mods: &[(String, Version)], builtins: &[String]) -> PackSync {
    let mut ch = PackSync { pack_id: pack.id.clone(), pack_name: pack.name.clone(), ..Default::default() };
    let wanted: BTreeMap<&str, Version> =
        server_mods.iter().filter(|(n, _)| !is_builtin(n, builtins)).map(|(n, v)| (n.as_str(), *v)).collect();
    for e in &pack.mods {
        let Some(v) = wanted.get(e.name.as_str()) else {
            ch.remove.push(e.name.clone());
            continue;
        };
        if e.version.parse::<Version>().ok() != Some(*v) {
            ch.update.push((e.name.clone(), e.version.clone(), *v));
        }
        if !e.enabled {
            ch.enable.push(e.name.clone());
        }
    }
    for (n, v) in &wanted {
        if pack.entry(n).is_none() {
            ch.add.push((n.to_string(), *v));
        }
    }
    let on_server: BTreeSet<&str> = server_mods.iter().map(|(n, _)| n.as_str()).collect();
    let new: BTreeSet<String> =
        builtins.iter().filter(|b| *b != "base" && !on_server.contains(b.as_str())).cloned().collect();
    if new != pack.disabled_builtins.iter().cloned().collect() {
        ch.builtins = Some(new.into_iter().collect());
    }
    ch
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct PackSnapshot {
    /// Date lisible de la mise à jour qui a suivi cet état.
    pub at: String,
    pub mods: Vec<PackEntry>,
}

/// Nombre d'états conservés par modpack.
const HISTORY_LEN: usize = 10;

impl Modpack {
    pub fn new(name: &str) -> Modpack {
        Modpack { id: new_id(), name: name.to_string(), ..Default::default() }
    }

    /// Ajoute ou met à jour un mod (une seule version par modpack).
    pub fn set_mod(&mut self, name: &str, version: &Version) {
        if let Some(e) = self.mods.iter_mut().find(|e| e.name == name) {
            e.version = version.to_string();
        } else {
            self.mods.push(PackEntry { name: name.to_string(), version: version.to_string(), enabled: true, pinned: false });
            self.mods.sort_by_key(|e| e.name.to_lowercase());
        }
    }

    /// Marque la version d'un mod comme choisie à la main (ou non).
    pub fn set_pinned(&mut self, name: &str, pinned: bool) {
        if let Some(e) = self.mods.iter_mut().find(|e| e.name == name) {
            e.pinned = pinned;
        }
    }

    /// Mémorise l'état `mods` (avant modification) pour pouvoir y revenir.
    pub fn push_history(&mut self, mods: Vec<PackEntry>, at: String) {
        if self.history.last().map(|h| h.mods == mods).unwrap_or(false) || mods == self.mods {
            return;
        }
        self.history.push(PackSnapshot { at, mods });
        if self.history.len() > HISTORY_LEN {
            self.history.remove(0);
        }
    }

    /// Revient à l'état précédant la dernière mise à jour. Renvoie sa date.
    pub fn undo(&mut self) -> Option<String> {
        let snap = self.history.pop()?;
        self.mods = snap.mods;
        Some(snap.at)
    }

    /// Serveur lié ; pour les modpacks créés avant ce champ, repris de la description
    /// « Mods du serveur adresse » posée à la création.
    pub fn server_address(&self) -> Option<String> {
        self.server.clone().or_else(|| {
            let a = self.description.strip_prefix("Mods du serveur ")?.trim();
            (!a.is_empty() && !a.contains(char::is_whitespace)).then(|| a.to_string())
        })
    }

    pub fn entry(&self, name: &str) -> Option<&PackEntry> {
        self.mods.iter().find(|e| e.name == name)
    }
}

pub fn new_id() -> String {
    let n = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
    format!("{n:x}")
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct State {
    #[serde(default)]
    pub packs: Vec<Modpack>,
    /// Identifiants des modpacks actifs, dans l'ordre d'activation.
    #[serde(default)]
    pub active: Vec<String>,
    /// Choix mémorisés pour les conflits de versions : nom du mod -> version.
    #[serde(default)]
    pub conflict_choices: BTreeMap<String, String>,
    /// Incompatibilités non déclarées, découvertes en vérifiant le chargement des mods.
    #[serde(default)]
    pub found_incompatibilities: Vec<(String, String)>,
}

impl State {
    pub fn load(path: &Path) -> State {
        fs::read_to_string(path)
            .ok()
            .and_then(|t| serde_json::from_str(&t).ok())
            .unwrap_or_default()
    }
    pub fn save(&self, path: &Path) -> Result<()> {
        write_atomic(path, serde_json::to_string_pretty(self)?.as_bytes())
    }
    pub fn pack(&self, id: &str) -> Option<&Modpack> {
        self.packs.iter().find(|p| p.id == id)
    }
    pub fn pack_mut(&mut self, id: &str) -> Option<&mut Modpack> {
        self.packs.iter_mut().find(|p| p.id == id)
    }
    pub fn is_active(&self, id: &str) -> bool {
        self.active.iter().any(|a| a == id)
    }
    pub fn active_packs(&self) -> Vec<&Modpack> {
        self.active.iter().filter_map(|id| self.pack(id)).collect()
    }
    /// Noms des modpacks qui utilisent (nom, version).
    pub fn packs_using(&self, name: &str, version: Option<&str>) -> Vec<String> {
        self.packs
            .iter()
            .filter(|p| p.mods.iter().any(|e| e.name == name && version.map(|v| v == e.version).unwrap_or(true)))
            .map(|p| p.name.clone())
            .collect()
    }
}

#[derive(Clone, Debug)]
pub struct ConflictOption {
    pub version: String,
    pub packs: Vec<String>,
}

#[derive(Clone, Debug)]
pub struct Conflict {
    pub name: String,
    pub options: Vec<ConflictOption>,
}

#[derive(Clone, Debug, Default)]
pub struct Resolution {
    pub mods: BTreeMap<String, Version>,
    pub conflicts: Vec<Conflict>,
    pub disabled_builtins: BTreeSet<String>,
}

/// Calcule l'union des modpacks actifs. `choices` tranche les conflits déjà arbitrés.
pub fn resolve(state: &State, choices: &BTreeMap<String, String>) -> Resolution {
    let mut wanted: BTreeMap<String, BTreeMap<String, Vec<String>>> = BTreeMap::new();
    let mut res = Resolution::default();
    for pack in state.active_packs() {
        for e in pack.mods.iter().filter(|e| e.enabled) {
            wanted
                .entry(e.name.clone())
                .or_default()
                .entry(e.version.clone())
                .or_default()
                .push(pack.name.clone());
        }
        res.disabled_builtins.extend(pack.disabled_builtins.iter().cloned());
    }
    for (name, versions) in wanted {
        let pick = if versions.len() == 1 {
            versions.keys().next().cloned()
        } else if let Some(c) = choices.get(&name).filter(|c| versions.contains_key(*c)) {
            Some(c.clone())
        } else {
            let mut opts: Vec<ConflictOption> = versions
                .iter()
                .map(|(v, p)| ConflictOption { version: v.clone(), packs: p.clone() })
                .collect();
            opts.sort_by_key(|o| std::cmp::Reverse(o.version.parse::<Version>().unwrap_or_default()));
            let first = opts[0].version.clone();
            res.conflicts.push(Conflict { name: name.clone(), options: opts });
            Some(first)
        };
        if let Some(v) = pick.and_then(|v| v.parse().ok()) {
            res.mods.insert(name, v);
        }
    }
    res
}

/// Problème détecté dans un ensemble de mods, avec les mods dont la désactivation le résout.
#[derive(Clone, Debug, PartialEq)]
pub struct Issue {
    pub text: String,
    /// Un seul candidat : correction automatique possible. Deux (incompatibilité) : au choix.
    pub disable: Vec<String>,
}

impl Issue {
    pub fn is_automatic(&self) -> bool {
        self.disable.len() == 1
    }
}

/// Problèmes d'une résolution : mods absents du dépôt, prévus pour une autre version de Factorio,
/// dépendances obligatoires manquantes ou de mauvaise version, DLC requis désactivé, incompatibilités.
/// `game` : version du jeu installé (vide = pas de contrôle de version).
pub fn issues(res: &Resolution, index: &Index, builtins: &[String], game: &str, found: &[(String, String)]) -> Vec<Issue> {
    let mut out = Vec::new();
    let mut pairs: BTreeSet<(String, String)> = BTreeSet::new();
    for (a, b) in found {
        if res.mods.contains_key(a) && res.mods.contains_key(b) {
            let pair = if a < b { (a.clone(), b.clone()) } else { (b.clone(), a.clone()) };
            if pairs.insert(pair) {
                out.push(Issue {
                    text: format!("{a} est incompatible avec {b} (détecté au chargement)"),
                    disable: vec![a.clone(), b.clone()],
                });
            }
        }
    }
    for (name, ver) in &res.mods {
        let one = |text: String| Issue { text, disable: vec![name.clone()] };
        let Some(info) = crate::store::find(index, name, ver) else {
            out.push(one(format!("{name} {ver} n'est pas dans le dépôt")));
            continue;
        };
        if !crate::version::factorio_compatible(&info.factorio_version, game) {
            out.push(one(format!(
                "{name} {ver} est prévu pour Factorio {} (jeu installé : {game})",
                info.factorio_version
            )));
        }
        for dep in info.deps() {
            if is_builtin(&dep.name, builtins) {
                if dep.kind.is_required() && res.disabled_builtins.contains(&dep.name) {
                    out.push(one(format!("{name} requiert {} qui est désactivé", dep.name)));
                }
                continue;
            }
            let present = res.mods.get(&dep.name);
            if dep.kind.is_required() {
                match present {
                    None => out.push(one(format!("{name} requiert {} {}", dep.name, dep.constraint_str()))),
                    Some(v) if !dep.matches(v) => out.push(one(format!(
                        "{name} requiert {} {} (version chargée : {v})",
                        dep.name,
                        dep.constraint_str()
                    ))),
                    _ => {}
                }
            } else if dep.kind == crate::version::DepKind::Incompatible && present.is_some() {
                // Une seule entrée par paire, même si les deux mods se déclarent incompatibles.
                let pair = if *name < dep.name { (name.clone(), dep.name.clone()) } else { (dep.name.clone(), name.clone()) };
                if pairs.insert(pair) {
                    out.push(Issue {
                        text: format!("{name} est incompatible avec {}", dep.name),
                        disable: vec![name.clone(), dep.name.clone()],
                    });
                }
            }
        }
    }
    out
}

/// Désactive dans le modpack tous les mods en cause d'un problème à candidat unique, jusqu'à ce
/// qu'il n'en reste plus (un mod qui dépendait d'un mod désactivé l'est à son tour).
/// Les incompatibilités, qui demandent un choix, ne sont pas traitées. Renvoie les mods désactivés.
pub fn auto_disable(pack: &mut Modpack, index: &Index, builtins: &[String], game: &str, found: &[(String, String)]) -> Vec<String> {
    let mut disabled = Vec::new();
    loop {
        let single = State { packs: vec![pack.clone()], active: vec![pack.id.clone()], ..Default::default() };
        let res = resolve(&single, &BTreeMap::new());
        let names: BTreeSet<String> = issues(&res, index, builtins, game, found)
            .into_iter()
            .filter(Issue::is_automatic)
            .flat_map(|i| i.disable)
            .collect();
        if names.is_empty() {
            return disabled;
        }
        for e in pack.mods.iter_mut().filter(|e| e.enabled && names.contains(&e.name)) {
            e.enabled = false;
            disabled.push(e.name.clone());
        }
    }
}

/// Problèmes d'un modpack pris seul.
pub fn pack_issues(pack: &Modpack, index: &Index, builtins: &[String], game: &str, found: &[(String, String)]) -> Vec<Issue> {
    let single = State { packs: vec![pack.clone()], active: vec![pack.id.clone()], ..Default::default() };
    issues(&resolve(&single, &BTreeMap::new()), index, builtins, game, found)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pack(name: &str, mods: &[(&str, &str)]) -> Modpack {
        let mut p = Modpack::new(name);
        p.id = name.to_string();
        for (n, v) in mods {
            p.set_mod(n, &v.parse().unwrap());
        }
        p
    }

    #[test]
    fn sync_from_server_matches_server() {
        let mut p = pack("S", &[("keep", "1.0.0"), ("bump", "1.0.0"), ("gone", "1.0.0"), ("off", "2.0.0")]);
        p.mods.iter_mut().find(|e| e.name == "off").unwrap().enabled = false;
        let v = |s: &str| s.parse::<Version>().unwrap();
        let server = vec![
            ("base".to_string(), v("2.0.0")),
            ("space-age".to_string(), v("2.0.0")),
            ("keep".to_string(), v("1.0.0")),
            ("bump".to_string(), v("1.1.0")),
            ("off".to_string(), v("2.0.0")),
            ("new".to_string(), v("0.1.0")),
        ];
        let builtins = vec!["base".to_string(), "quality".to_string(), "space-age".to_string()];
        let ch = sync_from_server(&p, &server, &builtins);
        assert_eq!(ch.add, vec![("new".to_string(), v("0.1.0"))]);
        assert_eq!(ch.update, vec![("bump".to_string(), "1.0.0".to_string(), v("1.1.0"))]);
        assert_eq!(ch.enable, vec!["off".to_string()]);
        assert_eq!(ch.remove, vec!["gone".to_string()]);
        assert_eq!(ch.builtins, Some(vec!["quality".to_string()]));
        ch.apply(&mut p);
        let again = sync_from_server(&p, &server, &builtins);
        assert!(again.is_empty(), "{again:?}");
    }

    #[test]
    fn history_undo() {
        let mut p = pack("A", &[("foo", "1.0.0")]);
        let before = p.mods.clone();
        p.set_mod("foo", &"1.1.0".parse().unwrap());
        p.push_history(before.clone(), "hier".into());
        p.push_history(p.mods.clone(), "doublon ignoré".into());
        assert_eq!(p.history.len(), 1);
        assert_eq!(p.undo().as_deref(), Some("hier"));
        assert_eq!(p.mods, before);
        assert!(p.undo().is_none());
    }

    #[test]
    fn union_and_conflicts() {
        let mut s = State::default();
        s.packs.push(pack("A", &[("flib", "0.15.0"), ("foo", "1.0.0")]));
        s.packs.push(pack("B", &[("flib", "0.16.0"), ("bar", "2.0.0")]));
        s.packs.push(pack("C", &[("baz", "1.0.0")]));
        s.active = vec!["A".into(), "B".into()];

        let r = resolve(&s, &BTreeMap::new());
        assert_eq!(r.mods.len(), 3);
        assert!(!r.mods.contains_key("baz"));
        assert_eq!(r.conflicts.len(), 1);
        assert_eq!(r.conflicts[0].name, "flib");
        assert_eq!(r.conflicts[0].options[0].version, "0.16.0");

        let mut choices = BTreeMap::new();
        choices.insert("flib".to_string(), "0.15.0".to_string());
        let r = resolve(&s, &choices);
        assert!(r.conflicts.is_empty());
        assert_eq!(r.mods["flib"], Version(0, 15, 0));
    }

    fn info(name: &str, ver: &str, fv: &str, deps: &[&str]) -> crate::store::ModInfo {
        crate::store::ModInfo {
            name: name.into(),
            version: ver.parse().unwrap(),
            title: String::new(),
            author: String::new(),
            description: String::new(),
            factorio_version: fv.into(),
            dependencies: deps.iter().map(|d| d.to_string()).collect(),
            homepage: String::new(),
            path: Default::default(),
        }
    }

    #[test]
    fn auto_disable_cascades_and_leaves_incompatibilities() {
        let mut index = Index::new();
        // old : prévu pour 2.0 -> à désactiver ; uses-old en dépend -> désactivé en cascade
        index.insert("old".into(), vec![info("old", "1.0.0", "2.0", &["base"])]);
        index.insert("uses-old".into(), vec![info("uses-old", "1.0.0", "2.1", &["base", "old"])]);
        // a et b s'excluent : au choix de l'utilisateur
        index.insert("a".into(), vec![info("a", "1.0.0", "2.1", &["base", "! b"])]);
        index.insert("b".into(), vec![info("b", "1.0.0", "2.1", &["base", "!a"])]);
        index.insert("ok".into(), vec![info("ok", "1.0.0", "2.1", &["base"])]);
        let mut p = pack("P", &[("old", "1.0.0"), ("uses-old", "1.0.0"), ("a", "1.0.0"), ("b", "1.0.0"), ("ok", "1.0.0")]);
        let builtins = vec!["base".to_string()];

        let before = pack_issues(&p, &index, &builtins, "2.1", &[]);
        assert_eq!(before.iter().filter(|i| !i.is_automatic()).count(), 1, "une seule entrée pour la paire a/b");

        let mut off = auto_disable(&mut p, &index, &builtins, "2.1", &[]);
        off.sort();
        assert_eq!(off, vec!["old".to_string(), "uses-old".to_string()]);
        let after = pack_issues(&p, &index, &builtins, "2.1", &[]);
        assert_eq!(after.len(), 1);
        assert_eq!(after[0].disable, vec!["a".to_string(), "b".to_string()]);
        assert!(p.entry("ok").unwrap().enabled);
    }

    #[test]
    fn sync_from_installed_multi_packs() {
        let mut s = State::default();
        let mut main = pack("Main", &[("big", "1.0.0"), ("gone", "1.0.0"), ("off", "1.0.0"), ("shared", "1.0.0")]);
        main.mods.iter_mut().find(|e| e.name == "off").unwrap().enabled = false;
        s.packs.push(main);
        s.packs.push(pack("QOL", &[("helper", "1.0.0"), ("shared", "2.0.0")]));
        s.packs.push(pack("Libs", &[("flib", "0.1.0"), ("dropped", "1.0.0")]));
        s.packs.push(pack("Other", &[("misc", "1.0.0")]));
        s.packs[1].disabled_builtins = vec!["quality".into()];
        let mut inst = Installed::default();
        let m = |v: &str, enabled: bool| InstalledMod { version: v.parse().unwrap(), enabled, path: PathBuf::new() };
        inst.mods.insert("big".into(), m("1.1.0", true));
        inst.mods.insert("off".into(), m("1.0.0", true));
        inst.mods.insert("shared".into(), m("2.0.0", true));
        inst.mods.insert("helper".into(), m("1.5.0", true));
        inst.mods.insert("flib".into(), m("0.2.0", true));
        inst.mods.insert("misc".into(), m("1.0.0", true));
        inst.mods.insert("new".into(), m("3.0.0", true));
        inst.mods.insert("unused".into(), m("1.0.0", false));
        inst.disabled_builtins = Some(["quality".to_string(), "elevated-rails".to_string()].into());

        let roles: BTreeMap<String, SyncRole> = [
            ("Main".to_string(), SyncRole::Target),
            ("QOL".to_string(), SyncRole::Ignore),
            ("Libs".to_string(), SyncRole::Update),
        ]
        .into();
        let out = sync_from_installed(&s, &roles, &inst);
        assert_eq!(out.len(), 2);
        let main = &out[0];
        assert_eq!(main.pack_name, "Main");
        // misc (pack non concerné) et new vont dans la cible ; helper (ignoré) et flib (Libs) non.
        assert_eq!(main.add, vec![("misc".to_string(), Version(1, 0, 0)), ("new".to_string(), Version(3, 0, 0))]);
        assert_eq!(main.update, vec![("big".to_string(), "1.0.0".to_string(), Version(1, 1, 0))]);
        assert_eq!(main.enable, vec!["off".to_string()]);
        assert_eq!(main.remove, vec!["gone".to_string()]);
        // « shared » appartient au pack ignoré : la cible n'y touche pas.
        assert!(!main.update.iter().any(|u| u.0 == "shared"));
        // quality est désactivé par un pack ignoré : seul elevated-rails est repris.
        assert_eq!(main.builtins, Some(vec!["elevated-rails".to_string()]));
        let libs = &out[1];
        assert!(libs.add.is_empty());
        assert_eq!(libs.update, vec![("flib".to_string(), "0.1.0".to_string(), Version(0, 2, 0))]);
        assert_eq!(libs.remove, vec!["dropped".to_string()]);
        assert!(libs.builtins.is_none());

        let mut p = s.packs[0].clone();
        main.apply(&mut p);
        let names: Vec<&str> = p.mods.iter().map(|e| e.name.as_str()).collect();
        assert_eq!(names, vec!["big", "misc", "new", "off", "shared"]);
        assert_eq!(p.entry("big").unwrap().version, "1.1.0");
        assert!(p.entry("off").unwrap().enabled);
    }

    #[test]
    fn disabled_entries_are_ignored() {
        let mut s = State::default();
        let mut a = pack("A", &[("foo", "1.0.0")]);
        a.mods[0].enabled = false;
        s.packs.push(a);
        s.active = vec!["A".into()];
        assert!(resolve(&s, &BTreeMap::new()).mods.is_empty());
    }
}
