//! Réglages des mods et apports des mods à la carte, lus par le jeu lui-même.
//!
//! Plutôt que de deviner les réglages en lisant le Lua des mods (des regex rateraient les
//! réglages créés en boucle ou sous condition, ceux qu'un autre mod modifie dans
//! settings-updates.lua, les valeurs calculées…), on lance le headless avec `--dump-data` : il
//! exécute les étapes settings et data avec les vrais mods et écrit
//! `script-output/mod-settings-dump.json` (prototypes des réglages : type, portée, défaut,
//! bornes, valeurs permises) et `data-raw-dump.json` (contrôles d'autoplace, presets de carte,
//! planètes). Les libellés viennent des fichiers de locale (fr, en) des mods et du jeu ; le Lua
//! des mods ne sert qu'à deviner quel mod déclare quoi. Résultat mis en cache par jeu de mods.

use anyhow::{Context, Result, anyhow, bail};
use axum::extract::{Path, State};
use axum::routing::{get, post, put};
use axum::{Json, Router};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::io::Read;
use std::path::PathBuf;

use fmm_core::ptree::{ModSettings, SECTIONS, SettingKind, Tree, version_words};
use fmm_core::version::{Version, is_builtin};

use crate::api::{ApiError, ApiResult, User};
use crate::game::{self, Status};
use crate::headless;
use crate::saves;
use crate::state::{App, ModStatus, Role, SaveMod, SaveRec, now};

/// Change quand le contenu du cache change de forme.
const SCHEMA: u32 = 1;
const LANGS: [&str; 2] = ["en", "fr"];
const BUILTINS: [&str; 6] = ["core", "base", "space-age", "quality", "elevated-rails", "recycler"];

/// Texte par langue (`en`, `fr`).
pub type Loc = BTreeMap<String, String>;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct SettingDef {
    pub name: String,
    /// `bool`, `int`, `double`, `string` ou `color`.
    pub kind: String,
    /// `startup`, `runtime-global` ou `runtime-per-user`.
    pub scope: String,
    pub default: Value,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub min: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub max: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub allowed: Option<Vec<Value>>,
    #[serde(default)]
    pub allow_blank: bool,
    #[serde(default)]
    pub hidden: bool,
    #[serde(default)]
    pub order: String,
    #[serde(default)]
    pub mod_name: Option<String>,
    #[serde(default)]
    pub label: Loc,
    #[serde(default)]
    pub description: Loc,
    /// Libellés des valeurs permises d'un réglage texte.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub values: BTreeMap<String, Loc>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct AutoplaceDef {
    pub name: String,
    /// `resource`, `terrain`, `enemy` ou `cliff`.
    pub category: String,
    pub richness: bool,
    #[serde(default)]
    pub order: String,
    #[serde(default)]
    pub mod_name: Option<String>,
    #[serde(default)]
    pub label: Loc,
    /// Planètes dont la génération utilise ce contrôle.
    #[serde(default)]
    pub planets: Vec<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct PresetDef {
    pub name: String,
    #[serde(default)]
    pub order: String,
    #[serde(default)]
    pub default: bool,
    /// Morceau de map-gen-settings appliqué par le preset.
    #[serde(default)]
    pub basic: Option<Value>,
    /// Morceau de map-settings appliqué par le preset.
    #[serde(default)]
    pub advanced: Option<Value>,
    #[serde(default)]
    pub mod_name: Option<String>,
    #[serde(default)]
    pub label: Loc,
    #[serde(default)]
    pub description: Loc,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct PlanetDef {
    pub name: String,
    #[serde(default)]
    pub order: String,
    #[serde(default)]
    pub mod_name: Option<String>,
    #[serde(default)]
    pub label: Loc,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Inspection {
    pub schema: u32,
    pub key: String,
    pub version: String,
    pub settings: Vec<SettingDef>,
    pub autoplace: Vec<AutoplaceDef>,
    pub presets: Vec<PresetDef>,
    pub planets: Vec<PlanetDef>,
    pub map_gen_defaults: Value,
    pub map_settings_defaults: Value,
    pub at: u64,
}

impl Inspection {
    pub fn setting(&self, name: &str) -> Option<&SettingDef> {
        self.settings.iter().find(|s| s.name == name)
    }
}

/// Ce qu'on fait charger au jeu : version du headless, mods (nom, version, activé) et, en
/// option, un mod-settings.dat (les réglages startup changent les prototypes de l'étape data).
pub struct Input {
    pub version: String,
    pub mods: Vec<(String, String, bool)>,
    pub settings: Option<Vec<u8>>,
}

impl Input {
    pub fn key(&self) -> String {
        let mut mods: Vec<String> = self.mods.iter().map(|(n, v, e)| format!("{n} {v} {e}")).collect();
        mods.sort();
        let mut h = Sha256::new();
        h.update(format!("{SCHEMA}\n{}\n{}\n", self.version, mods.join("\n")));
        if let Some(s) = &self.settings {
            h.update(Sha256::digest(s));
        }
        hex::encode(h.finalize())[..24].to_string()
    }
}

fn cache_dir(app: &App) -> PathBuf {
    app.cfg.cache_dir().join("inspect")
}

fn valid_key(key: &str) -> bool {
    key.len() == 24 && key.bytes().all(|b| b.is_ascii_hexdigit())
}

pub fn cached(app: &App, key: &str) -> Option<Inspection> {
    if !valid_key(key) {
        return None;
    }
    let bytes = std::fs::read(cache_dir(app).join(format!("{key}.json"))).ok()?;
    serde_json::from_slice::<Inspection>(&bytes).ok().filter(|i| i.schema == SCHEMA)
}

// ------------------------------------------------------------------ lancement du jeu

/// Dossier de travail jetable : mods de `input` liés, `mod-list.json` (avec `extra`, des mods
/// déjà déposés dans `mods/`), `mod-settings.dat` éventuel et `config.ini`.
fn prepare_work(app: &App, input: &Input, work: &std::path::Path, extra: &[&str]) -> Result<(PathBuf, PathBuf, Vec<(String, PathBuf)>)> {
    let mods_dir = work.join("mods");
    std::fs::create_dir_all(&mods_dir)?;
    let mut zips = Vec::new();
    for (name, version, enabled) in &input.mods {
        if !enabled || is_builtin(name, &[]) {
            continue;
        }
        let src = saves::mod_path(app, name, version);
        if !src.is_file() {
            bail!("{name} {version} absent du dépôt");
        }
        saves::link_or_copy(&src, &mods_dir.join(src.file_name().unwrap()))?;
        zips.push((name.clone(), src));
    }
    let list: Vec<Value> = std::iter::once(json!({ "name": "base", "enabled": true }))
        .chain(input.mods.iter().filter(|m| m.0 != "base").map(|(n, _, e)| json!({ "name": n, "enabled": e })))
        .chain(extra.iter().map(|n| json!({ "name": n, "enabled": true })))
        .collect();
    std::fs::write(mods_dir.join("mod-list.json"), serde_json::to_vec_pretty(&json!({ "mods": list }))?)?;
    if let Some(s) = &input.settings {
        std::fs::write(mods_dir.join("mod-settings.dat"), s)?;
    }
    let config = work.join("config.ini");
    std::fs::write(&config, format!("[path]
read-data=__PATH__executable__/../../data
write-data={}
", work.display()))?;
    Ok((mods_dir, config, zips))
}

/// Lance le jeu sur le dossier de travail ; renvoie (succès, dernière ligne utile de la sortie).
fn run_factorio(exe: &std::path::Path, work: &std::path::Path, mods_dir: &std::path::Path, config: &std::path::Path, args: &[&str], progress: &dyn Fn(String)) -> Result<(bool, String)> {
    let mut child = std::process::Command::new(exe)
        .arg("--config")
        .arg(config)
        .arg("--mod-directory")
        .arg(mods_dir)
        .args(args)
        .env_clear()
        .env("HOME", work)
        .env("PATH", "/usr/bin:/bin")
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::null())
        .spawn()
        .with_context(|| format!("lancement de Factorio {}", args.join(" ")))?;
    let mut last = String::new();
    let mut steps = game::Steps::default();
    if let Some(out) = child.stdout.take() {
        use std::io::BufRead;
        for line in std::io::BufReader::new(out).lines().map_while(Result::ok) {
            if let Some(m) = steps.feed(&line) {
                progress(format!("Factorio : {m}"));
            }
            if line.contains("Error") || last.is_empty() || !last.contains("Error") {
                last = line;
            }
        }
    }
    Ok((child.wait()?.success(), last.trim().to_string()))
}

/// Lance `--dump-data` avec ces mods et met le résultat en cache (bloquant).
pub fn inspect(app: &App, input: &Input, progress: &dyn Fn(String)) -> Result<Inspection> {
    let key = input.key();
    let exe = headless::executable(app, &input.version).ok_or_else(|| anyhow!("Factorio {} n'est pas installé", input.version))?;
    let work = cache_dir(app).join(format!("work-{key}"));
    let _ = std::fs::remove_dir_all(&work);
    let result = (|| -> Result<Inspection> {
        let (mods_dir, config, zips) = prepare_work(app, input, &work, &[])?;
        progress("Lecture des mods par Factorio (--dump-data)".into());
        let (ok, last) = run_factorio(&exe, &work, &mods_dir, &config, &["--dump-data"], progress)?;
        let out_dir = work.join("script-output");
        let raw_path = out_dir.join("data-raw-dump.json");
        if !ok || !raw_path.is_file() {
            bail!("--dump-data a échoué : {last}");
        }
        progress("Analyse des prototypes".into());
        let settings_dump: BTreeMap<String, BTreeMap<String, Value>> = std::fs::read(out_dir.join("mod-settings-dump.json"))
            .ok()
            .and_then(|b| serde_json::from_slice(&b).ok())
            .unwrap_or_default();
        let raw: RawData = serde_json::from_slice(&std::fs::read(&raw_path)?).context("lecture de data-raw-dump.json")?;
        let data_dir = exe.parent().and_then(|p| p.parent()).and_then(|p| p.parent()).map(|p| p.join("data"));
        let mut idx = Index::default();
        if let Some(d) = &data_dir {
            for b in BUILTINS {
                idx.add_builtin(b, &d.join(b));
            }
        }
        for (name, zip) in &zips {
            if let Err(e) = idx.add_zip(name, zip) {
                tracing::warn!("lecture de {} : {e:#}", zip.display());
            }
        }
        let read_example = |n: &str| {
            data_dir
                .as_ref()
                .and_then(|d| std::fs::read(d.join(format!("{n}.example.json"))).ok())
                .and_then(|b| serde_json::from_slice::<Value>(&b).ok())
                .unwrap_or_else(|| json!({}))
        };
        Ok(build(
            &key,
            &input.version,
            &settings_dump,
            &raw,
            &idx,
            read_example("map-gen-settings"),
            read_example("map-settings"),
        ))
    })();
    let _ = std::fs::remove_dir_all(&work);
    let insp = result?;
    std::fs::create_dir_all(cache_dir(app))?;
    crate::state::write_atomic(&cache_dir(app).join(format!("{key}.json")), &serde_json::to_vec(&insp)?)?;
    Ok(insp)
}

// ------------------------------------------------------------------ chaîne d'échange de carte

/// Chaîne d'échange nettoyée (`>>>…<<<`, base64), ou None si elle n'en a pas la forme.
pub fn clean_exchange(s: &str) -> Option<String> {
    let s: String = s.chars().filter(|c| !c.is_whitespace()).collect();
    let inner = s.strip_prefix(">>>")?.strip_suffix("<<<")?;
    let ok = inner.len() >= 16 && s.len() <= 1 << 20 && inner.bytes().all(|b| b.is_ascii_alphanumeric() || b"+/=".contains(&b));
    ok.then_some(s)
}

fn exchange_key(input: &Input, s: &str) -> String {
    hex::encode(Sha256::digest(format!("{}\n{s}", input.key())))[..24].to_string()
}

fn exchange_dir(app: &App) -> PathBuf {
    app.cfg.cache_dir().join("exchange")
}

pub fn exchange_cached(app: &App, key: &str) -> Option<Value> {
    if !valid_key(key) {
        return None;
    }
    serde_json::from_slice(&std::fs::read(exchange_dir(app).join(format!("{key}.json"))).ok()?).ok()
}

/// Mod jetable qui fait décoder la chaîne par le jeu (`helpers.parse_map_exchange_string`,
/// `game.` en 1.1) et écrit le résultat dans script-output. Il agit à l'initialisation
/// (pendant `--create`) et, à défaut, au premier tick (pendant `--benchmark`).
fn exchange_mod(dir: &std::path::Path, version: &str, s: &str) -> Result<()> {
    std::fs::create_dir_all(dir)?;
    let info = json!({
        "name": "fmm-exchange",
        "version": "1.0.0",
        "title": "fmm exchange string reader",
        "author": "fmm-server",
        "factorio_version": crate::state::branch_of(version),
        "dependencies": ["base"],
    });
    std::fs::write(dir.join("info.json"), serde_json::to_vec_pretty(&info)?)?;
    let lua = format!(
        r#"local S = [==[{s}]==]
local done = false
local function run()
  if done then return end
  done = true
  local h = helpers or game
  local ok, r = pcall(h.parse_map_exchange_string, S)
  local out
  if ok then
    out = h.table_to_json({{ ok = true, data = r }})
  else
    out = h.table_to_json({{ ok = false, error = tostring(r) }})
  end
  h.write_file("fmm-exchange.json", out, false)
end
script.on_init(run)
script.on_event(defines.events.on_tick, function()
  run()
  script.on_event(defines.events.on_tick, nil)
end)
"#
    );
    std::fs::write(dir.join("control.lua"), lua)?;
    Ok(())
}

/// Décode une chaîne d'échange avec le jeu et les mods de la partie (bloquant, mis en cache).
/// Renvoie `{ map_gen_settings, map_settings }` au format des fichiers JSON de `--create`.
pub fn decode_exchange(app: &App, input: &Input, s: &str, progress: &dyn Fn(String)) -> Result<Value> {
    let key = exchange_key(input, s);
    let exe = headless::executable(app, &input.version).ok_or_else(|| anyhow!("Factorio {} n'est pas installé", input.version))?;
    let work = exchange_dir(app).join(format!("work-{key}"));
    let _ = std::fs::remove_dir_all(&work);
    let result = (|| -> Result<Value> {
        let (mods_dir, config, _) = prepare_work(app, input, &work, &["fmm-exchange"])?;
        exchange_mod(&mods_dir.join("fmm-exchange_1.0.0"), &input.version, s)?;
        let out = work.join("script-output").join("fmm-exchange.json");
        let tmp = work.join("tmp.zip");
        let tmp_s = tmp.to_string_lossy().to_string();
        progress("Lecture de la chaîne d'échange par Factorio".into());
        let (ok, last) = run_factorio(&exe, &work, &mods_dir, &config, &["--create", &tmp_s], progress)?;
        if !out.is_file() {
            if !ok || !tmp.is_file() {
                bail!("Factorio n'a pas pu préparer la lecture : {last}");
            }
            let (_, last) = run_factorio(&exe, &work, &mods_dir, &config, &["--benchmark", &tmp_s, "--benchmark-ticks", "1"], progress)?;
            if !out.is_file() {
                bail!("la chaîne n'a pas été lue par le jeu : {last}");
            }
        }
        let v: Value = serde_json::from_slice(&std::fs::read(&out)?).context("réponse du jeu illisible")?;
        if v["ok"] != json!(true) {
            let err = v["error"].as_str().unwrap_or("erreur inconnue");
            bail!("chaîne d'échange refusée par Factorio : {}", err.trim());
        }
        let data = &v["data"];
        Ok(json!({
            "map_gen_settings": normalize_gen(data["map_gen_settings"].clone()),
            "map_settings": data["map_settings"].clone(),
        }))
    })();
    let _ = std::fs::remove_dir_all(&work);
    let v = result?;
    std::fs::create_dir_all(exchange_dir(app))?;
    crate::state::write_atomic(&exchange_dir(app).join(format!("{key}.json")), &serde_json::to_vec(&v)?)?;
    Ok(v)
}

/// `table_to_json` écrit une table Lua vide en `[]` : les champs de map-gen-settings attendus en
/// objet le redeviennent.
fn normalize_gen(mut v: Value) -> Value {
    fn fix(v: &mut Value) {
        if let Value::Array(a) = v
            && a.is_empty()
        {
            *v = json!({});
        }
    }
    if let Some(o) = v.as_object_mut() {
        for k in ["autoplace_controls", "autoplace_settings", "property_expression_names", "cliff_settings", "territory_settings"] {
            if let Some(x) = o.get_mut(k) {
                fix(x);
            }
        }
        if let Some(Value::Object(sets)) = o.get_mut("autoplace_settings") {
            for x in sets.values_mut() {
                if let Value::Object(m) = x
                    && let Some(st) = m.get_mut("settings")
                {
                    fix(st);
                }
            }
        }
    }
    v
}

#[derive(Deserialize, Default)]
struct RawData {
    #[serde(rename = "autoplace-control", default)]
    autoplace: BTreeMap<String, Value>,
    #[serde(rename = "map-gen-presets", default)]
    presets: BTreeMap<String, Value>,
    #[serde(default)]
    planet: BTreeMap<String, Value>,
}

fn s_of(v: &Value, k: &str) -> String {
    v.get(k).and_then(Value::as_str).unwrap_or_default().to_string()
}

fn b_of(v: &Value, k: &str) -> bool {
    v.get(k).and_then(Value::as_bool).unwrap_or(false)
}

fn build(
    key: &str,
    version: &str,
    dump: &BTreeMap<String, BTreeMap<String, Value>>,
    raw: &RawData,
    idx: &Index,
    map_gen_defaults: Value,
    map_settings_defaults: Value,
) -> Inspection {
    let mut settings = Vec::new();
    for (proto, list) in dump {
        let Some(kind) = SettingKind::from_prototype(proto) else { continue };
        for (name, p) in list {
            let scope = s_of(p, "setting_type");
            if !SECTIONS.contains(&scope.as_str()) {
                continue;
            }
            let default = match kind {
                SettingKind::Color => p.get("default_value").cloned().unwrap_or(json!({ "r": 1, "g": 1, "b": 1, "a": 1 })),
                _ => p.get("default_value").cloned().unwrap_or(Value::Null),
            };
            let allowed = p.get("allowed_values").and_then(Value::as_array).filter(|a| !a.is_empty()).cloned();
            let mut values = BTreeMap::new();
            if kind == SettingKind::String {
                for a in allowed.iter().flatten().filter_map(Value::as_str) {
                    let loc = idx.text("string-mod-setting", &format!("{name}-{a}"));
                    if !loc.is_empty() {
                        values.insert(a.to_string(), loc);
                    }
                }
            }
            // Réglage caché ou figé par `forced_value` : le jeu ignore la valeur de l'utilisateur.
            let forced = p.get("forced_value").is_some();
            settings.push(SettingDef {
                name: name.clone(),
                kind: kind.label().into(),
                scope,
                default: if forced { p["forced_value"].clone() } else { default },
                min: p.get("minimum_value").and_then(Value::as_f64),
                max: p.get("maximum_value").and_then(Value::as_f64),
                allowed,
                allow_blank: b_of(p, "allow_blank"),
                hidden: b_of(p, "hidden") || forced,
                order: s_of(p, "order"),
                mod_name: idx.owner(name, &["mod-setting-name"], true),
                label: idx.text("mod-setting-name", name),
                description: idx.text("mod-setting-description", name),
                values,
            });
        }
    }
    settings.sort_by(|a, b| (&a.mod_name, &a.order, &a.name).cmp(&(&b.mod_name, &b.order, &b.name)));

    let mut planets = Vec::new();
    let mut controls_of: HashMap<String, Vec<String>> = HashMap::new();
    for (name, p) in &raw.planet {
        if b_of(p, "hidden") {
            continue;
        }
        if let Some(c) = p.get("map_gen_settings").and_then(|m| m.get("autoplace_controls")).and_then(Value::as_object) {
            for k in c.keys() {
                controls_of.entry(k.clone()).or_default().push(name.clone());
            }
        }
        planets.push(PlanetDef {
            name: name.clone(),
            order: s_of(p, "order"),
            mod_name: idx.owner(name, &["space-location-name"], false),
            label: idx.text("space-location-name", name),
        });
    }
    planets.sort_by(|a, b| (&a.order, &a.name).cmp(&(&b.order, &b.name)));

    let mut autoplace: Vec<AutoplaceDef> = raw
        .autoplace
        .iter()
        .filter(|(_, p)| !b_of(p, "hidden"))
        .map(|(name, p)| AutoplaceDef {
            name: name.clone(),
            category: s_of(p, "category"),
            richness: b_of(p, "richness"),
            order: s_of(p, "order"),
            mod_name: idx.owner(name, &["autoplace-control-names"], false),
            label: idx.text("autoplace-control-names", name),
            planets: controls_of.get(name).cloned().unwrap_or_default(),
        })
        .collect();
    autoplace.sort_by(|a, b| (&a.order, &a.name).cmp(&(&b.order, &b.name)));

    let mut presets = Vec::new();
    for group in raw.presets.values() {
        let Some(obj) = group.as_object() else { continue };
        for (name, p) in obj {
            if name == "type" || name == "name" || !p.is_object() {
                continue;
            }
            presets.push(PresetDef {
                name: name.clone(),
                order: s_of(p, "order"),
                default: b_of(p, "default"),
                basic: p.get("basic_settings").cloned(),
                advanced: p.get("advanced_settings").cloned(),
                mod_name: idx.owner(name, &["map-gen-preset-name"], false),
                label: idx.text("map-gen-preset-name", name),
                description: idx.text("map-gen-preset-description", name),
            });
        }
    }
    presets.sort_by(|a, b| (!a.default, &a.order, &a.name).cmp(&(!b.default, &b.order, &b.name)));

    Inspection {
        schema: SCHEMA,
        key: key.to_string(),
        version: version.to_string(),
        settings,
        autoplace,
        presets,
        planets,
        map_gen_defaults,
        map_settings_defaults,
        at: now(),
    }
}

// ------------------------------------------------------------------ locales et attribution

const SECTIONS_WANTED: [&str; 7] = [
    "mod-setting-name",
    "mod-setting-description",
    "string-mod-setting",
    "autoplace-control-names",
    "map-gen-preset-name",
    "map-gen-preset-description",
    "space-location-name",
];

#[derive(Default)]
struct ModText {
    name: String,
    /// Chaînes littérales du Lua des fichiers « settings* » (étape settings).
    settings_lits: HashSet<String>,
    /// Chaînes littérales de tout le Lua du mod.
    all_lits: HashSet<String>,
    /// (section, clé) déclarées dans la locale du mod.
    locale_keys: HashSet<(String, String)>,
}

#[derive(Default)]
struct Index {
    /// (section, clé) → texte par langue (le dernier mod lu l'emporte, comme dans le jeu).
    texts: HashMap<(String, String), Loc>,
    mods: Vec<ModText>,
    builtin: Vec<ModText>,
}

impl Index {
    fn text(&self, section: &str, key: &str) -> Loc {
        self.texts.get(&(section.to_string(), key.to_string())).cloned().unwrap_or_default()
    }

    /// Mod qui déclare ce prototype : celui dont le Lua contient son nom en chaîne littérale
    /// (étape settings d'abord pour un réglage) et, à égalité, celui qui le traduit ; sinon le
    /// jeu (base, DLC) ; sinon le mod dont le nom préfixe le plus longuement le prototype.
    fn owner(&self, name: &str, sections: &[&str], setting: bool) -> Option<String> {
        let has_loc = |m: &ModText| sections.iter().any(|s| m.locale_keys.contains(&(s.to_string(), name.to_string())));
        let mut tiers: Vec<Box<dyn Fn(&ModText) -> bool>> = Vec::new();
        if setting {
            tiers.push(Box::new(|m: &ModText| m.settings_lits.contains(name) && has_loc(m)));
            tiers.push(Box::new(|m: &ModText| m.settings_lits.contains(name)));
        }
        tiers.push(Box::new(|m: &ModText| m.all_lits.contains(name) && has_loc(m)));
        for t in &tiers {
            if let Some(m) = self.mods.iter().find(|m| t(m)) {
                return Some(m.name.clone());
            }
        }
        if let Some(b) = self.builtin.iter().find(|m| has_loc(m)) {
            return Some(b.name.clone());
        }
        if let Some(m) = self.mods.iter().find(|m| has_loc(m) || m.all_lits.contains(name)) {
            return Some(m.name.clone());
        }
        let lower = name.to_lowercase();
        self.mods
            .iter()
            .filter(|m| {
                let n = m.name.to_lowercase();
                n.len() >= 3 && lower.starts_with(&n)
            })
            .max_by_key(|m| m.name.len())
            .map(|m| m.name.clone())
    }

    fn add_cfg(&mut self, target: &mut ModText, lang: &str, text: &str) {
        let mut section = String::new();
        for line in text.lines() {
            let l = line.trim_start_matches('\u{feff}').trim();
            if l.is_empty() || l.starts_with('#') || l.starts_with(';') {
                continue;
            }
            if l.starts_with('[') && l.ends_with(']') {
                section = l[1..l.len() - 1].trim().to_string();
                continue;
            }
            if !SECTIONS_WANTED.contains(&section.as_str()) {
                continue;
            }
            if let Some((k, v)) = l.split_once('=') {
                let k = k.trim().to_string();
                target.locale_keys.insert((section.clone(), k.clone()));
                self.texts.entry((section.clone(), k)).or_default().insert(lang.to_string(), clean_locale(v.trim()));
            }
        }
    }

    fn add_builtin(&mut self, name: &str, dir: &std::path::Path) {
        let mut m = ModText { name: name.to_string(), ..Default::default() };
        for lang in LANGS {
            for e in std::fs::read_dir(dir.join("locale").join(lang)).into_iter().flatten().flatten() {
                if e.path().extension().is_some_and(|x| x == "cfg")
                    && let Ok(t) = std::fs::read_to_string(e.path())
                {
                    self.add_cfg(&mut m, lang, &t);
                }
            }
        }
        self.builtin.push(m);
    }

    fn add_zip(&mut self, name: &str, path: &std::path::Path) -> Result<()> {
        const MAX_FILE: u64 = 4 << 20;
        const MAX_TOTAL: u64 = 48 << 20;
        let mut zip = zip::ZipArchive::new(std::fs::File::open(path)?)?;
        let mut m = ModText { name: name.to_string(), ..Default::default() };
        let mut total = 0u64;
        for i in 0..zip.len().min(100_000) {
            let mut f = zip.by_index(i)?;
            if !f.is_file() || f.size() > MAX_FILE {
                continue;
            }
            let full = f.name().to_string();
            // Chemin sans le dossier racine `<nom>_<version>/`.
            let rel = full.split_once('/').map(|(_, r)| r).unwrap_or(&full).to_string();
            let lang = LANGS.iter().find(|l| rel.starts_with(&format!("locale/{l}/")) && rel.ends_with(".cfg"));
            let lua = rel.ends_with(".lua");
            if lang.is_none() && !lua {
                continue;
            }
            total += f.size();
            if total > MAX_TOTAL {
                break;
            }
            let mut text = String::new();
            if f.read_to_string(&mut text).is_err() {
                continue;
            }
            if let Some(l) = lang {
                self.add_cfg(&mut m, l, &text);
            } else {
                let lits = literals(&text);
                if rel.rsplit('/').next().is_some_and(|f| f.starts_with("setting")) || rel.contains("settings/") {
                    m.settings_lits.extend(lits.iter().cloned());
                }
                m.all_lits.extend(lits);
            }
        }
        self.mods.push(m);
        Ok(())
    }
}

/// Chaînes littérales courtes d'un source Lua (`"…"` et `'…'`), commentaires ignorés.
fn literals(src: &str) -> HashSet<String> {
    let b = src.as_bytes();
    let mut out = HashSet::new();
    let mut i = 0;
    while i < b.len() {
        match b[i] {
            b'-' if b.get(i + 1) == Some(&b'-') => {
                // Commentaire long `--[[ … ]]` ou de fin de ligne.
                if b.get(i + 2) == Some(&b'[') && b.get(i + 3) == Some(&b'[') {
                    i = src[i..].find("]]").map(|p| i + p + 2).unwrap_or(b.len());
                } else {
                    i = src[i..].find('\n').map(|p| i + p + 1).unwrap_or(b.len());
                }
            }
            q @ (b'"' | b'\'') => {
                let start = i + 1;
                let mut j = start;
                while j < b.len() && b[j] != q && b[j] != b'\n' {
                    j += if b[j] == b'\\' { 2 } else { 1 };
                }
                let end = j.min(b.len());
                if end - start <= 200
                    && let Some(s) = src.get(start..end)
                {
                    out.insert(s.to_string());
                }
                i = end + 1;
            }
            _ => i += 1,
        }
    }
    out
}

/// Retire les balises de texte riche (`[item=…]`, `[color=…]…[/color]`) d'un texte de locale.
fn clean_locale(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut rest = s;
    while let Some(p) = rest.find('[') {
        out.push_str(&rest[..p]);
        let after = &rest[p..];
        match after.find(']') {
            Some(q) => {
                let inner = &after[1..q];
                let tag = inner.trim_start_matches('/').split('=').next().unwrap_or("");
                if !tag.is_empty() && tag.bytes().all(|c| c.is_ascii_lowercase() || c == b'-' || c == b'_') {
                    rest = &after[q + 1..];
                } else {
                    out.push('[');
                    rest = &after[1..];
                }
            }
            None => {
                out.push_str(after);
                rest = "";
            }
        }
    }
    out.push_str(rest);
    out.replace("\\n", "\n").trim().to_string()
}

// ------------------------------------------------------------------ valeurs

/// Vérifie une valeur d'après le prototype du réglage ; renvoie le nœud à écrire.
pub fn check_value(def: &SettingDef, v: &Value) -> Result<Tree, String> {
    let kind = match def.kind.as_str() {
        "bool" => SettingKind::Bool,
        "int" => SettingKind::Int,
        "double" => SettingKind::Double,
        "string" => SettingKind::String,
        "color" => SettingKind::Color,
        k => return Err(format!("{} : type {k} inconnu", def.name)),
    };
    let tree = kind.tree_from_json(v).map_err(|e| format!("{} : {e}", def.name))?;
    if let Some(n) = v.as_f64().filter(|_| matches!(kind, SettingKind::Int | SettingKind::Double)) {
        if def.min.is_some_and(|m| n < m) || def.max.is_some_and(|m| n > m) {
            return Err(format!("{} : {n} hors des bornes", def.name));
        }
    }
    if let Some(allowed) = &def.allowed
        && !matches!(kind, SettingKind::Bool | SettingKind::Color)
    {
        let ok = allowed.iter().any(|a| a == v || (a.as_f64().is_some() && a.as_f64() == v.as_f64()));
        if !ok {
            return Err(format!("{} : valeur non permise", def.name));
        }
    }
    if kind == SettingKind::String && !def.allow_blank && v.as_str().is_some_and(str::is_empty) {
        return Err(format!("{} : valeur vide refusée", def.name));
    }
    Ok(tree)
}

/// Écrit des valeurs (null : retour au défaut) dans `ms`, validées par l'inspection.
pub fn apply_edits(ms: &mut ModSettings, insp: &Inspection, edits: &BTreeMap<String, BTreeMap<String, Value>>) -> Result<Vec<String>, String> {
    let mut changed = Vec::new();
    for (section, list) in edits {
        if !SECTIONS.contains(&section.as_str()) {
            return Err(format!("section inconnue : {section}"));
        }
        for (name, v) in list {
            let def = insp.setting(name).ok_or_else(|| format!("réglage inconnu : {name}"))?;
            if def.scope != *section {
                return Err(format!("{name} est un réglage {}", def.scope));
            }
            if v.is_null() {
                if ms.remove(section, name) {
                    changed.push(name.clone());
                }
            } else {
                let tree = check_value(def, v)?;
                if ms.get(section, name) != Some(&tree) {
                    ms.set(section, name, tree);
                    changed.push(name.clone());
                }
            }
        }
    }
    Ok(changed)
}

/// mod-settings.dat en vigueur pour une save : celui de l'admin, sinon celui tiré de la save
/// au dernier lancement, sinon un fichier vide.
pub fn effective(app: &App, save: &SaveRec) -> (ModSettings, Option<&'static str>) {
    let custom = saves::mod_settings_path(app, &save.id);
    let synced = app.save_dir(&save.id).join("run").join("mods").join("mod-settings.dat");
    for (p, src) in [(custom, "upload"), (synced, "save")] {
        if let Some(ms) = std::fs::read(&p).ok().and_then(|b| ModSettings::parse(&b).ok()) {
            return (ms, Some(src));
        }
    }
    (ModSettings::empty(version_words(&save.game_version)), None)
}

fn lua_string(s: &str) -> String {
    let mut out = String::from("\"");
    for c in s.chars() {
        match c {
            '\\' => out.push_str("\\\\"),
            '"' => out.push_str("\\\""),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\{}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

fn lua_value(v: &Value) -> Option<String> {
    Some(match v {
        Value::Bool(b) => b.to_string(),
        Value::Number(n) => n.to_string(),
        Value::String(s) => lua_string(s),
        Value::Object(o) => {
            let c = |k: &str, d: f64| o.get(k).and_then(Value::as_f64).unwrap_or(d);
            format!("{{r={},g={},b={},a={}}}", c("r", 0.0), c("g", 0.0), c("b", 0.0), c("a", 1.0))
        }
        _ => return None,
    })
}

/// Applique des réglages runtime-global à la partie en cours (RCON) ; renvoie les erreurs.
pub async fn apply_runtime(app: &App, values: &BTreeMap<String, Value>) -> Result<Vec<String>> {
    let mut errors = Vec::new();
    let mut chunk: Vec<String> = Vec::new();
    let mut chunks = Vec::new();
    for (k, v) in values {
        let Some(lit) = lua_value(v) else { continue };
        chunk.push(format!("[{}]={lit}", lua_string(k)));
        if chunk.iter().map(String::len).sum::<usize>() > 2500 {
            chunks.push(std::mem::take(&mut chunk));
        }
    }
    if !chunk.is_empty() {
        chunks.push(chunk);
    }
    for c in chunks {
        let cmd = format!(
            "/sc local r={{}} for k,v in pairs({{{}}}) do local ok,e=pcall(function() settings.global[k]={{value=v}} end) \
             if not ok then r[#r+1]=k..\": \"..tostring(e) end end rcon.print(#r==0 and \"ok\" or table.concat(r,\"\\n\"))",
            c.join(",")
        );
        let out = game::rcon_quiet(app, &cmd).await?;
        let out = out.trim();
        if out != "ok" {
            errors.extend(out.lines().map(str::to_string));
        }
    }
    Ok(errors)
}

/// Vrai si un mod hors jeu de base et DLC officiels est actif (seuls ceux-là ont des réglages).
fn has_third_party_mods(mods: &[SaveMod]) -> bool {
    mods.iter().any(|m| m.enabled && !BUILTINS.contains(&m.name.as_str()))
}

/// Valeurs runtime-global de la partie en cours.
async fn live_runtime(app: &App) -> Option<Value> {
    let cmd = "/sc local t={} for k,v in pairs(settings.global) do local x=v.value if type(x)==\"table\" then \
               x={r=x.r,g=x.g,b=x.b,a=x.a} end t[k]=x end rcon.print((helpers or game).table_to_json(t))";
    let out = game::rcon_quiet(app, cmd).await.ok()?;
    serde_json::from_str(out.trim()).ok()
}

/// Au démarrage d'une partie : applique les réglages runtime-global en attente.
pub fn spawn_apply_pending(app: &App, save_id: &str) {
    let pending = app.db().saves.iter().find(|s| s.id == save_id).map(|s| s.pending_runtime.clone()).unwrap_or_default();
    if pending.is_empty() {
        return;
    }
    let app = app.clone();
    let id = save_id.to_string();
    tokio::spawn(async move {
        // Le serveur annonce RCON un peu avant d'accepter les commandes.
        tokio::time::sleep(std::time::Duration::from_secs(2)).await;
        match apply_runtime(&app, &pending).await {
            Ok(errors) => {
                let names: Vec<&str> = pending.keys().map(String::as_str).collect();
                app.game.push("manager", format!("Réglages des mods appliqués à la partie : {}", names.join(", ")));
                for e in &errors {
                    app.game.push("error", format!("Réglage refusé par le jeu : {e}"));
                }
                let _ = app.update(|db| {
                    if let Some(s) = db.saves.iter_mut().find(|s| s.id == id) {
                        s.pending_runtime.clear();
                    }
                });
            }
            Err(e) => app.game.push("error", format!("Réglages des mods non appliqués : {e:#}")),
        }
    });
}

// ------------------------------------------------------------------ API

pub fn routes() -> Router<App> {
    Router::new()
        .route("/saves/{id}/mod-settings/form", get(save_form))
        .route("/saves/{id}/mod-settings/inspect", post(save_inspect))
        .route("/saves/{id}/mod-settings/values", put(save_values))
        .route("/games/inspect", post(game_inspect))
        .route("/inspect/{key}", get(inspect_get))
        .route("/games/exchange", post(game_exchange))
        .route("/exchange/{key}", get(exchange_get))
}

fn save_of(app: &App, id: &str) -> Result<SaveRec, ApiError> {
    app.db().saves.iter().find(|s| s.id == id).cloned().ok_or_else(|| ApiError::not_found("save"))
}

/// Mods de la save tels que le jeu les chargera (les réglages ne dépendent pas des valeurs
/// startup : l'étape settings tourne avant leur lecture).
fn save_input(app: &App, s: &SaveRec) -> Result<Input, ApiError> {
    let missing: Vec<&str> =
        s.mods.iter().filter(|m| m.enabled && !matches!(m.status, ModStatus::Present | ModStatus::Builtin)).map(|m| m.name.as_str()).collect();
    if !missing.is_empty() {
        return Err(ApiError::conflict(format!("mods manquants : {}", missing.join(", "))));
    }
    let version = headless::pick_installed(app, &s.game_version, s.headless_version.as_deref()).unwrap_or_default();
    Ok(Input {
        version,
        mods: s.mods.iter().filter(|m| m.name != "base").map(|m| (m.name.clone(), m.wanted().to_string(), m.enabled)).collect(),
        settings: None,
    })
}

fn running_job(app: &App, key: &str) -> Option<u64> {
    app.jobs.list().into_iter().find(|j| j.kind == "inspect" && j.target == key && j.status == crate::jobs::JobStatus::Running).map(|j| j.id)
}

async fn save_form(State(app): State<App>, _u: User, Path(id): Path<String>) -> ApiResult {
    let s = save_of(&app, &id)?;
    let input = save_input(&app, &s).ok();
    let key = input.as_ref().filter(|i| !i.version.is_empty()).map(Input::key);
    let insp = key.as_deref().and_then(|k| cached(&app, k));
    let (ms, source) = effective(&app, &s);
    let st = app.game.state();
    let running = st.save_id.as_deref() == Some(&id) && st.status == Status::Running;
    // Le `/sc` coupe les succès Steam : inutile (et nuisible) sans mod tiers actif.
    let live = if running && has_third_party_mods(&s.mods) { live_runtime(&app).await } else { None };
    Ok(Json(json!({
        "key": key,
        "inspection": insp,
        "job": key.as_deref().and_then(|k| running_job(&app, k)),
        "values": ms.values_json(),
        "source": source,
        "live": live,
        "pending_runtime": s.pending_runtime,
        "running": running,
    })))
}

async fn save_inspect(State(app): State<App>, u: User, Path(id): Path<String>) -> ApiResult {
    u.require(Role::Admin)?;
    let s = save_of(&app, &id)?;
    let mut input = save_input(&app, &s)?;
    if input.version.is_empty() {
        let a = app.clone();
        let v = s.game_version.clone();
        input.version = tokio::task::spawn_blocking(move || headless::latest_in_branch(&a, &v)).await.map_err(|e| anyhow!("{e}"))??;
    }
    Ok(Json(start_inspect(&app, input, format!("Lecture des réglages des mods de « {} »", s.name), vec![])))
}

/// Démarre (ou retrouve) la tâche d'introspection ; `{ key, job }` ou `{ key, inspection }`.
fn start_inspect(app: &App, input: Input, title: String, fetch: Vec<(String, String)>) -> Value {
    let key = input.key();
    if let Some(i) = cached(app, &key) {
        return json!({ "key": key, "inspection": i });
    }
    let (job, fresh) = app.jobs.start_once("inspect", title, &key);
    if fresh {
        let a = app.clone();
        tokio::task::spawn_blocking(move || {
            let r = (|| -> Result<()> {
                if headless::executable(&a, &input.version).is_none() {
                    a.game.push("manager", format!("Installation de Factorio {} pour lire les réglages des mods", input.version));
                    headless::install(&a, &input.version, |p, m| a.jobs.progress(job, p.map(|p| p * 0.5), m))?;
                }
                saves::fetch_mods(&a, &fetch, |p, m| a.jobs.progress(job, p.map(|p| 0.5 + p * 0.2), format!("Téléchargement de {m}")))?;
                inspect(&a, &input, &|m| a.jobs.progress(job, None, m))?;
                Ok(())
            })();
            a.jobs.finish(job, &r);
        });
    }
    json!({ "key": key, "job": job })
}

#[derive(Deserialize)]
struct ValuesBody {
    #[serde(flatten)]
    sections: BTreeMap<String, BTreeMap<String, Value>>,
}

async fn save_values(State(app): State<App>, u: User, Path(id): Path<String>, Json(b): Json<ValuesBody>) -> ApiResult {
    u.require(Role::Admin)?;
    let s = save_of(&app, &id)?;
    let input = save_input(&app, &s)?;
    let insp = cached(&app, &input.key()).ok_or_else(|| ApiError::conflict("lisez d'abord les réglages des mods (analyse)"))?;
    let (mut ms, _) = effective(&app, &s);
    let changed = apply_edits(&mut ms, &insp, &b.sections).map_err(ApiError::bad)?;
    let dest = saves::mod_settings_path(&app, &id);
    if !changed.is_empty() {
        if dest.is_file() {
            let _ = std::fs::copy(&dest, app.save_dir(&id).join("mod-settings.before.dat"));
        }
        crate::state::write_atomic(&dest, &ms.to_bytes())?;
    }
    // runtime-global : la save garde ses valeurs, mod-settings.dat n'y change rien. On les
    // applique par RCON, tout de suite si la partie tourne, sinon au prochain démarrage.
    let runtime: BTreeMap<String, Value> = b
        .sections
        .get("runtime-global")
        .into_iter()
        .flatten()
        .filter_map(|(k, v)| {
            let v = if v.is_null() { insp.setting(k)?.default.clone() } else { v.clone() };
            Some((k.clone(), v))
        })
        .collect();
    let st = app.game.state();
    let running = st.save_id.as_deref() == Some(&id) && st.status == Status::Running;
    let mut live_errors = Vec::new();
    let mut applied_live = false;
    if !runtime.is_empty() {
        if running {
            live_errors = apply_runtime(&app, &runtime).await.map_err(|e| ApiError::conflict(format!("{e:#}")))?;
            applied_live = true;
        } else {
            app.update(|db| {
                if let Some(s) = db.saves.iter_mut().find(|s| s.id == id) {
                    s.pending_runtime.extend(runtime.clone());
                }
            })?;
        }
    }
    let startup_changed = b.sections.get("startup").is_some_and(|m| !m.is_empty()) && changed.iter().any(|n| insp.setting(n).is_some_and(|d| d.scope == "startup"));
    app.audit(Some(&u.0.username), "save.mod_settings", &s.name, json!({ "changes": changed.join(", "), "live": applied_live }));
    let mut form = save_form(State(app), u, Path(id)).await?.0;
    form["changed"] = json!(changed);
    form["applied_live"] = json!(applied_live);
    form["live_errors"] = json!(live_errors);
    form["restart_needed"] = json!(running && startup_changed);
    Ok(Json(form))
}

#[derive(Deserialize)]
struct GameInspectBody {
    version: String,
    #[serde(default)]
    mods: Vec<GameMod>,
    /// Valeurs startup voulues (les prototypes de l'étape data en dépendent).
    #[serde(default)]
    startup: BTreeMap<String, Value>,
}

#[derive(Deserialize)]
struct GameMod {
    name: String,
    version: String,
    #[serde(default = "yes")]
    enabled: bool,
}

fn yes() -> bool {
    true
}

fn game_input(version: &str, mods: &[GameMod]) -> Result<Input, ApiError> {
    version.parse::<Version>().map_err(|_| ApiError::bad("version du jeu invalide"))?;
    let mut list = Vec::new();
    for m in mods.iter().filter(|m| m.name != "base") {
        if !is_builtin(&m.name, &[]) && m.version.parse::<Version>().is_err() {
            return Err(ApiError::bad(format!("version invalide pour {}", m.name)));
        }
        let v = if is_builtin(&m.name, &[]) { version.to_string() } else { m.version.clone() };
        list.push((m.name.clone(), v, m.enabled));
    }
    Ok(Input { version: version.to_string(), mods: list, settings: None })
}

/// mod-settings.dat d'une nouvelle partie, typé d'après l'inspection sans réglages.
pub fn new_game_settings(app: &App, version: &str, base: &Input, edits: &BTreeMap<String, BTreeMap<String, Value>>) -> Result<Option<ModSettings>, ApiError> {
    if edits.values().all(BTreeMap::is_empty) {
        return Ok(None);
    }
    let insp = cached(app, &base.key()).ok_or_else(|| ApiError::conflict("réglages des mods non analysés pour ce jeu de mods"))?;
    let mut ms = ModSettings::empty(version_words(version));
    apply_edits(&mut ms, &insp, edits).map_err(ApiError::bad)?;
    Ok(Some(ms))
}

async fn game_inspect(State(app): State<App>, u: User, Json(b): Json<GameInspectBody>) -> ApiResult {
    u.require(Role::Admin)?;
    let mut input = game_input(&b.version, &b.mods)?;
    let fetch: Vec<(String, String)> = input.mods.iter().filter(|m| m.2 && !is_builtin(&m.0, &[])).map(|m| (m.0.clone(), m.1.clone())).collect();
    let startup: BTreeMap<String, Value> = b.startup.into_iter().filter(|(_, v)| !v.is_null()).collect();
    if !startup.is_empty() {
        let edits = BTreeMap::from([("startup".to_string(), startup)]);
        // Sans inspection de base (réglages par défaut), impossible de typer les valeurs : on
        // inspecte d'abord avec les défauts.
        if let Ok(Some(ms)) = new_game_settings(&app, &b.version, &input, &edits) {
            input.settings = Some(ms.to_bytes());
        }
    }
    Ok(Json(start_inspect(&app, input, format!("Lecture des mods pour une nouvelle partie (Factorio {})", b.version), fetch)))
}

async fn inspect_get(State(app): State<App>, _u: User, Path(key): Path<String>) -> ApiResult {
    let i = cached(&app, &key).ok_or_else(|| ApiError::not_found("analyse"))?;
    Ok(Json(serde_json::to_value(i).map_err(anyhow::Error::from)?))
}

#[derive(Deserialize)]
struct ExchangeBody {
    version: String,
    #[serde(default)]
    mods: Vec<GameMod>,
    exchange: String,
}

/// Nouvelle partie : décode une chaîne d'échange avec le jeu et les mods choisis.
async fn game_exchange(State(app): State<App>, u: User, Json(b): Json<ExchangeBody>) -> ApiResult {
    u.require(Role::Admin)?;
    let s = clean_exchange(&b.exchange).ok_or_else(|| ApiError::bad("chaîne d'échange invalide (>>>…<<<)"))?;
    let input = game_input(&b.version, &b.mods)?;
    let key = exchange_key(&input, &s);
    if let Some(v) = exchange_cached(&app, &key) {
        return Ok(Json(json!({ "key": key, "result": v })));
    }
    let fetch: Vec<(String, String)> = input.mods.iter().filter(|m| m.2 && !is_builtin(&m.0, &[])).map(|m| (m.0.clone(), m.1.clone())).collect();
    let (job, fresh) = app.jobs.start_once("inspect", "Lecture d'une chaîne d'échange de carte", &key);
    if fresh {
        let a = app.clone();
        tokio::task::spawn_blocking(move || {
            let r = (|| -> Result<()> {
                if headless::executable(&a, &input.version).is_none() {
                    headless::install(&a, &input.version, |p, m| a.jobs.progress(job, p.map(|p| p * 0.5), m))?;
                }
                saves::fetch_mods(&a, &fetch, |p, m| a.jobs.progress(job, p.map(|p| 0.5 + p * 0.2), format!("Téléchargement de {m}")))?;
                decode_exchange(&a, &input, &s, &|m| a.jobs.progress(job, None, m))?;
                Ok(())
            })();
            a.jobs.finish(job, &r);
        });
    }
    Ok(Json(json!({ "key": key, "job": job })))
}

async fn exchange_get(State(app): State<App>, _u: User, Path(key): Path<String>) -> ApiResult {
    Ok(Json(exchange_cached(&app, &key).ok_or_else(|| ApiError::not_found("chaîne d'échange"))?))
}

pub(crate) fn game_base_input(version: &str, mods: &[(String, String, bool)]) -> Input {
    Input {
        version: version.to_string(),
        mods: mods
            .iter()
            .filter(|m| m.0 != "base")
            .map(|(n, v, e)| (n.clone(), if is_builtin(n, &[]) { version.to_string() } else { v.clone() }, *e))
            .collect(),
        settings: None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_literals() {
        let l = literals("data:extend({ {type='bool-setting', name = \"my-mod-flag\"} }) -- \"not-this\"\n--[[ 'nor-this' ]] x = 'a\\'b'");
        assert!(l.contains("my-mod-flag"));
        assert!(l.contains("bool-setting"));
        assert!(!l.contains("not-this"));
        assert!(!l.contains("nor-this"));
        assert!(l.contains("a\\'b"));
    }

    #[test]
    fn cleans_rich_text() {
        assert_eq!(clean_locale("[item=iron-ore] Iron [color=red]ore[/color]"), "Iron ore");
        assert_eq!(clean_locale("Keep [this one] please"), "Keep [this one] please");
    }

    #[test]
    fn builds_from_spike_dump() {
        let dump: BTreeMap<String, BTreeMap<String, Value>> =
            serde_json::from_str(include_str!("../../../tools/spike/fixtures/saves/2.1.25/dump-data.mod-settings-dump.json")).unwrap();
        let mut idx = Index::default();
        let mut m = ModText { name: "fmm-spike-settings".into(), ..Default::default() };
        m.settings_lits = literals(include_str!("../../../tools/spike/fixtures/mods/fmm-spike-settings/settings.lua"));
        m.all_lits = m.settings_lits.clone();
        idx.add_cfg(&mut m, "fr", "[mod-setting-name]\nfmm-spike-mult=Multiplicateur\n[string-mod-setting]\nfmm-spike-mode-fast=Rapide\n");
        idx.mods.push(m);
        let i = build("k", "2.1.25", &dump, &RawData::default(), &idx, json!({}), json!({}));
        assert_eq!(i.settings.len(), 4);
        let mult = i.setting("fmm-spike-mult").unwrap();
        assert_eq!((mult.kind.as_str(), mult.scope.as_str(), mult.min, mult.max), ("int", "startup", Some(1.0), Some(10.0)));
        assert_eq!(mult.mod_name.as_deref(), Some("fmm-spike-settings"));
        assert_eq!(mult.label["fr"], "Multiplicateur");
        let mode = i.setting("fmm-spike-mode").unwrap();
        assert_eq!(mode.values["fast"]["fr"], "Rapide");
        assert_eq!(i.setting("fmm-spike-rt").unwrap().scope, "runtime-global");

        let mut ms = ModSettings::empty([2, 1, 25, 0]);
        let edits = BTreeMap::from([
            ("startup".to_string(), BTreeMap::from([("fmm-spike-mult".to_string(), json!(3)), ("fmm-spike-mode".to_string(), json!("fast"))])),
            ("runtime-global".to_string(), BTreeMap::from([("fmm-spike-rt".to_string(), json!(42))])),
        ]);
        assert_eq!(apply_edits(&mut ms, &i, &edits).unwrap().len(), 3);
        assert_eq!(ms.get("startup", "fmm-spike-mult"), Some(&Tree::Int(3)));
        let bad = |s: &str, n: &str, v: Value| apply_edits(&mut ms.clone(), &i, &BTreeMap::from([(s.to_string(), BTreeMap::from([(n.to_string(), v)]))])).is_err();
        assert!(bad("startup", "fmm-spike-mult", json!(11)));
        assert!(bad("startup", "fmm-spike-mode", json!("slow")));
        assert!(bad("startup", "fmm-spike-rt", json!(1)));
        assert!(bad("startup", "unknown", json!(1)));
        assert!(bad("startup", "fmm-spike-flag", json!(1)));
    }

    /// Avec un vrai headless : `FMM_DATA` (contenant `headless/<FMM_TEST_VERSION>/factorio`) et
    /// `FMM_TEST_EXCHANGE` ; écrit les fichiers prêts pour `--create` dans `FMM_TEST_OUT`.
    #[test]
    #[ignore]
    fn decodes_with_real_headless() {
        let version = std::env::var("FMM_TEST_VERSION").unwrap();
        let s = clean_exchange(&std::env::var("FMM_TEST_EXCHANGE").unwrap()).expect("chaîne mal formée");
        let out = PathBuf::from(std::env::var("FMM_TEST_OUT").unwrap());
        let app = crate::state::load(crate::state::Config::from_env()).unwrap();
        let input = Input { version: version.clone(), mods: vec![], settings: None };
        let v = decode_exchange(&app, &input, &s, &|m| eprintln!("progression : {m}")).unwrap();
        // Deuxième appel : servi par le cache.
        assert_eq!(exchange_cached(&app, &exchange_key(&input, &s)).unwrap(), v);
        let exe = headless::executable(&app, &version).unwrap();
        std::fs::create_dir_all(&out).unwrap();
        for (k, f) in [("map_gen_settings", "map-gen-settings"), ("map_settings", "map-settings")] {
            let full = saves::with_defaults(&exe, f, &v[k]);
            std::fs::write(out.join(format!("{f}.json")), serde_json::to_vec_pretty(&full).unwrap()).unwrap();
        }
        println!("{}", serde_json::to_string_pretty(&v).unwrap());
    }

    #[test]
    fn exchange_strings() {
        assert_eq!(clean_exchange(" >>>eNp1VEuKG0EQ\nAbcdEFGH12345+/=<<< ").as_deref(), Some(">>>eNp1VEuKG0EQAbcdEFGH12345+/=<<<"));
        assert!(clean_exchange("eNp1VEuKG0EQAbcdEFGH").is_none());
        assert!(clean_exchange(">>>abc]==]os.exit()<<<").is_none());
        assert!(clean_exchange(">>>short<<<").is_none());
        let g = normalize_gen(json!({ "autoplace_controls": [], "autoplace_settings": { "entity": { "settings": [] } }, "seed": 3 }));
        assert_eq!(g, json!({ "autoplace_controls": {}, "autoplace_settings": { "entity": { "settings": {} } }, "seed": 3 }));
    }

    #[test]
    fn lua_literals() {
        assert_eq!(lua_value(&json!("a\"b\n")).unwrap(), "\"a\\\"b\\n\"");
        assert_eq!(lua_value(&json!(true)).unwrap(), "true");
        assert_eq!(lua_value(&json!({ "r": 1, "g": 0.5 })).unwrap(), "{r=1,g=0.5,b=0,a=1}");
    }
}
