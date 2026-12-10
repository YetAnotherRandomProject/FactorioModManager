//! Saves : envoi, lecture des mods, téléchargement des mods manquants, préparation du dossier
//! de lancement.
//!
//! Disposition : `saves/<id>/save.zip` (le fichier chargé, réécrit par le jeu à l'arrêt) et
//! `saves/<id>/run/` (write-data du jeu : mods liés, réglages, autosaves en 2.0). En 2.1 les
//! autosaves sont écrites à côté de la save chargée.

use anyhow::{Context, Result, anyhow, bail};
use serde::Serialize;
use std::path::{Path, PathBuf};

use fmm_core::portal::Portal;
use fmm_core::store::{AddMode, Store};
use fmm_core::version::{Version, is_builtin};

use crate::state::{App, ModStatus, SaveMod, SaveRec, Settings, now};

pub fn new_id() -> String {
    format!("{:x}{}", now(), &crate::auth::random_token(3))
}

fn store(app: &App) -> Result<Store> {
    Store::new(app.cfg.mods_dir(), app.cfg.cache_dir().join("icons"))
}

pub(crate) fn mod_path(app: &App, name: &str, version: &str) -> PathBuf {
    app.cfg.mods_dir().join(name).join(format!("{name}_{version}.zip"))
}

pub fn save_file(app: &App, id: &str) -> PathBuf {
    app.save_dir(id).join("save.zip")
}

/// Met à jour le statut des mods d'après le dépôt (après un envoi ou un téléchargement).
pub fn refresh_status(app: &App, save: &mut SaveRec) {
    for m in &mut save.mods {
        if m.status == ModStatus::Builtin {
            continue;
        }
        if mod_path(app, &m.name, m.wanted()).is_file() {
            m.status = ModStatus::Present;
            m.message.clear();
        } else if m.status == ModStatus::Present {
            m.status = ModStatus::Missing;
        }
    }
}

/// Enregistre une save envoyée (fichier temporaire déjà écrit sur disque).
pub fn import(app: &App, tmp: &Path, name: &str) -> Result<SaveRec> {
    let header = fmm_core::savefile::read(tmp).context("lecture de la sauvegarde")?;
    let id = new_id();
    let dir = app.save_dir(&id);
    std::fs::create_dir_all(dir.join("run"))?;
    let dest = dir.join("save.zip");
    std::fs::rename(tmp, &dest).or_else(|_| std::fs::copy(tmp, &dest).map(|_| ()))?;
    let mods = header_mods(&header);
    let mut rec = SaveRec {
        id,
        name: clean_name(name),
        game_version: header.game_version,
        size: std::fs::metadata(&dest).map(|m| m.len()).unwrap_or(0),
        uploaded_at: now(),
        last_played: None,
        headless_version: None,
        mods,
        creating: false,
        schedule: app.db().settings.schedule_defaults.for_new_save(),
        files: Default::default(),
        pending_runtime: Default::default(),
    };
    refresh_status(app, &mut rec);
    app.update(|db| db.saves.push(rec.clone()))?;
    Ok(rec)
}

fn clean_name(name: &str) -> String {
    let base = name.trim_end_matches(".zip");
    let s: String = base.chars().filter(|c| !c.is_control()).take(80).collect();
    if s.trim().is_empty() { "Partie".into() } else { s.trim().to_string() }
}

/// Version voisine la plus proche d'une version introuvable : même x.y d'abord, puis la plus
/// récente compatible avec la branche de la save.
fn nearest(releases: &[fmm_core::portal::Release], wanted: &Version, game_branch: &str) -> Option<String> {
    let mut rel: Vec<Version> = releases
        .iter()
        .filter(|r| fmm_core::version::factorio_compatible(&r.factorio(), game_branch))
        .map(|r| r.ver())
        .collect();
    rel.sort_by(|a, b| b.cmp(a));
    rel.iter()
        .find(|v| v.0 == wanted.0 && v.1 == wanted.1)
        .or(rel.first())
        .map(|v| v.to_string())
}

/// Télécharge les mods manquants d'une save depuis le portail (bloquant).
pub fn resolve(app: &App, id: &str, mut progress: impl FnMut(Option<f32>, String)) -> Result<()> {
    let settings: Settings = app.db().settings.clone();
    let mut save = app.db().saves.iter().find(|s| s.id == id).cloned().ok_or_else(|| anyhow!("save introuvable"))?;
    refresh_status(app, &mut save);
    let todo: Vec<usize> = save
        .mods
        .iter()
        .enumerate()
        .filter(|(_, m)| m.enabled && matches!(m.status, ModStatus::Missing | ModStatus::Error))
        .map(|(i, _)| i)
        .collect();
    if !todo.is_empty() && (settings.factorio_username.is_empty() || settings.factorio_token.is_empty()) {
        bail!("compte factorio.com non configuré (Paramètres) : impossible de télécharger les mods du portail");
    }
    let portal = Portal::new(app.cfg.cache_dir().join("portal"))?;
    let store = store(app)?;
    let tmp = app.cfg.cache_dir().join("downloads");
    std::fs::create_dir_all(&tmp)?;
    let branch = save.branch();
    for (k, &i) in todo.iter().enumerate() {
        let (name, wanted) = (save.mods[i].name.clone(), save.mods[i].wanted().to_string());
        progress(Some(k as f32 / todo.len() as f32), format!("{name} {wanted}"));
        let m = &mut save.mods[i];
        let full = match portal.full(&name) {
            Ok(f) => f,
            Err(e) => {
                m.status = ModStatus::NotFound;
                m.message = format!("absent du portail : {e:#}");
                continue;
            }
        };
        let wanted_v: Version = wanted.parse().unwrap_or_default();
        match full.releases.iter().find(|r| r.ver() == wanted_v) {
            Some(rel) => match portal
                .download(rel, &settings.factorio_username, &settings.factorio_token, &tmp, |_, _| {})
                .and_then(|p| store.add_file(&p, AddMode::Move))
            {
                Ok(_) => {
                    m.status = ModStatus::Present;
                    m.message.clear();
                    m.suggestion = None;
                }
                Err(e) => {
                    m.status = ModStatus::Error;
                    m.message = format!("{e:#}");
                }
            },
            None => {
                m.status = ModStatus::NotFound;
                m.message = format!("version {wanted} retirée du portail");
                m.suggestion = nearest(&full.releases, &wanted_v, &branch);
            }
        }
        let snapshot = save.clone();
        app.update(|db| {
            if let Some(s) = db.saves.iter_mut().find(|s| s.id == id) {
                s.mods = snapshot.mods;
            }
        })?;
    }
    let missing: Vec<String> =
        save.mods.iter().filter(|m| m.enabled && !matches!(m.status, ModStatus::Builtin | ModStatus::Present)).map(|m| m.name.clone()).collect();
    app.update(|db| {
        if let Some(s) = db.saves.iter_mut().find(|s| s.id == id) {
            s.mods = save.mods.clone();
        }
    })?;
    if !missing.is_empty() {
        bail!("{} mod(s) non résolu(s) : {}", missing.len(), missing.join(", "));
    }
    Ok(())
}

/// Télécharge dans le dépôt les mods (nom, version) qui n'y sont pas encore, sans save associée
/// (aperçu des réglages d'une nouvelle partie).
pub fn fetch_mods(app: &App, wanted: &[(String, String)], mut progress: impl FnMut(Option<f32>, String)) -> Result<()> {
    let todo: Vec<&(String, String)> =
        wanted.iter().filter(|(n, v)| !is_builtin(n, &[]) && !mod_path(app, n, v).is_file()).collect();
    if todo.is_empty() {
        return Ok(());
    }
    let settings: Settings = app.db().settings.clone();
    if settings.factorio_username.is_empty() || settings.factorio_token.is_empty() {
        bail!("compte factorio.com non configuré (Paramètres) : impossible de télécharger les mods du portail");
    }
    let portal = Portal::new(app.cfg.cache_dir().join("portal"))?;
    let store = store(app)?;
    let tmp = app.cfg.cache_dir().join("downloads");
    std::fs::create_dir_all(&tmp)?;
    for (k, (name, version)) in todo.iter().enumerate() {
        progress(Some(k as f32 / todo.len() as f32), format!("{name} {version}"));
        let full = portal.full(name).with_context(|| format!("{name} absent du portail"))?;
        let v: Version = version.parse().map_err(|_| anyhow!("version invalide pour {name}"))?;
        let rel = full.releases.iter().find(|r| r.ver() == v).ok_or_else(|| anyhow!("{name} {version} introuvable sur le portail"))?;
        let path = portal.download(rel, &settings.factorio_username, &settings.factorio_token, &tmp, |_, _| {})?;
        store.add_file(&path, AddMode::Move)?;
    }
    Ok(())
}

/// Ajoute un zip de mod envoyé à la main au dépôt, puis met à jour les saves.
pub fn add_mod_zip(app: &App, tmp: &Path, patch_version: Option<&str>) -> Result<(String, String)> {
    if let Some(v) = patch_version {
        repack(tmp, v)?;
    }
    let info = store(app)?.add_file(tmp, AddMode::Move)?;
    app.update(|db| {
        for s in &mut db.saves {
            refresh_status(app, s);
        }
    })?;
    Ok((info.name, info.version.to_string()))
}

/// Réécrit un zip de mod sous une autre version : dossier racine `<nom>_<version>` et champ
/// `version` d'info.json (mod patché, même nom, numéro hors portail).
fn repack(path: &Path, version: &str) -> Result<()> {
    use std::io::{Read, Write};
    let (info, _) = fmm_core::store::read_zip(path, false)?;
    let src = std::fs::File::open(path)?;
    let mut zin = zip::ZipArchive::new(src)?;
    let out_path = path.with_extension("repack");
    let mut zout = zip::ZipWriter::new(std::fs::File::create(&out_path)?);
    let opts = zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);
    let new_root = format!("{}_{}", info.name, version);
    for i in 0..zin.len() {
        let mut f = zin.by_index(i)?;
        let name = f.name().to_string();
        let (root, rest) = name.split_once('/').unwrap_or((name.as_str(), ""));
        if root.is_empty() || name.contains("..") {
            continue;
        }
        let target = if rest.is_empty() && f.is_dir() { format!("{new_root}/") } else { format!("{new_root}/{rest}") };
        if f.is_dir() {
            zout.add_directory(target, opts)?;
            continue;
        }
        let mut bytes = Vec::new();
        f.read_to_end(&mut bytes)?;
        if rest == "info.json" {
            let mut json: serde_json::Value = serde_json::from_slice(&bytes).context("info.json illisible")?;
            json["version"] = serde_json::json!(version);
            bytes = serde_json::to_vec_pretty(&json)?;
        }
        zout.start_file(target, opts)?;
        zout.write_all(&bytes)?;
    }
    zout.finish()?;
    std::fs::rename(&out_path, path)?;
    Ok(())
}

fn server_settings_json(settings: &Settings) -> serde_json::Value {
    let g = &settings.game;
    let public = g.visibility_public && !settings.factorio_username.is_empty();
    serde_json::json!({
        "name": g.name,
        "description": g.description,
        "tags": g.tags,
        "max_players": g.max_players,
        "visibility": { "public": public, "lan": g.visibility_lan },
        "username": if public { settings.factorio_username.as_str() } else { "" },
        "token": if public { settings.factorio_token.as_str() } else { "" },
        "game_password": g.game_password,
        "require_user_verification": g.require_user_verification,
        "max_upload_in_kilobytes_per_second": g.max_upload_in_kilobytes_per_second,
        "max_upload_slots": 5,
        "minimum_latency_in_ticks": 0,
        "max_heartbeats_per_second": 60,
        "ignore_player_limit_for_returning_players": false,
        "allow_commands": allow_commands(&g.allow_commands),
        "autosave_interval": g.autosave_interval.max(1),
        "autosave_slots": g.autosave_slots.max(1),
        "afk_autokick_interval": g.afk_autokick_interval,
        "auto_pause": g.auto_pause,
        "auto_pause_when_players_connect": false,
        "only_admins_can_pause_the_game": g.only_admins_can_pause_the_game,
        "autosave_only_on_server": g.autosave_only_on_server,
        "non_blocking_saving": g.non_blocking_saving,
    })
}

/// Valeur acceptée par Factorio pour `allow_commands` (admins-only par défaut).
pub fn allow_commands(v: &str) -> &'static str {
    match v {
        "true" => "true",
        "false" => "false",
        _ => "admins-only",
    }
}

pub(crate) fn link_or_copy(src: &Path, dst: &Path) -> Result<()> {
    if std::fs::hard_link(src, dst).is_err() {
        std::fs::copy(src, dst).with_context(|| format!("copie de {}", src.display()))?;
    }
    Ok(())
}

/// Prépare `run/` : mods de la save, réglages du serveur, puis `--sync-mods` pour activer les
/// bons mods et DLC et reprendre les réglages startup enregistrés dans la save.
pub fn prepare_run(app: &App, save: &SaveRec, exe: &Path, on_step: &dyn Fn(String)) -> Result<PathBuf> {
    if !save.ready() {
        bail!("des mods manquent encore : téléchargez-les ou remplacez-les avant de lancer la partie");
    }
    let run = app.save_dir(&save.id).join("run");
    let mods = run.join("mods");
    std::fs::create_dir_all(&mods)?;
    // `/server-save <nom>` écrit dans write-data/saves : sans ce dossier, le serveur plante.
    std::fs::create_dir_all(run.join("saves"))?;
    for e in std::fs::read_dir(&mods)?.flatten() {
        let p = e.path();
        if p.is_file() {
            std::fs::remove_file(p)?;
        }
    }
    let count = save.mods.iter().filter(|m| m.enabled && m.status == ModStatus::Present).count();
    on_step(format!("Préparation des fichiers : {count} mods"));
    link_mods(app, save, &mods)?;
    let settings = app.db().settings.clone();
    std::fs::write(run.join("server-settings.json"), serde_json::to_vec_pretty(&server_settings_json(&settings))?)?;
    write_player_lists(app, &run)?;
    let config = run.join("config.ini");
    std::fs::write(&config, format!("[path]\nread-data=__PATH__executable__/../../data\nwrite-data={}\n", run.display()))?;
    // Fichiers temporaires d'une sauvegarde interrompue : le jeu pourrait les prendre pour la save.
    for dir in [app.save_dir(&save.id), run.join("saves")] {
        for e in std::fs::read_dir(dir).into_iter().flatten().flatten() {
            if e.file_name().to_string_lossy().ends_with(".tmp.zip") {
                let _ = std::fs::remove_file(e.path());
            }
        }
    }
    // --sync-mods charge tous les mods (une minute ou plus avec un gros modpack) : on suit sa
    // sortie pour montrer l'avancement.
    on_step("Vérification des mods et DLC de la save (Factorio charge tous les mods une première fois)".into());
    let mut child = std::process::Command::new(exe)
        .arg("--config")
        .arg(&config)
        .arg("--mod-directory")
        .arg(&mods)
        .arg("--sync-mods")
        .arg(save_file(app, &save.id))
        .env_clear()
        .env("HOME", &run)
        .env("PATH", "/usr/bin:/bin")
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::null())
        .spawn()
        .context("lancement de --sync-mods")?;
    let mut last = String::new();
    let mut steps = crate::game::Steps::default();
    if let Some(out) = child.stdout.take() {
        use std::io::BufRead;
        for line in std::io::BufReader::new(out).lines().map_while(Result::ok) {
            if let Some(m) = steps.feed(&line) {
                on_step(format!("Vérification : {m}"));
            }
            last = line;
        }
    }
    let status = child.wait().context("attente de --sync-mods")?;
    if !status.success() {
        bail!("--sync-mods a échoué : {}", last.trim());
    }
    on_step("Mods de la save vérifiés, lancement du serveur".into());
    apply_mod_choices(&mods, save)?;
    let added = enable_required_builtins(&mods, &data_dir(exe))?;
    if !added.is_empty() {
        app.game.push("manager", format!("Mods intégrés requis activés : {}", added.join(", ")));
    }
    // mod-settings.dat fourni par l'admin : remplace celui que --sync-mods a tiré de la save.
    let custom = mod_settings_path(app, &save.id);
    if custom.is_file() {
        std::fs::copy(&custom, mods.join("mod-settings.dat")).context("copie de mod-settings.dat")?;
    }
    Ok(run)
}

/// mod-settings.dat imposé par l'admin pour une save.
pub fn mod_settings_path(app: &App, id: &str) -> PathBuf {
    app.save_dir(id).join("mod-settings.dat")
}

/// Infos du mod-settings.dat d'une save : celui de l'admin, sinon le dernier tiré de la save.
pub fn mod_settings_info(app: &App, id: &str) -> Option<serde_json::Value> {
    let custom = mod_settings_path(app, id);
    let (path, source) = if custom.is_file() {
        (custom, "upload")
    } else {
        (app.save_dir(id).join("run").join("mods").join("mod-settings.dat"), "save")
    };
    let meta = std::fs::metadata(&path).ok()?;
    let bytes = std::fs::read(&path).ok()?;
    use sha1::Digest;
    let sha1 = hex::encode(sha1::Sha1::digest(&bytes));
    let at = meta.modified().ok()?.duration_since(std::time::UNIX_EPOCH).ok()?.as_secs();
    Some(serde_json::json!({ "size": meta.len(), "sha1": sha1, "at": at, "source": source }))
}

/// Lie les zips des mods activés de la save dans `dir`.
fn link_mods(app: &App, save: &SaveRec, dir: &Path) -> Result<()> {
    for m in save.mods.iter().filter(|m| m.enabled && m.status == ModStatus::Present) {
        let src = mod_path(app, &m.name, m.wanted());
        link_or_copy(&src, &dir.join(src.file_name().unwrap()))?;
    }
    Ok(())
}

/// Réécrit mod-list.json d'après les choix de l'admin : mods désactivés (dont les DLC) et mods
/// ajoutés, que --sync-mods ne connaît pas.
fn apply_mod_choices(mods_dir: &Path, save: &SaveRec) -> Result<()> {
    let mut save = save.clone();
    save.fix_builtin_deps();
    let save = &save;
    let path = mods_dir.join("mod-list.json");
    let mut list: serde_json::Value = std::fs::read(&path)
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_else(|| serde_json::json!({ "mods": [{ "name": "base", "enabled": true }] }));
    let entries = list["mods"].as_array_mut().ok_or_else(|| anyhow!("mod-list.json illisible"))?;
    for m in &save.mods {
        match entries.iter_mut().find(|e| e["name"] == m.name.as_str()) {
            Some(e) => e["enabled"] = serde_json::json!(m.enabled),
            None => entries.push(serde_json::json!({ "name": m.name, "enabled": m.enabled })),
        }
    }
    std::fs::write(&path, serde_json::to_vec_pretty(&list)?)?;
    Ok(())
}

/// Dossier `data` du headless (mods intégrés), à partir de `bin/x64/factorio`.
fn data_dir(exe: &Path) -> PathBuf {
    exe.ancestors().nth(3).map(|root| root.join("data")).unwrap_or_default()
}

/// Active les mods intégrés dont dépend un mod activé : une save d'une version antérieure ne
/// connaît pas ceux apparus depuis (`recycler` en 2.1, requis par quality et space-age), et
/// --sync-mods les laisse désactivés. Renvoie les mods activés ainsi.
fn enable_required_builtins(mods_dir: &Path, data: &Path) -> Result<Vec<String>> {
    let path = mods_dir.join("mod-list.json");
    let mut list: serde_json::Value = serde_json::from_slice(&std::fs::read(&path).context("lecture de mod-list.json")?)?;
    let entries = list["mods"].as_array_mut().ok_or_else(|| anyhow!("mod-list.json illisible"))?;
    // Dépendances : info.json des mods intégrés, puis celui des zips présents.
    let mut deps: std::collections::HashMap<String, Vec<String>> = std::collections::HashMap::new();
    for e in std::fs::read_dir(data).into_iter().flatten().flatten() {
        let info = e.path().join("info.json");
        if let Ok(v) = std::fs::read(&info).map_err(anyhow::Error::from).and_then(|b| Ok(serde_json::from_slice::<serde_json::Value>(&b)?)) {
            let list = v["dependencies"].as_array().map(|a| a.iter().filter_map(|d| d.as_str().map(String::from)).collect()).unwrap_or_default();
            deps.insert(e.file_name().to_string_lossy().into_owned(), list);
        }
    }
    let builtins: std::collections::HashSet<String> = deps.keys().cloned().collect();
    for e in std::fs::read_dir(mods_dir)?.flatten() {
        let p = e.path();
        if p.extension().is_some_and(|x| x == "zip")
            && let Ok((info, _)) = fmm_core::store::read_zip(&p, false)
        {
            deps.entry(info.name.clone()).or_insert(info.dependencies);
        }
    }
    let enabled = |entries: &Vec<serde_json::Value>, name: &str| {
        name == "base" || entries.iter().any(|e| e["name"] == name && e["enabled"] != false)
    };
    let mut added = Vec::new();
    let mut queue: Vec<String> =
        entries.iter().filter(|e| e["enabled"] != false).filter_map(|e| e["name"].as_str().map(String::from)).collect();
    queue.push("base".into());
    while let Some(name) = queue.pop() {
        for raw in deps.get(&name).cloned().unwrap_or_default() {
            let Some(d) = fmm_core::version::Dependency::parse(&raw) else { continue };
            if !d.kind.is_required() || !builtins.contains(&d.name) || enabled(entries, &d.name) {
                continue;
            }
            match entries.iter_mut().find(|e| e["name"] == d.name.as_str()) {
                Some(e) => e["enabled"] = serde_json::json!(true),
                None => entries.push(serde_json::json!({ "name": d.name, "enabled": true })),
            }
            added.push(d.name.clone());
            queue.push(d.name);
        }
    }
    if !added.is_empty() {
        std::fs::write(&path, serde_json::to_vec_pretty(&list)?)?;
    }
    Ok(added)
}

/// Listes de joueurs passées au jeu (--server-adminlist, --server-banlist, --server-whitelist).
pub fn write_player_lists(app: &App, run: &Path) -> Result<()> {
    let lists = app.db().lists.clone();
    let names = |l: &[crate::state::Listed]| serde_json::json!(l.iter().map(|x| x.username.clone()).collect::<Vec<_>>());
    std::fs::write(run.join("server-adminlist.json"), serde_json::to_vec_pretty(&names(&lists.admins))?)?;
    std::fs::write(run.join("server-whitelist.json"), serde_json::to_vec_pretty(&names(&lists.whitelist))?)?;
    let bans: Vec<serde_json::Value> =
        lists.bans.iter().map(|b| serde_json::json!({ "username": b.username, "reason": b.reason })).collect();
    std::fs::write(run.join("server-banlist.json"), serde_json::to_vec_pretty(&bans)?)?;
    Ok(())
}

/// Réglages d'une nouvelle carte.
#[derive(Clone, Debug, Default, serde::Deserialize)]
pub struct MapOptions {
    #[serde(default)]
    pub map_gen_settings: Option<serde_json::Value>,
    #[serde(default)]
    pub map_settings: Option<serde_json::Value>,
    #[serde(default)]
    pub seed: Option<u32>,
}

/// Crée la carte d'une nouvelle partie (`--create`) avec les mods de `save`, puis relit son en-tête
/// (versions et CRC réels des mods).
/// Complète des réglages partiels avec le fichier d'exemple du headless (`data/<name>.example.json`) :
/// Factorio refuse un `map-settings.json` auquel il manque une clé.
pub(crate) fn with_defaults(exe: &Path, name: &str, user: &serde_json::Value) -> serde_json::Value {
    fn merge(base: &mut serde_json::Value, over: &serde_json::Value) {
        match (base, over) {
            (serde_json::Value::Object(b), serde_json::Value::Object(o)) => {
                for (k, v) in o {
                    if v.is_null() {
                        continue;
                    }
                    match b.get_mut(k) {
                        Some(slot) => merge(slot, v),
                        None => {
                            b.insert(k.clone(), v.clone());
                        }
                    }
                }
            }
            (slot, v) => *slot = v.clone(),
        }
    }
    let example = exe
        .parent()
        .and_then(|p| p.parent())
        .and_then(|p| p.parent())
        .map(|root| root.join("data").join(format!("{name}.example.json")))
        .and_then(|f| std::fs::read(f).ok())
        .and_then(|b| serde_json::from_slice::<serde_json::Value>(&b).ok());
    let mut base = example.unwrap_or_else(|| serde_json::json!({}));
    merge(&mut base, user);
    base
}

pub fn create_map(app: &App, save: &SaveRec, exe: &Path, opts: &MapOptions) -> Result<SaveRec> {
    let dir = app.save_dir(&save.id);
    let run = dir.join("run");
    let mods = run.join("mods");
    std::fs::create_dir_all(&mods)?;
    link_mods(app, save, &mods)?;
    let list: Vec<serde_json::Value> = std::iter::once(serde_json::json!({ "name": "base", "enabled": true }))
        .chain(save.mods.iter().filter(|m| m.name != "base").map(|m| serde_json::json!({ "name": m.name, "enabled": m.enabled })))
        .collect();
    std::fs::write(mods.join("mod-list.json"), serde_json::to_vec_pretty(&serde_json::json!({ "mods": list }))?)?;
    let custom = mod_settings_path(app, &save.id);
    if custom.is_file() {
        std::fs::copy(&custom, mods.join("mod-settings.dat")).context("copie de mod-settings.dat")?;
    }
    let config = run.join("config.ini");
    std::fs::write(&config, format!("[path]\nread-data=__PATH__executable__/../../data\nwrite-data={}\n", run.display()))?;
    let dest = save_file(app, &save.id);
    let mut cmd = std::process::Command::new(exe);
    cmd.arg("--config").arg(&config).arg("--mod-directory").arg(&mods).arg("--create").arg(&dest);
    if let Some(v) = &opts.map_gen_settings {
        let f = run.join("map-gen-settings.json");
        std::fs::write(&f, serde_json::to_vec_pretty(&with_defaults(exe, "map-gen-settings", v))?)?;
        cmd.arg("--map-gen-settings").arg(f);
    }
    if let Some(v) = &opts.map_settings {
        let f = run.join("map-settings.json");
        std::fs::write(&f, serde_json::to_vec_pretty(&with_defaults(exe, "map-settings", v))?)?;
        cmd.arg("--map-settings").arg(f);
    }
    if let Some(seed) = opts.seed {
        cmd.arg("--map-gen-seed").arg(seed.to_string());
    }
    let out = cmd.env_clear().env("HOME", &run).env("PATH", "/usr/bin:/bin").output().context("lancement de --create")?;
    if !out.status.success() || !dest.is_file() {
        let log = String::from_utf8_lossy(&out.stdout);
        let last = log.lines().rev().find(|l| l.contains("Error") || l.contains("rror")).or(log.lines().last()).unwrap_or_default();
        bail!("création de la carte impossible : {last}");
    }
    let header = fmm_core::savefile::read(&dest).context("lecture de la nouvelle carte")?;
    let mut rec = save.clone();
    rec.game_version = header.game_version;
    rec.size = std::fs::metadata(&dest).map(|m| m.len()).unwrap_or(0);
    let mut mods: Vec<SaveMod> = header
        .mods
        .iter()
        .zip(header.crcs.iter().chain(std::iter::repeat(&0)))
        .map(|((n, v), crc)| SaveMod {
            name: n.clone(),
            version: v.to_string(),
            crc: *crc,
            status: if is_builtin(n, &[]) { ModStatus::Builtin } else { ModStatus::Missing },
            replacement: None,
            suggestion: None,
            message: String::new(),
            enabled: true,
            added: false,
        })
        .collect();
    // DLC désactivés : absents de l'en-tête, gardés désactivés pour les lancements suivants.
    let disabled: Vec<SaveMod> = save.mods.iter().filter(|m| !m.enabled && !mods.iter().any(|x| x.name == m.name)).cloned().collect();
    mods.extend(disabled);
    rec.mods = mods;
    refresh_status(app, &mut rec);
    Ok(rec)
}

#[derive(Clone, Debug, Serialize)]
pub struct AutoSave {
    pub file: String,
    pub size: u64,
    pub modified: u64,
    /// autosave, manual, scheduled ou safety.
    pub kind: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub note: String,
    pub by: Option<String>,
    pub kept: bool,
}

/// Nom de fichier de copie acceptable (pas de traversée de dossier, pas la save elle-même).
pub fn safe_copy_name(name: &str) -> bool {
    name.ends_with(".zip")
        && name != "save.zip"
        && name.len() <= 80
        && !name.starts_with('.')
        && name.chars().all(|c| c.is_ascii_alphanumeric() || "._-".contains(c))
        && !name.contains("..")
}

/// Type d'une copie d'après son nom ; `None` pour un nom sans préfixe connu.
pub fn file_kind(name: &str) -> Option<&'static str> {
    if !safe_copy_name(name) {
        return None;
    }
    if name.starts_with("_autosave") {
        Some("autosave")
    } else if name.starts_with("fmm-scheduled-") {
        Some("scheduled")
    } else if name.starts_with("fmm-manual-") {
        Some("manual")
    } else if name.starts_with("fmm-safety-") {
        Some("safety")
    } else {
        None
    }
}

fn kind_of(name: &str, metas: &std::collections::BTreeMap<String, crate::state::FileMeta>) -> Option<String> {
    if !safe_copy_name(name) {
        return None;
    }
    file_kind(name).map(str::to_string).or_else(|| metas.get(name).and_then(|m| m.kind.clone()))
}

fn metas_of(app: &App, id: &str) -> std::collections::BTreeMap<String, crate::state::FileMeta> {
    app.db().saves.iter().find(|s| s.id == id).map(|s| s.files.clone()).unwrap_or_default()
}

/// Dossiers où Factorio écrit ses copies (à côté de la save en 2.1, dans run/saves en 2.0).
pub fn copy_dirs(app: &App, id: &str) -> [PathBuf; 2] {
    let dir = app.save_dir(id);
    [dir.clone(), dir.join("run").join("saves")]
}

/// Copies de la partie : autosaves natives et copies du manager (`fmm-*.zip`).
pub fn autosaves(app: &App, id: &str) -> Vec<AutoSave> {
    let metas = metas_of(app, id);
    let mut out: Vec<AutoSave> = copy_dirs(app, id)
        .iter()
        .flat_map(|d| std::fs::read_dir(d).into_iter().flatten().flatten())
        .filter_map(|e| {
            let file = e.file_name().to_string_lossy().to_string();
            let kind = kind_of(&file, &metas)?;
            let meta = e.metadata().ok()?;
            let m = metas.get(&file).cloned().unwrap_or_default();
            Some(AutoSave {
                size: meta.len(),
                modified: meta.modified().ok()?.duration_since(std::time::UNIX_EPOCH).ok()?.as_secs(),
                kind,
                note: m.note,
                by: m.by,
                kept: m.kept,
                file,
            })
        })
        .collect();
    out.sort_by_key(|a| std::cmp::Reverse(a.modified));
    out
}

/// Chemin d'une copie d'une partie (nom contrôlé : pas de traversée de dossier).
pub fn autosave_path(app: &App, id: &str, file: &str) -> Option<PathBuf> {
    kind_of(file, &metas_of(app, id))?;
    copy_dirs(app, id).into_iter().map(|d| d.join(file)).find(|p| p.is_file())
}

/// Nom libre pour une copie du manager : `fmm-<type>-<horodatage>.zip`.
pub fn new_copy_name(app: &App, id: &str, kind: &str) -> String {
    let mut t = now();
    loop {
        let name = format!("fmm-{kind}-{t}.zip");
        if !copy_exists(app, id, &name) {
            return name;
        }
        t += 1;
    }
}

pub fn set_file_meta(app: &App, id: &str, file: &str, f: impl FnOnce(&mut crate::state::FileMeta)) -> Result<()> {
    app.update(|db| {
        if let Some(s) = db.saves.iter_mut().find(|s| s.id == id) {
            f(s.files.entry(file.to_string()).or_default());
        }
    })?;
    Ok(())
}

/// Copie le fichier de la save (partie arrêtée) sous le nom `name`.
pub fn copy_current(app: &App, id: &str, name: &str) -> Result<()> {
    std::fs::copy(save_file(app, id), app.save_dir(id).join(name)).context("copie de la save")?;
    Ok(())
}

/// Le nom est-il déjà pris par un fichier de la partie ?
pub fn copy_exists(app: &App, id: &str, name: &str) -> bool {
    copy_dirs(app, id).iter().any(|d| d.join(name).exists())
}

pub fn delete_copy(app: &App, id: &str, file: &str) -> Result<()> {
    let p = autosave_path(app, id, file).ok_or_else(|| anyhow!("copie introuvable"))?;
    std::fs::remove_file(p)?;
    app.update(|db| {
        if let Some(s) = db.saves.iter_mut().find(|s| s.id == id) {
            s.files.remove(file);
        }
    })?;
    Ok(())
}

/// Supprime les copies planifiées au-delà des `keep` plus récentes (sauf les conservées).
pub fn prune_scheduled(app: &App, id: &str, keep: u32) -> usize {
    let old: Vec<String> = autosaves(app, id)
        .into_iter()
        .filter(|a| a.kind == "scheduled" && !a.kept)
        .skip(keep.max(1) as usize)
        .map(|a| a.file)
        .collect();
    old.iter().filter(|f| delete_copy(app, id, f).is_ok()).count()
}

/// Remplace la save par une de ses copies (partie arrêtée) ; l'actuelle est gardée en copie de sécurité.
pub fn restore_autosave(app: &App, id: &str, file: &str) -> Result<()> {
    let src = autosave_path(app, id, file).ok_or_else(|| anyhow!("copie introuvable"))?;
    let backup = new_copy_name(app, id, "safety");
    copy_current(app, id, &backup)?;
    set_file_meta(app, id, &backup, |m| m.note = format!("Avant restauration de {file}"))?;
    std::fs::copy(&src, save_file(app, id))?;
    Ok(())
}

/// Mods lus dans l'en-tête d'une save.
fn header_mods(header: &fmm_core::savefile::SaveMods) -> Vec<SaveMod> {
    header
        .mods
        .iter()
        .zip(header.crcs.iter().chain(std::iter::repeat(&0)))
        .map(|((n, v), crc)| SaveMod {
            name: n.clone(),
            version: v.to_string(),
            crc: *crc,
            status: if is_builtin(n, &[]) { ModStatus::Builtin } else { ModStatus::Missing },
            replacement: None,
            suggestion: None,
            message: String::new(),
            enabled: true,
            added: false,
        })
        .collect()
}

fn get_save(app: &App, id: &str) -> Result<SaveRec> {
    app.db().saves.iter().find(|s| s.id == id).cloned().ok_or_else(|| anyhow!("save introuvable"))
}

fn put_save(app: &App, rec: SaveRec) -> Result<()> {
    app.update(|db| {
        if let Some(s) = db.saves.iter_mut().find(|s| s.id == rec.id) {
            *s = rec;
        }
    })?;
    Ok(())
}

#[derive(Clone, Debug, Serialize)]
pub struct ModChange {
    pub name: String,
    pub from: Option<String>,
    pub to: Option<String>,
}

fn pending_replace(app: &App, id: &str) -> PathBuf {
    app.save_dir(id).join("replace.pending.zip")
}

/// Remplacement du fichier, étape 1 : garde le nouveau fichier de côté et renvoie les écarts de mods.
pub fn replace_preview(app: &App, id: &str, tmp: &Path) -> Result<Vec<ModChange>> {
    let rec = get_save(app, id)?;
    let header = fmm_core::savefile::read(tmp).context("lecture de la sauvegarde")?;
    let dest = pending_replace(app, id);
    std::fs::rename(tmp, &dest).or_else(|_| std::fs::copy(tmp, &dest).map(|_| ()))?;
    let new_mods = header_mods(&header);
    let old: Vec<&SaveMod> = rec.mods.iter().filter(|m| m.enabled && m.status != ModStatus::Builtin).collect();
    let mut out = Vec::new();
    for m in new_mods.iter().filter(|m| m.status != ModStatus::Builtin) {
        match old.iter().find(|o| o.name == m.name) {
            None => out.push(ModChange { name: m.name.clone(), from: None, to: Some(m.version.clone()) }),
            Some(o) if o.wanted() != m.version => {
                out.push(ModChange { name: m.name.clone(), from: Some(o.wanted().to_string()), to: Some(m.version.clone()) })
            }
            _ => {}
        }
    }
    for o in old.iter().filter(|o| !new_mods.iter().any(|m| m.name == o.name)) {
        out.push(ModChange { name: o.name.clone(), from: Some(o.wanted().to_string()), to: None });
    }
    out.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Ok(out)
}

/// Remplacement du fichier, étape 2 : copie de sécurité, nouveau fichier, mods de son en-tête.
pub fn replace_apply(app: &App, id: &str) -> Result<SaveRec> {
    let pending = pending_replace(app, id);
    if !pending.is_file() {
        bail!("aucun fichier en attente : renvoyez-le");
    }
    let backup = new_copy_name(app, id, "safety");
    copy_current(app, id, &backup)?;
    set_file_meta(app, id, &backup, |m| m.note = "Avant remplacement du fichier".into())?;
    let dest = save_file(app, id);
    std::fs::rename(&pending, &dest)?;
    let header = fmm_core::savefile::read(&dest).context("lecture de la sauvegarde")?;
    let mut rec = get_save(app, id)?;
    let old = rec.mods.clone();
    let mut mods = header_mods(&header);
    for m in &mut mods {
        // Choix de l'admin conservés quand le mod n'a pas changé (version voisine, désactivation).
        if let Some(o) = old.iter().find(|o| o.name == m.name && o.version == m.version) {
            m.replacement = o.replacement.clone();
            m.enabled = o.enabled;
        }
    }
    let disabled: Vec<SaveMod> =
        old.iter().filter(|o| !o.enabled && o.status == ModStatus::Builtin && !mods.iter().any(|m| m.name == o.name)).cloned().collect();
    mods.extend(disabled);
    rec.mods = mods;
    rec.game_version = header.game_version;
    rec.size = std::fs::metadata(&dest).map(|m| m.len()).unwrap_or(0);
    refresh_status(app, &mut rec);
    put_save(app, rec.clone())?;
    Ok(rec)
}

/// Taille de la save relue sur le disque (après une restauration).
pub fn refresh_size(app: &App, id: &str) -> Result<()> {
    let size = std::fs::metadata(save_file(app, id)).map(|m| m.len()).unwrap_or(0);
    app.update(|db| {
        if let Some(s) = db.saves.iter_mut().find(|s| s.id == id) {
            s.size = size;
        }
    })?;
    Ok(())
}

#[derive(Clone, Debug, Serialize)]
pub struct MigrationLine {
    pub name: String,
    pub from: String,
    pub to: Option<String>,
    /// ok, none (aucune release pour la branche) ou patched (version modifiée localement).
    pub result: &'static str,
}

fn is_patch_version(v: &str) -> bool {
    v.split('.').nth(2).and_then(|p| p.parse::<u32>().ok()).is_some_and(|p| p >= 65000)
}

/// Aperçu de migration : pour chaque mod activé, la release la plus récente publiée pour `branch`.
pub fn migration_plan(app: &App, id: &str, branch: &str) -> Result<Vec<MigrationLine>> {
    let rec = get_save(app, id)?;
    let mods: Vec<&SaveMod> = rec.mods.iter().filter(|m| m.enabled && m.status != ModStatus::Builtin).collect();
    let names: Vec<String> = mods.iter().map(|m| m.name.clone()).collect();
    let portal = Portal::new(app.cfg.cache_dir().join("portal"))?;
    let releases = portal.releases_for(&names).context("portail des mods injoignable")?;
    let mut out: Vec<MigrationLine> = mods
        .iter()
        .map(|m| {
            let best = releases
                .get(&m.name)
                .into_iter()
                .flatten()
                .filter(|r| r.factorio() == branch)
                .max_by_key(|r| r.ver())
                .map(|r| r.version.clone());
            let result = match (&best, is_patch_version(m.wanted())) {
                (Some(_), _) => "ok",
                (None, true) => "patched",
                (None, false) => "none",
            };
            MigrationLine { name: m.name.clone(), from: m.wanted().to_string(), to: best, result }
        })
        .collect();
    out.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Ok(out)
}

/// Migration : copie de sécurité, mods passés aux releases de la branche cible (ceux sans release
/// sont désactivés), version du jeu cible. La carte est convertie par Factorio au lancement.
pub fn migrate(app: &App, id: &str, version: &str) -> Result<SaveRec> {
    let branch = crate::state::branch_of(version);
    let plan = migration_plan(app, id, &branch)?;
    let backup = new_copy_name(app, id, "safety");
    copy_current(app, id, &backup)?;
    set_file_meta(app, id, &backup, |m| m.note = format!("Avant migration vers {branch}"))?;
    let mut rec = get_save(app, id)?;
    for m in rec.mods.iter_mut().filter(|m| m.enabled && m.status != ModStatus::Builtin) {
        match plan.iter().find(|l| l.name == m.name) {
            Some(MigrationLine { result: "ok", to: Some(to), .. }) => {
                m.replacement = (to != &m.version).then(|| to.clone());
                m.suggestion = None;
                m.message.clear();
                m.status = ModStatus::Missing;
            }
            Some(MigrationLine { result: "none", .. }) => m.enabled = false,
            _ => {}
        }
    }
    // DLC : ceux de la nouvelle version sont gérés au lancement par --sync-mods.
    rec.game_version = version.to_string();
    rec.headless_version = None;
    refresh_status(app, &mut rec);
    put_save(app, rec.clone())?;
    Ok(rec)
}

pub fn delete(app: &App, id: &str) -> Result<()> {
    let dir = app.save_dir(id);
    app.update(|db| db.saves.retain(|s| s.id != id))?;
    if dir.starts_with(app.cfg.saves_dir()) && dir.is_dir() {
        std::fs::remove_dir_all(dir)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn enables_required_builtins() {
        let root = std::env::temp_dir().join(format!("fmm-builtins-{}", new_id()));
        let data = root.join("data");
        let mods = root.join("mods");
        for (name, deps) in [
            ("base", "[]"),
            ("recycler", r#"["base >= 2.1.0"]"#),
            ("quality", r#"["base >= 2.1.0", "recycler >= 2.1.0"]"#),
            ("space-age", r#"["base", "quality", "recycler", "? elevated-rails"]"#),
            ("elevated-rails", r#"["base"]"#),
        ] {
            std::fs::create_dir_all(data.join(name)).unwrap();
            std::fs::write(data.join(name).join("info.json"), format!(r#"{{"name":"{name}","dependencies":{deps}}}"#)).unwrap();
        }
        std::fs::create_dir_all(&mods).unwrap();
        // Liste écrite par --sync-mods pour une save 2.0 : recycler désactivé, elevated-rails absent.
        std::fs::write(
            mods.join("mod-list.json"),
            r#"{"mods":[{"name":"base","enabled":true},{"name":"quality","enabled":true},{"name":"space-age","enabled":true},{"name":"recycler","enabled":false}]}"#,
        )
        .unwrap();
        let added = enable_required_builtins(&mods, &data).unwrap();
        assert_eq!(added, vec!["recycler".to_string()]);
        let list: serde_json::Value = serde_json::from_slice(&std::fs::read(mods.join("mod-list.json")).unwrap()).unwrap();
        let state = |n: &str| list["mods"].as_array().unwrap().iter().find(|e| e["name"] == n).map(|e| e["enabled"] == true);
        assert_eq!(state("recycler"), Some(true));
        // Dépendance optionnelle : pas ajoutée.
        assert_eq!(state("elevated-rails"), None);
        // Rien à faire au second passage.
        assert!(enable_required_builtins(&mods, &data).unwrap().is_empty());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn cleans_names() {
        assert_eq!(clean_name("Ma base.zip"), "Ma base");
        assert_eq!(clean_name("  .zip"), "Partie");
    }
}
