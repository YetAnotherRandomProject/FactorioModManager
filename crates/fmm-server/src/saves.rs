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

fn mod_path(app: &App, name: &str, version: &str) -> PathBuf {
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
    let mods = header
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
        })
        .collect();
    let mut rec = SaveRec {
        id,
        name: clean_name(name),
        game_version: header.game_version,
        size: std::fs::metadata(&dest).map(|m| m.len()).unwrap_or(0),
        uploaded_at: now(),
        last_played: None,
        headless_version: None,
        mods,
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
        .filter(|(_, m)| matches!(m.status, ModStatus::Missing | ModStatus::Error))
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
        save.mods.iter().filter(|m| !matches!(m.status, ModStatus::Builtin | ModStatus::Present)).map(|m| m.name.clone()).collect();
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

/// Ajoute un zip de mod envoyé à la main au dépôt, puis met à jour les saves.
pub fn add_mod_zip(app: &App, tmp: &Path) -> Result<(String, String)> {
    let info = store(app)?.add_file(tmp, AddMode::Move)?;
    app.update(|db| {
        for s in &mut db.saves {
            refresh_status(app, s);
        }
    })?;
    Ok((info.name, info.version.to_string()))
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
        "max_upload_in_kilobytes_per_second": 0,
        "max_upload_slots": 5,
        "minimum_latency_in_ticks": 0,
        "max_heartbeats_per_second": 60,
        "ignore_player_limit_for_returning_players": false,
        "allow_commands": "admins-only",
        "autosave_interval": g.autosave_interval.max(1),
        "autosave_slots": g.autosave_slots.max(1),
        "afk_autokick_interval": 0,
        "auto_pause": g.auto_pause,
        "auto_pause_when_players_connect": false,
        "only_admins_can_pause_the_game": g.only_admins_can_pause_the_game,
        "autosave_only_on_server": g.autosave_only_on_server,
        "non_blocking_saving": g.non_blocking_saving,
    })
}

fn link_or_copy(src: &Path, dst: &Path) -> Result<()> {
    if std::fs::hard_link(src, dst).is_err() {
        std::fs::copy(src, dst).with_context(|| format!("copie de {}", src.display()))?;
    }
    Ok(())
}

/// Prépare `run/` : mods de la save, réglages du serveur, puis `--sync-mods` pour activer les
/// bons mods et DLC et reprendre les réglages startup enregistrés dans la save.
pub fn prepare_run(app: &App, save: &SaveRec, exe: &Path) -> Result<PathBuf> {
    if !save.ready() {
        bail!("des mods manquent encore : téléchargez-les ou remplacez-les avant de lancer la partie");
    }
    let run = app.save_dir(&save.id).join("run");
    let mods = run.join("mods");
    std::fs::create_dir_all(&mods)?;
    for e in std::fs::read_dir(&mods)?.flatten() {
        let p = e.path();
        if p.is_file() {
            std::fs::remove_file(p)?;
        }
    }
    for m in save.mods.iter().filter(|m| m.status == ModStatus::Present) {
        let src = mod_path(app, &m.name, m.wanted());
        link_or_copy(&src, &mods.join(src.file_name().unwrap()))?;
    }
    let settings = app.db().settings.clone();
    std::fs::write(run.join("server-settings.json"), serde_json::to_vec_pretty(&server_settings_json(&settings))?)?;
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
    let out = std::process::Command::new(exe)
        .arg("--config")
        .arg(&config)
        .arg("--mod-directory")
        .arg(&mods)
        .arg("--sync-mods")
        .arg(save_file(app, &save.id))
        .env_clear()
        .env("HOME", &run)
        .env("PATH", "/usr/bin:/bin")
        .output()
        .context("lancement de --sync-mods")?;
    if !out.status.success() {
        bail!("--sync-mods a échoué : {}", String::from_utf8_lossy(&out.stdout).lines().last().unwrap_or_default());
    }
    Ok(run)
}

#[derive(Clone, Debug, Serialize)]
pub struct AutoSave {
    pub file: String,
    pub size: u64,
    pub modified: u64,
}

/// Autosaves natives de la partie (à côté de la save en 2.1, dans run/saves en 2.0).
pub fn autosaves(app: &App, id: &str) -> Vec<AutoSave> {
    let dir = app.save_dir(id);
    let mut out: Vec<AutoSave> = [dir.clone(), dir.join("run").join("saves")]
        .iter()
        .flat_map(|d| std::fs::read_dir(d).into_iter().flatten().flatten())
        .filter(|e| {
            let n = e.file_name().to_string_lossy().to_string();
            n.starts_with("_autosave") && n.ends_with(".zip")
        })
        .filter_map(|e| {
            let meta = e.metadata().ok()?;
            Some(AutoSave {
                file: e.file_name().to_string_lossy().to_string(),
                size: meta.len(),
                modified: meta
                    .modified()
                    .ok()?
                    .duration_since(std::time::UNIX_EPOCH)
                    .ok()?
                    .as_secs(),
            })
        })
        .collect();
    out.sort_by_key(|a| std::cmp::Reverse(a.modified));
    out
}

/// Chemin d'une autosave d'une partie (nom contrôlé : pas de traversée de dossier).
pub fn autosave_path(app: &App, id: &str, file: &str) -> Option<PathBuf> {
    if file.contains('/') || file.contains("..") || !file.starts_with("_autosave") {
        return None;
    }
    let dir = app.save_dir(id);
    [dir.join(file), dir.join("run").join("saves").join(file)].into_iter().find(|p| p.is_file())
}

/// Remplace la save par une de ses autosaves (partie arrêtée).
pub fn restore_autosave(app: &App, id: &str, file: &str) -> Result<()> {
    let src = autosave_path(app, id, file).ok_or_else(|| anyhow!("autosave introuvable"))?;
    let dest = save_file(app, id);
    let backup = app.save_dir(id).join("save.before-restore.zip");
    std::fs::copy(&dest, &backup)?;
    std::fs::copy(&src, &dest)?;
    Ok(())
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
    fn cleans_names() {
        assert_eq!(clean_name("Ma base.zip"), "Ma base");
        assert_eq!(clean_name("  .zip"), "Partie");
    }
}
