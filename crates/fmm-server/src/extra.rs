//! Routes complémentaires : journal, joueurs, dépôt de mods, distribution publique, portail,
//! mises à jour, édition du modpack d'une save et création de partie.

use anyhow::anyhow;
use axum::extract::{Path, Query, State};
use axum::response::Response;
use axum::routing::{delete, get, post, put};
use axum::{Json, Router};
use serde::Deserialize;
use serde_json::{Value, json};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

use fmm_core::portal::Portal;
use fmm_core::store::Store;
use fmm_core::version::{Version, factorio_compatible, is_builtin};

use crate::api::{ApiError, ApiResult, User, file_response, start_resolve};
use crate::game::{self, Status};
use crate::headless;
use crate::saves;
use crate::state::{App, Ban, Listed, ModStatus, Role, SaveMod, SaveRec, now};

pub fn routes() -> Router<App> {
    Router::new()
        .route("/audit", get(audit_list))
        .route("/players", get(players_get))
        .route("/players/list", post(players_list_op))
        .route("/players/whitelist", put(whitelist_toggle))
        .route("/repo", get(repo_list))
        .route("/repo/{name}/{version}", delete(repo_delete))
        .route("/repo/{name}/{version}/download", get(repo_download))
        .route("/repo/{name}/{version}/public", post(repo_public))
        .route("/repo/{name}/{version}/ack", post(repo_ack))
        .route("/public/modpack", get(public_modpack))
        .route("/public/mods/{file}", get(public_mod_file))
        .route("/portal/search", get(portal_search))
        .route("/portal/mods/{name}", get(portal_mod))
        .route("/portal/mods/{name}/changelog", get(portal_changelog))
        .route("/updates", get(updates))
        .route("/saves/{id}/mods", put(save_mods_put))
        .route("/games/new", post(new_game))
}

fn blocking_err(e: tokio::task::JoinError) -> ApiError {
    anyhow!("{e}").into()
}

fn portal(app: &App) -> anyhow::Result<Portal> {
    Portal::new(app.cfg.cache_dir().join("portal"))
}

fn store(app: &App) -> anyhow::Result<Store> {
    Store::new(app.cfg.mods_dir(), app.cfg.cache_dir().join("icons"))
}

fn user(u: &User) -> Option<&str> {
    Some(u.0.username.as_str())
}

// ---------------------------------------------------------------- journal

#[derive(Deserialize)]
struct AuditQuery {
    limit: Option<usize>,
}

async fn audit_list(State(app): State<App>, u: User, Query(q): Query<AuditQuery>) -> ApiResult {
    u.require(Role::Admin)?;
    let n = q.limit.unwrap_or(1000).min(2000);
    let list: Vec<_> = app.db().audit.iter().rev().take(n).cloned().collect();
    Ok(Json(json!({ "entries": list })))
}

// ---------------------------------------------------------------- joueurs

async fn players_get(State(app): State<App>, _u: User) -> Json<Value> {
    let online = app.game.state().players;
    let db = app.db();
    let t = now();
    let mut known: Vec<Value> = db
        .players
        .iter()
        .map(|(n, p)| {
            json!({
                "username": n,
                "first_seen": p.first_seen,
                "last_seen": if p.joined_at.is_some() { t } else { p.last_seen },
                "sessions": p.sessions,
                "playtime": p.playtime + p.joined_at.map(|j| t.saturating_sub(j)).unwrap_or(0),
                "online": online.contains(n),
            })
        })
        .collect();
    // Joueurs connectés avant le suivi (redémarrage du manager pendant la partie).
    for p in online.iter().filter(|p| !db.players.contains_key(*p)) {
        known.push(json!({ "username": p, "first_seen": t, "last_seen": t, "sessions": 1, "playtime": 0, "online": true }));
    }
    Json(json!({ "known": known, "lists": db.lists }))
}

fn valid_player(name: &str) -> bool {
    !name.is_empty() && name.len() <= 60 && name.chars().all(|c| c.is_ascii_alphanumeric() || "_-.".contains(c))
}

#[derive(Deserialize)]
struct ListOp {
    /// admins, bans ou whitelist.
    kind: String,
    /// add ou remove.
    op: String,
    username: String,
    #[serde(default)]
    reason: String,
}

/// Envoie une commande au jeu s'il tourne ; renvoie vrai si elle a été appliquée.
async fn rcon_if_running(app: &App, command: &str) -> bool {
    app.game.state().status == Status::Running && game::rcon(app, command).await.is_ok()
}

async fn players_list_op(State(app): State<App>, u: User, Json(b): Json<ListOp>) -> ApiResult {
    u.require(if b.kind == "admins" { Role::Admin } else { Role::Moderator })?;
    let name = b.username.trim().to_string();
    if !valid_player(&name) {
        return Err(ApiError::bad("nom de joueur invalide"));
    }
    let add = match b.op.as_str() {
        "add" => true,
        "remove" => false,
        _ => return Err(ApiError::bad("opération inconnue")),
    };
    let reason: String = b.reason.chars().filter(|c| !c.is_control()).take(200).collect();
    let by = Some(u.0.username.clone());
    let at = now();
    let command = app.update(|db| -> Result<String, ApiError> {
        let l = &mut db.lists;
        let listed = || Listed { username: name.clone(), at, by: by.clone() };
        Ok(match (b.kind.as_str(), add) {
            ("admins", true) => {
                if !l.admins.iter().any(|x| x.username == name) {
                    l.admins.push(listed());
                }
                format!("/promote {name}")
            }
            ("admins", false) => {
                l.admins.retain(|x| x.username != name);
                format!("/demote {name}")
            }
            ("bans", true) => {
                l.bans.retain(|x| x.username != name);
                l.bans.push(Ban { username: name.clone(), reason: reason.clone(), at, by: by.clone() });
                format!("/ban {name} {reason}").trim_end().to_string()
            }
            ("bans", false) => {
                l.bans.retain(|x| x.username != name);
                format!("/unban {name}")
            }
            ("whitelist", true) => {
                if !l.whitelist.iter().any(|x| x.username == name) {
                    l.whitelist.push(listed());
                }
                format!("/whitelist add {name}")
            }
            ("whitelist", false) => {
                l.whitelist.retain(|x| x.username != name);
                format!("/whitelist remove {name}")
            }
            _ => return Err(ApiError::bad("liste inconnue")),
        })
    })??;
    app.audit(user(&u), &format!("player.{}.{}", b.kind, b.op), &name, json!({ "reason": reason }));
    let applied = if rcon_if_running(&app, &command).await { "rcon" } else { "next_start" };
    Ok(Json(json!({ "applied": applied, "lists": app.db().lists })))
}

#[derive(Deserialize)]
struct WhitelistBody {
    enabled: bool,
}

async fn whitelist_toggle(State(app): State<App>, u: User, Json(b): Json<WhitelistBody>) -> ApiResult {
    u.require(Role::Admin)?;
    app.update(|db| db.lists.whitelist_enabled = b.enabled)?;
    app.audit(user(&u), "player.whitelist.toggle", "whitelist", json!({ "enabled": b.enabled }));
    let cmd = if b.enabled { "/whitelist enable" } else { "/whitelist disable" };
    let applied = if rcon_if_running(&app, cmd).await { "rcon" } else { "next_start" };
    Ok(Json(json!({ "applied": applied, "lists": app.db().lists })))
}

// ---------------------------------------------------------------- dépôt de mods

/// SHA-1 des zips du dépôt, mis en cache tant que le fichier ne change pas.
fn sha1_of(path: &std::path::Path) -> String {
    static CACHE: OnceLock<Mutex<HashMap<PathBuf, (u64, u64, String)>>> = OnceLock::new();
    let cache = CACHE.get_or_init(Default::default);
    let Ok(meta) = std::fs::metadata(path) else { return String::new() };
    let mtime = meta.modified().ok().and_then(|m| m.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_secs()).unwrap_or(0);
    if let Some((len, mt, h)) = cache.lock().unwrap().get(path)
        && *len == meta.len()
        && *mt == mtime
    {
        return h.clone();
    }
    let h = std::fs::read(path)
        .map(|b| {
            use sha1::Digest;
            hex::encode(sha1::Sha1::digest(&b))
        })
        .unwrap_or_default();
    cache.lock().unwrap().insert(path.to_path_buf(), (meta.len(), mtime, h.clone()));
    h
}

fn mtime(path: &std::path::Path) -> u64 {
    std::fs::metadata(path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|m| m.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// Mods de la partie en cours (ceux que le serveur distribue) : la liste figée au lancement, pas
/// celle de la save, qui peut avoir changé depuis pour le prochain démarrage.
fn running_mods(app: &App) -> Option<(SaveRec, Vec<SaveMod>)> {
    let st = app.game.state();
    if st.status == Status::Stopped {
        return None;
    }
    let mut save = app.db().saves.iter().find(|s| Some(&s.id) == st.save_id.as_ref()).cloned()?;
    if let Some(launched) = st.mods {
        save.mods = launched;
    }
    let mods = save.mods.iter().filter(|m| m.enabled && m.status == ModStatus::Present).cloned().collect();
    Some((save, mods))
}

async fn repo_list(State(app): State<App>, _u: User) -> ApiResult {
    let a = app.clone();
    let list = tokio::task::spawn_blocking(move || -> anyhow::Result<Vec<Value>> {
        let index = store(&a)?.scan();
        let saves = a.db().saves.clone();
        let (private, acks) = {
            let db = a.db();
            (db.settings.private_mods.clone(), db.settings.license_acks.clone())
        };
        let running: Vec<(String, String)> =
            running_mods(&a).map(|(_, m)| m.iter().map(|m| (m.name.clone(), m.wanted().to_string())).collect()).unwrap_or_default();
        let mut out = Vec::new();
        for infos in index.values() {
            for i in infos {
                let v = i.version.to_string();
                let refs: Vec<Value> = saves
                    .iter()
                    .filter(|s| s.mods.iter().any(|m| m.name == i.name && m.wanted() == v))
                    .map(|s| json!({ "save_id": s.id, "save_name": s.name }))
                    .collect();
                out.push(json!({
                    "name": i.name,
                    "version": v,
                    "title": i.title,
                    "author": i.author,
                    "description": i.description,
                    "factorio_version": i.factorio_version,
                    "dependencies": i.dependencies,
                    "size": std::fs::metadata(&i.path).map(|m| m.len()).unwrap_or(0),
                    "sha1": sha1_of(&i.path),
                    "added_at": mtime(&i.path),
                    "refs": refs,
                    "distributed": running.iter().any(|(n, rv)| *n == i.name && *rv == v),
                    "serve_public": !private.contains(&format!("{}@{v}", i.name)),
                    "license_ack": acks.contains(&format!("{}@{v}", i.name)),
                }));
            }
        }
        Ok(out)
    })
    .await
    .map_err(blocking_err)??;
    Ok(Json(json!({ "mods": list })))
}

#[derive(Deserialize)]
struct PublicBody {
    serve: bool,
}

async fn repo_public(State(app): State<App>, u: User, Path((name, version)): Path<(String, String)>, Json(b): Json<PublicBody>) -> ApiResult {
    u.require(Role::Admin)?;
    repo_path(&app, &name, &version).ok_or_else(|| ApiError::not_found("mod"))?;
    let key = format!("{name}@{version}");
    app.update(|db| {
        if b.serve {
            db.settings.private_mods.remove(&key);
        } else {
            db.settings.private_mods.insert(key.clone());
        }
    })?;
    app.audit(user(&u), "mod.public", &name, json!({ "version": version, "serve": b.serve }));
    Ok(Json(json!({})))
}

async fn repo_ack(State(app): State<App>, u: User, Path((name, version)): Path<(String, String)>) -> ApiResult {
    u.require(Role::Admin)?;
    repo_path(&app, &name, &version).ok_or_else(|| ApiError::not_found("mod"))?;
    app.update(|db| db.settings.license_acks.insert(format!("{name}@{version}")))?;
    app.audit(user(&u), "mod.license_ack", &name, json!({ "version": version }));
    Ok(Json(json!({})))
}

async fn repo_delete(State(app): State<App>, u: User, Path((name, version)): Path<(String, String)>) -> ApiResult {
    u.require(Role::Admin)?;
    let used: Vec<String> = app
        .db()
        .saves
        .iter()
        .filter(|s| s.mods.iter().any(|m| m.name == name && m.wanted() == version))
        .map(|s| s.name.clone())
        .collect();
    if !used.is_empty() {
        return Err(ApiError::conflict(format!("utilisé par : {}", used.join(", "))));
    }
    if running_mods(&app).is_some_and(|(_, m)| m.iter().any(|m| m.name == name && m.wanted() == version)) {
        return Err(ApiError::conflict("distribué par la partie en cours jusqu'à son redémarrage"));
    }
    let v: Version = version.parse().map_err(|_| ApiError::bad("version invalide"))?;
    let st = store(&app)?;
    let index = st.scan();
    let info = fmm_core::store::find(&index, &name, &v).ok_or_else(|| ApiError::not_found("mod"))?;
    st.remove(info)?;
    app.audit(user(&u), "mod.delete", &name, json!({ "version": version }));
    Ok(Json(json!({})))
}

fn repo_path(app: &App, name: &str, version: &str) -> Option<PathBuf> {
    if [name, version].iter().any(|s| s.contains('/') || s.contains("..") || s.contains('\\')) {
        return None;
    }
    let p = app.cfg.mods_dir().join(name).join(format!("{name}_{version}.zip"));
    p.is_file().then_some(p)
}

async fn repo_download(State(app): State<App>, _u: User, Path((name, version)): Path<(String, String)>) -> ApiResult<Response> {
    let p = repo_path(&app, &name, &version).ok_or_else(|| ApiError::not_found("mod"))?;
    file_response(&p, &format!("{name}_{version}.zip")).await
}

// ---------------------------------------------------------------- distribution publique

/// Modpack de la partie en cours, pour le mod manager de bureau : le portail reste la source
/// principale, le serveur fournit le SHA-1 et le zip en secours.
async fn public_modpack(State(app): State<App>) -> ApiResult {
    let a = app.clone();
    let v = tokio::task::spawn_blocking(move || {
        let name = a.db().settings.game.name.clone();
        match running_mods(&a) {
            None => json!({ "running": false, "server": name }),
            Some((save, mods)) => {
                let private = a.db().settings.private_mods.clone();
                let list: Vec<Value> = mods
                    .iter()
                    .filter_map(|m| {
                        let p = repo_path(&a, &m.name, m.wanted())?;
                        // Mod non distribué : les joueurs le récupèrent ailleurs (portail).
                        let public = !private.contains(&format!("{}@{}", m.name, m.wanted()));
                        Some(json!({
                            "name": m.name,
                            "version": m.wanted(),
                            "sha1": sha1_of(&p),
                            "size": std::fs::metadata(&p).map(|x| x.len()).unwrap_or(0),
                            "url": public.then(|| format!("/api/public/mods/{}_{}.zip", m.name, m.wanted())),
                        }))
                    })
                    .collect();
                let builtins: Vec<Value> = save
                    .mods
                    .iter()
                    .filter(|m| m.status == ModStatus::Builtin)
                    .map(|m| json!({ "name": m.name, "enabled": m.enabled }))
                    .collect();
                json!({
                    "running": true,
                    "server": name,
                    "game_version": a.game.state().version.unwrap_or(save.game_version.clone()),
                    "mods": list,
                    "builtins": builtins,
                })
            }
        }
    })
    .await
    .map_err(blocking_err)?;
    Ok(Json(v))
}

async fn public_mod_file(State(app): State<App>, Path(file): Path<String>) -> ApiResult<Response> {
    let (_, mods) = running_mods(&app).ok_or_else(|| ApiError::not_found("mod"))?;
    let m = mods
        .iter()
        .find(|m| format!("{}_{}.zip", m.name, m.wanted()) == file)
        .ok_or_else(|| ApiError::not_found("mod"))?;
    if app.db().settings.private_mods.contains(&format!("{}@{}", m.name, m.wanted())) {
        return Err(ApiError::not_found("mod"));
    }
    let p = repo_path(&app, &m.name, m.wanted()).ok_or_else(|| ApiError::not_found("mod"))?;
    file_response(&p, &file).await
}

// ---------------------------------------------------------------- portail

#[derive(Deserialize)]
struct SearchQuery {
    #[serde(default)]
    q: String,
    /// Branche du jeu (« 2.1 ») : ne garde que les mods publiés pour elle.
    branch: Option<String>,
}

async fn portal_search(State(app): State<App>, _u: User, Query(q): Query<SearchQuery>) -> ApiResult {
    let a = app.clone();
    let list = tokio::task::spawn_blocking(move || -> anyhow::Result<Vec<Value>> {
        let all = portal(&a)?.list_all(Duration::from_secs(6 * 3600))?;
        Ok(fmm_core::portal::search(&all, &q.q, None, q.branch.as_deref(), 40)
            .into_iter()
            .map(|m| {
                json!({
                    "name": m.name,
                    "title": m.title,
                    "owner": m.owner,
                    "summary": m.summary,
                    "downloads": m.downloads_count,
                    "category": m.category,
                    "latest_version": m.latest_release.as_ref().map(|r| r.version.clone()),
                    "factorio_version": m.latest_release.as_ref().map(|r| r.factorio()),
                })
            })
            .collect())
    })
    .await
    .map_err(blocking_err)?
    .map_err(|e| ApiError::bad(format!("portail injoignable : {e:#}")))?;
    Ok(Json(json!({ "results": list })))
}

#[derive(Deserialize)]
struct ChangelogQuery {
    /// Version actuelle (exclue) ; absente : tout jusqu'à `to`.
    from: Option<String>,
    to: Option<String>,
}

/// Changelog d'un mod entre deux versions, tiré du changelog.txt publié sur le portail.
async fn portal_changelog(
    State(app): State<App>,
    _u: User,
    Path(name): Path<String>,
    Query(q): Query<ChangelogQuery>,
) -> ApiResult {
    let a = app.clone();
    let full = tokio::task::spawn_blocking(move || portal(&a)?.full(&name))
        .await
        .map_err(blocking_err)?
        .map_err(|e| ApiError::bad(format!("portail injoignable : {e:#}")))?;
    let from: Option<Version> = q.from.as_deref().and_then(|v| v.parse().ok());
    let to: Option<Version> = q.to.as_deref().and_then(|v| v.parse().ok());
    let entries: Vec<Value> = parse_changelog(full.changelog.as_deref().unwrap_or(""))
        .into_iter()
        .filter(|(v, _)| {
            let Ok(v) = v.parse::<Version>() else { return false };
            from.as_ref().is_none_or(|f| v > *f) && to.as_ref().is_none_or(|t| v <= *t)
        })
        .map(|(version, lines)| {
            let lines: Vec<Value> = lines.into_iter().map(|(kind, text)| json!({ "kind": kind, "text": text })).collect();
            json!({ "version": version, "lines": lines })
        })
        .collect();
    Ok(Json(json!({ "entries": entries })))
}

/// Découpe un changelog.txt au format Factorio : blocs « Version: x », catégories (« Bugfixes: »,
/// « Features: »…), entrées « - texte » éventuellement sur plusieurs lignes.
fn parse_changelog(text: &str) -> Vec<(String, Vec<(&'static str, String)>)> {
    let mut out: Vec<(String, Vec<(&'static str, String)>)> = Vec::new();
    let mut kind: &'static str = "change";
    for raw in text.lines() {
        let line = raw.trim_end();
        let t = line.trim();
        if t.is_empty() || t.starts_with("---") || t.starts_with("Date:") {
            continue;
        }
        if let Some(v) = t.strip_prefix("Version:") {
            out.push((v.trim().to_string(), Vec::new()));
            kind = "change";
            continue;
        }
        let Some((_, lines)) = out.last_mut() else { continue };
        if let Some(text) = t.strip_prefix("- ").or_else(|| t.strip_prefix('-')) {
            lines.push((kind, text.trim().to_string()));
        } else if t.ends_with(':') && !line.starts_with("    ") {
            let c = t.trim_end_matches(':').to_lowercase();
            kind = if c.contains("bug") || c.contains("fix") {
                "fix"
            } else if c.contains("major") || c.contains("important") || c.contains("breaking") {
                "important"
            } else if c.contains("feature") {
                "feature"
            } else {
                "change"
            };
        } else if let Some((_, last)) = lines.last_mut() {
            last.push(' ');
            last.push_str(t);
        }
    }
    out.retain(|(_, l)| !l.is_empty());
    out
}

#[cfg(test)]
#[test]
fn parses_changelog() {
    let txt = "---------------------------------------------------------------------------------------------------
Version: 1.13.5
Date: 2026-12-01
  Bugfixes:
    - Fixed a crash
      when loading.
  Features:
    - New thing
---------------------------------------------------------------------------------------------------
Version: 1.13.4
  Major Features:
    - Big
";
    let c = parse_changelog(txt);
    assert_eq!(c.len(), 2);
    assert_eq!(c[0].0, "1.13.5");
    assert_eq!(c[0].1, vec![("fix", "Fixed a crash when loading.".to_string()), ("feature", "New thing".to_string())]);
    assert_eq!(c[1].1, vec![("important", "Big".to_string())]);
}

async fn portal_mod(State(app): State<App>, _u: User, Path(name): Path<String>) -> ApiResult {
    let a = app.clone();
    let full = tokio::task::spawn_blocking(move || portal(&a)?.full(&name))
        .await
        .map_err(blocking_err)?
        .map_err(|e| ApiError::not_found(&format!("mod sur le portail ({e:#})")))?;
    let releases: Vec<Value> = full
        .sorted_releases()
        .iter()
        .map(|r| {
            json!({
                "version": r.version,
                "factorio_version": r.factorio(),
                "released_at": r.released_at,
                "dependencies": r.info_json.dependencies,
                "sha1": r.sha1,
            })
        })
        .collect();
    Ok(Json(json!({
        "name": full.name,
        "title": full.title,
        "owner": full.owner,
        "summary": full.summary,
        "category": full.category,
        "downloads": full.downloads_count,
        "releases": releases,
    })))
}

// ---------------------------------------------------------------- mises à jour

async fn updates(State(app): State<App>, u: User) -> ApiResult {
    u.require(Role::Admin)?;
    let a = app.clone();
    let list = tokio::task::spawn_blocking(move || -> anyhow::Result<Vec<Value>> {
        let saves = a.db().saves.clone();
        let mut names: Vec<String> = saves
            .iter()
            .flat_map(|s| s.mods.iter())
            .filter(|m| m.enabled && m.status != ModStatus::Builtin)
            .map(|m| m.name.clone())
            .collect();
        names.sort();
        names.dedup();
        if names.is_empty() {
            return Ok(vec![]);
        }
        let releases = portal(&a)?.releases_for(&names)?;
        let mut out = Vec::new();
        for s in &saves {
            let branch = s.branch();
            for m in s.mods.iter().filter(|m| m.enabled && m.status != ModStatus::Builtin) {
                let Some(rels) = releases.get(&m.name) else { continue };
                let current: Version = m.wanted().parse().unwrap_or_default();
                let best = rels.iter().filter(|r| factorio_compatible(&r.factorio(), &branch)).max_by_key(|r| r.ver());
                if let Some(r) = best
                    && r.ver() > current
                {
                    out.push(json!({
                        "save_id": s.id,
                        "save_name": s.name,
                        "name": m.name,
                        "from": m.wanted(),
                        "to": r.version,
                        "released_at": r.released_at,
                        "factorio_version": r.factorio(),
                        "dependencies": r.info_json.dependencies,
                    }));
                }
            }
        }
        Ok(out)
    })
    .await
    .map_err(blocking_err)?
    .map_err(|e| ApiError::bad(format!("portail injoignable : {e:#}")))?;
    Ok(Json(json!({ "checked_at": now(), "updates": list })))
}

// ---------------------------------------------------------------- modpack d'une save

#[derive(Clone, Deserialize)]
struct WantedMod {
    name: String,
    version: String,
    #[serde(default = "yes")]
    enabled: bool,
}

fn yes() -> bool {
    true
}

fn new_mod(w: &WantedMod, added: bool) -> SaveMod {
    SaveMod {
        name: w.name.clone(),
        version: w.version.clone(),
        crc: 0,
        status: if is_builtin(&w.name, &[]) { ModStatus::Builtin } else { ModStatus::Missing },
        replacement: None,
        suggestion: None,
        message: String::new(),
        enabled: w.enabled,
        added,
    }
}

fn save_json(app: &App, s: &SaveRec) -> Value {
    let mut v = serde_json::to_value(s).unwrap_or_default();
    v["ready"] = json!(s.ready());
    v["branch"] = json!(s.branch());
    v["autosaves"] = json!(saves::autosaves(app, &s.id));
    v
}

/// Remplace la liste des mods voulus d'une save : versions, activation, ajouts et retraits.
async fn save_mods_put(State(app): State<App>, u: User, Path(id): Path<String>, Json(list): Json<Vec<WantedMod>>) -> ApiResult {
    u.require(Role::Admin)?;
    for w in &list {
        if !is_builtin(&w.name, &[]) && w.version.parse::<Version>().is_err() {
            return Err(ApiError::bad(format!("version invalide pour {}", w.name)));
        }
    }
    // Partie en cours : la nouvelle liste ne sert qu'au prochain démarrage (le serveur et la
    // distribution aux joueurs gardent les mods figés au lancement, cf. `running_mods`).
    let st = app.game.state();
    let pending_restart = st.save_id.as_deref() == Some(&id) && st.status != Status::Stopped;
    let rec = app.update(|db| {
        let s = db.saves.iter_mut().find(|s| s.id == id)?;
        let mut changes = Vec::new();
        s.mods.retain_mut(|m| match list.iter().find(|w| w.name == m.name) {
            Some(w) => {
                if m.status != ModStatus::Builtin && w.version != m.wanted() {
                    changes.push(format!("{} {} → {}", m.name, m.wanted(), w.version));
                    m.replacement = (w.version != m.version).then(|| w.version.clone());
                    m.status = ModStatus::Missing;
                    m.suggestion = None;
                }
                if m.enabled != w.enabled {
                    changes.push(format!("{} {}", m.name, if w.enabled { "activé" } else { "désactivé" }));
                }
                m.enabled = w.enabled;
                true
            }
            // Mod intégré absent de la liste (l'interface n'envoie pas forcément `core` ou
            // `recycler`) : son état ne change pas.
            None if m.status == ModStatus::Builtin => true,
            None if m.added => {
                changes.push(format!("{} retiré", m.name));
                false
            }
            None => {
                if m.enabled {
                    changes.push(format!("{} désactivé", m.name));
                }
                m.enabled = false;
                true
            }
        });
        let new: Vec<&WantedMod> = list.iter().filter(|w| !s.mods.iter().any(|m| m.name == w.name)).collect();
        for w in new {
            changes.push(format!("{} {} ajouté", w.name, w.version));
            s.mods.push(new_mod(w, true));
        }
        if s.fix_builtin_deps() {
            changes.push("recycler réactivé (requis par les DLC)".into());
        }
        saves::refresh_status(&app, s);
        Some((s.clone(), changes))
    })?;
    let (rec, changes) = rec.ok_or_else(|| ApiError::not_found("save"))?;
    app.audit(user(&u), "pack.change", &rec.name, json!({ "changes": changes.join(", "), "next_restart": pending_restart }));
    if pending_restart && !changes.is_empty() {
        app.game.push("manager", format!("Mods de la save modifiés : effectifs au prochain redémarrage ({})", changes.join(", ")));
    }
    if !rec.ready() && !app.db().settings.factorio_token.is_empty() {
        start_resolve(&app, id);
    }
    let mut v = save_json(&app, &rec);
    v["pending_restart"] = json!(pending_restart);
    Ok(Json(v))
}

// ---------------------------------------------------------------- nouvelle partie

#[derive(Deserialize)]
struct NewGame {
    name: String,
    /// Version exacte du jeu.
    version: String,
    #[serde(default)]
    mods: Vec<WantedMod>,
    #[serde(flatten)]
    map: saves::MapOptions,
    /// Réglages des mods (`startup`, `runtime-global`) : nom → valeur.
    #[serde(default)]
    mod_settings: std::collections::BTreeMap<String, std::collections::BTreeMap<String, Value>>,
}

async fn new_game(State(app): State<App>, u: User, Json(b): Json<NewGame>) -> ApiResult {
    u.require(Role::Admin)?;
    b.version.parse::<Version>().map_err(|_| ApiError::bad("version du jeu invalide"))?;
    let name: String = b.name.trim().chars().filter(|c| !c.is_control()).take(80).collect();
    if name.is_empty() {
        return Err(ApiError::bad("nom de partie requis"));
    }
    let mut mods: Vec<SaveMod> = vec![new_mod(&WantedMod { name: "base".into(), version: b.version.clone(), enabled: true }, false)];
    for w in b.mods.iter().filter(|w| w.name != "base") {
        if !is_builtin(&w.name, &[]) && w.version.parse::<Version>().is_err() {
            return Err(ApiError::bad(format!("version invalide pour {}", w.name)));
        }
        let mut m = new_mod(w, false);
        if m.status == ModStatus::Builtin {
            m.version = b.version.clone();
        }
        mods.push(m);
    }
    let mut rec = SaveRec {
        id: saves::new_id(),
        name: name.clone(),
        game_version: b.version.clone(),
        size: 0,
        uploaded_at: now(),
        last_played: None,
        headless_version: Some(b.version.clone()),
        mods,
        creating: true,
        schedule: app.db().settings.schedule_defaults.for_new_save(),
        files: Default::default(),
        pending_runtime: Default::default(),
    };
    saves::refresh_status(&app, &mut rec);
    let base = crate::modinfo::game_base_input(&b.version, &b.mods.iter().map(|w| (w.name.clone(), w.version.clone(), w.enabled)).collect::<Vec<_>>());
    let mod_settings = crate::modinfo::new_game_settings(&app, &b.version, &base, &b.mod_settings)?;
    std::fs::create_dir_all(app.save_dir(&rec.id).join("run")).map_err(anyhow::Error::from)?;
    if let Some(ms) = &mod_settings {
        // Réglages imposés par l'admin : lus par --create, puis à chaque lancement.
        crate::state::write_atomic(&saves::mod_settings_path(&app, &rec.id), &ms.to_bytes())?;
    }
    app.update(|db| db.saves.push(rec.clone()))?;
    app.audit(user(&u), "save.create", &name, json!({ "version": b.version, "mods": b.mods.len() }));
    let job = app.jobs.start("create", format!("Nouvelle partie « {name} »"));
    let a = app.clone();
    let id = rec.id.clone();
    let out_id = id.clone();
    let opts = b.map;
    tokio::task::spawn_blocking(move || {
        let r = (|| -> anyhow::Result<()> {
            let v = rec.game_version.clone();
            if headless::executable(&a, &v).is_none() {
                headless::install(&a, &v, |p, m| a.jobs.progress(job, p.map(|p| p * 0.5), m))?;
            }
            a.jobs.progress(job, Some(0.5), "Téléchargement des mods");
            saves::resolve(&a, &id, |p, m| a.jobs.progress(job, p.map(|p| 0.5 + p * 0.3), m))?;
            a.jobs.progress(job, Some(0.85), "Création de la carte");
            let exe = headless::executable(&a, &v).ok_or_else(|| anyhow!("Factorio {v} introuvable"))?;
            let current = a.db().saves.iter().find(|s| s.id == id).cloned().ok_or_else(|| anyhow!("save supprimée"))?;
            let mut done = saves::create_map(&a, &current, &exe, &opts)?;
            done.creating = false;
            a.update(|db| {
                if let Some(s) = db.saves.iter_mut().find(|s| s.id == id) {
                    *s = done;
                }
            })?;
            Ok(())
        })();
        if r.is_err() {
            let _ = saves::delete(&a, &id);
        }
        a.jobs.finish(job, &r);
    });
    Ok(Json(json!({ "save_id": out_id, "job": job })))
}
