//! API HTTP (`/api/...`) et service de l'interface web.

use anyhow::anyhow;
use axum::extract::{DefaultBodyLimit, FromRequestParts, Multipart, Path, Query, State};
use axum::http::request::Parts;
use axum::http::{HeaderMap, HeaderValue, StatusCode, header};
use axum::response::sse::{Event, KeepAlive, Sse};
use axum::response::{IntoResponse, Response};
use axum::routing::{delete, get, post};
use axum::{Json, Router};
use serde::Deserialize;
use serde_json::{Value, json};
use std::convert::Infallible;
use tokio_stream::StreamExt;
use tokio_stream::wrappers::BroadcastStream;
use tower_http::services::{ServeDir, ServeFile};

use crate::auth;
use crate::backups;
use crate::game::{self, Launch, Status};
use crate::headless;
use crate::saves;
use crate::state::{Account, App, GameSettings, ModStatus, Role, Schedule, now};

// ---------------------------------------------------------------- erreurs

pub struct ApiError(pub StatusCode, pub String);

impl ApiError {
    pub(crate) fn bad(msg: impl Into<String>) -> ApiError {
        ApiError(StatusCode::BAD_REQUEST, msg.into())
    }
    pub(crate) fn forbidden() -> ApiError {
        ApiError(StatusCode::FORBIDDEN, "action réservée à un rôle supérieur".into())
    }
    pub(crate) fn not_found(what: &str) -> ApiError {
        ApiError(StatusCode::NOT_FOUND, format!("{what} introuvable"))
    }
    pub(crate) fn conflict(msg: impl Into<String>) -> ApiError {
        ApiError(StatusCode::CONFLICT, msg.into())
    }
}

impl From<anyhow::Error> for ApiError {
    fn from(e: anyhow::Error) -> Self {
        ApiError(StatusCode::INTERNAL_SERVER_ERROR, format!("{e:#}"))
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        if self.0.is_server_error() {
            tracing::error!("erreur {} : {}", self.0.as_u16(), self.1);
        } else {
            tracing::warn!("refusé {} : {}", self.0.as_u16(), self.1);
        }
        (self.0, Json(json!({ "error": self.1 }))).into_response()
    }
}

pub(crate) type ApiResult<T = Json<Value>> = Result<T, ApiError>;

// ---------------------------------------------------------------- authentification

/// Compte connecté (refuse la requête sinon).
pub struct User(pub Account);

impl FromRequestParts<App> for User {
    type Rejection = ApiError;
    async fn from_request_parts(parts: &mut Parts, app: &App) -> Result<Self, Self::Rejection> {
        auth::current(app, &parts.headers)
            .map(User)
            .ok_or_else(|| ApiError(StatusCode::UNAUTHORIZED, "connexion requise".into()))
    }
}

impl User {
    pub(crate) fn require(&self, role: Role) -> Result<(), ApiError> {
        if self.0.role >= role { Ok(()) } else { Err(ApiError::forbidden()) }
    }
}

fn account_json(a: &Account) -> Value {
    json!({ "username": a.username, "role": auth::role_label(a.role), "created_at": a.created_at })
}

async fn session(State(app): State<App>, headers: HeaderMap) -> Json<Value> {
    let setup_needed = app.setup_token.lock().unwrap().is_some();
    Json(json!({
        "setup_needed": setup_needed,
        "user": auth::current(&app, &headers).as_ref().map(account_json),
        "version": env!("CARGO_PKG_VERSION"),
    }))
}

#[derive(Deserialize)]
struct SetupBody {
    token: String,
    username: String,
    password: String,
}

async fn setup(State(app): State<App>, Json(b): Json<SetupBody>) -> ApiResult<Response> {
    {
        let tok = app.setup_token.lock().unwrap();
        match tok.as_deref() {
            None => return Err(ApiError::conflict("le compte propriétaire existe déjà")),
            Some(t) if t != b.token.trim() => return Err(ApiError(StatusCode::UNAUTHORIZED, "jeton de setup incorrect".into())),
            _ => {}
        }
    }
    if !auth::valid_username(&b.username) {
        return Err(ApiError::bad("nom d'utilisateur invalide (lettres, chiffres, _ - .)"));
    }
    auth::check_password_strength(&b.password).map_err(|e| ApiError::bad(e.to_string()))?;
    let account = Account { username: b.username.clone(), password_hash: auth::hash_password(&b.password)?, role: Role::Owner, created_at: now() };
    app.update(|db| db.accounts.push(account.clone()))?;
    *app.setup_token.lock().unwrap() = None;
    let _ = std::fs::remove_file(app.cfg.data.join("setup-token.txt"));
    let cookie = auth::open_session(&app, &b.username);
    Ok(([(header::SET_COOKIE, cookie)], Json(json!({ "user": account_json(&account) }))).into_response())
}

#[derive(Deserialize)]
struct LoginBody {
    username: String,
    password: String,
}

async fn login(State(app): State<App>, Json(b): Json<LoginBody>) -> ApiResult<Response> {
    let account = app.db().accounts.iter().find(|a| a.username == b.username).cloned();
    let ok = account.as_ref().is_some_and(|a| auth::verify_password(&b.password, &a.password_hash));
    if !ok {
        tokio::time::sleep(std::time::Duration::from_millis(500)).await;
        return Err(ApiError(StatusCode::UNAUTHORIZED, "identifiant ou mot de passe incorrect".into()));
    }
    let account = account.unwrap();
    let cookie = auth::open_session(&app, &account.username);
    app.audit(Some(&account.username), "auth.login", &account.username, json!({}));
    Ok(([(header::SET_COOKIE, cookie)], Json(json!({ "user": account_json(&account) }))).into_response())
}

async fn logout(State(app): State<App>, headers: HeaderMap) -> Response {
    auth::close_session(&app, &headers);
    ([(header::SET_COOKIE, auth::clear_cookie())], Json(json!({}))).into_response()
}

// ---------------------------------------------------------------- état, journal, console

fn status_json(app: &App) -> Value {
    let st = app.game.state();
    let save = st.save_id.as_ref().and_then(|id| app.db().saves.iter().find(|s| &s.id == id).cloned());
    let disk = disk_free(&app.cfg.data);
    let process = game::pid(app).and_then(game::proc_stats).map(|(cpu, rss)| json!({ "cpu_seconds": cpu, "rss": rss }));
    let (mem_total, cores) = game::host_stats();
    // Début de session de chaque joueur connecté (suivi côté manager, pas côté navigateur).
    let joined: serde_json::Map<String, Value> = {
        let db = app.db();
        st.players.iter().filter_map(|p| db.players.get(p).and_then(|r| r.joined_at).map(|j| (p.clone(), json!(j)))).collect()
    };
    json!({
        "joined_at": joined,
        "process": process,
        "host": { "mem_total": mem_total, "cores": cores, "arch": std::env::consts::ARCH },
        "game": st,
        "save": save.map(|s| json!({ "id": s.id, "name": s.name, "game_version": s.game_version })),
        "uptime": st.started_at.map(|t| now().saturating_sub(t)),
        "disk": disk,
        "jobs_running": app.jobs.list().iter().filter(|j| j.status == crate::jobs::JobStatus::Running).count(),
    })
}

fn disk_free(path: &std::path::Path) -> Value {
    use std::os::unix::ffi::OsStrExt;
    let Ok(c) = std::ffi::CString::new(path.as_os_str().as_bytes()) else { return Value::Null };
    let mut s: libc::statvfs = unsafe { std::mem::zeroed() };
    if unsafe { libc::statvfs(c.as_ptr(), &mut s) } != 0 {
        return Value::Null;
    }
    let bs = s.f_frsize as u64;
    json!({ "total": s.f_blocks as u64 * bs, "free": s.f_bavail as u64 * bs })
}

async fn status(State(app): State<App>, _u: User) -> Json<Value> {
    Json(status_json(&app))
}

#[derive(Deserialize)]
struct MetricsQuery {
    range: Option<String>,
}

/// Historique des ressources (`day` ou `week`), échantillonné par le manager.
async fn metrics(_u: User, Query(q): Query<MetricsQuery>) -> Json<Value> {
    Json(json!({ "samples": crate::metrics::history(q.range.as_deref().unwrap_or("day")) }))
}

async fn logs(State(app): State<App>, _u: User) -> Json<Value> {
    Json(json!({ "lines": app.game.history() }))
}

async fn logs_stream(State(app): State<App>, _u: User) -> Sse<impl tokio_stream::Stream<Item = Result<Event, Infallible>>> {
    let stream = BroadcastStream::new(app.game.tx.subscribe())
        .filter_map(|r| r.ok())
        .map(|line| Ok(Event::default().event("log").json_data(line).unwrap_or_default()));
    Sse::new(stream).keep_alive(KeepAlive::default())
}

#[derive(Deserialize)]
struct ConsoleBody {
    command: String,
}

async fn console(State(app): State<App>, u: User, Json(b): Json<ConsoleBody>) -> ApiResult {
    u.require(Role::Moderator)?;
    let cmd = b.command.trim();
    if cmd.is_empty() {
        return Err(ApiError::bad("commande vide"));
    }
    let lua = cmd.starts_with("/c ") || cmd.starts_with("/command ") || cmd.starts_with("/sc ") || cmd.starts_with("/silent-command ");
    if lua {
        u.require(Role::Admin)?;
    }
    let out = game::rcon(&app, cmd).await.map_err(|e| ApiError::conflict(format!("{e:#}")))?;
    if cmd.starts_with('/') {
        app.audit(Some(&u.0.username), "server.command", cmd.chars().take(200).collect::<String>(), json!({}));
    }
    Ok(Json(json!({ "output": out })))
}

// ---------------------------------------------------------------- partie

#[derive(Deserialize)]
struct StartBody {
    save_id: String,
}

/// Lance la préparation (installation du headless si besoin, mods, --sync-mods) puis le jeu.
pub(crate) fn launch(app: &App, save_id: String) -> Result<(), ApiError> {
    let save = app.db().saves.iter().find(|s| s.id == save_id).cloned().ok_or_else(|| ApiError::not_found("save"))?;
    if !save.ready() {
        return Err(ApiError::conflict("des mods manquent encore pour cette save"));
    }
    app.game.reserve(&save_id).map_err(|e| ApiError::conflict(e.to_string()))?;
    let job = app.jobs.start("start", format!("Démarrage de « {} »", save.name));
    app.game.push("manager", format!("Démarrage de « {} » demandé", save.name));
    game::spawn_heartbeat(app, std::time::Instant::now());
    let app = app.clone();
    tokio::spawn(async move {
        let a = app.clone();
        let s = save.clone();
        let prepared = tokio::task::spawn_blocking(move || -> anyhow::Result<Launch> {
            let version = match headless::pick_installed(&a, &s.game_version, s.headless_version.as_deref()) {
                Some(v) => v,
                None => {
                    let v = headless::latest_in_branch(&a, &s.game_version)?;
                    a.game.push("manager", format!("Installation de Factorio {v} pour cette save"));
                    headless::install(&a, &v, |p, m| a.jobs.progress(job, p.map(|p| p * 0.8), m))?;
                    v
                }
            };
            let exe = headless::executable(&a, &version).ok_or_else(|| anyhow!("Factorio {version} introuvable"))?;
            a.jobs.progress(job, Some(0.85), "Préparation des mods");
            let run_dir = saves::prepare_run(&a, &s, &exe, &|m: String| {
                a.jobs.progress(job, None, m.clone());
                a.game.push("manager", m);
            })?;
            Ok(Launch {
                exe,
                run_dir,
                save: saves::save_file(&a, &s.id),
                save_id: s.id.clone(),
                version,
                game_port: a.db().settings.game.port,
            })
        })
        .await
        .map_err(|e| anyhow!("{e}"))
        .and_then(|r| r);
        let result = match prepared {
            Ok(l) => game::start(&app, l).await,
            Err(e) => Err(e),
        };
        if let Err(e) = &result {
            app.game.release(format!("Démarrage impossible : {e:#}"));
        }
        app.jobs.finish(job, &result);
    });
    Ok(())
}

async fn game_start(State(app): State<App>, u: User, Json(b): Json<StartBody>) -> ApiResult {
    u.require(Role::Moderator)?;
    let name = app.db().saves.iter().find(|s| s.id == b.save_id).map(|s| s.name.clone()).unwrap_or_default();
    launch(&app, b.save_id.clone())?;
    app.audit(Some(&u.0.username), "server.start", name, json!({ "save_id": b.save_id }));
    Ok(Json(status_json(&app)))
}

async fn game_stop(State(app): State<App>, u: User) -> ApiResult {
    u.require(Role::Moderator)?;
    game::stop(&app).map_err(|e| ApiError::conflict(e.to_string()))?;
    app.audit(Some(&u.0.username), "server.stop", "", json!({}));
    Ok(Json(status_json(&app)))
}

async fn game_restart(State(app): State<App>, u: User) -> ApiResult {
    u.require(Role::Moderator)?;
    let save_id = app.game.state().save_id.ok_or_else(|| ApiError::conflict("aucune partie en cours"))?;
    let _ = save_id;
    app.audit(Some(&u.0.username), "server.restart", "", json!({}));
    restart_game(&app)?;
    Ok(Json(status_json(&app)))
}

// ---------------------------------------------------------------- saves

async fn saves_list(State(app): State<App>, _u: User) -> Json<Value> {
    let active = app.game.state().save_id;
    let status = app.game.state().status;
    let list: Vec<Value> = app
        .db()
        .saves
        .iter()
        .map(|s| {
            let mut v = serde_json::to_value(s).unwrap_or_default();
            v["ready"] = json!(s.ready());
            v["branch"] = json!(s.branch());
            v["active"] = json!(active.as_deref() == Some(&s.id) && status != Status::Stopped);
            v
        })
        .collect();
    Json(json!({ "saves": list }))
}

/// Écrit un champ de fichier multipart dans un fichier temporaire ; renvoie (chemin, nom).
pub(crate) async fn receive_file(app: &App, mut mp: Multipart) -> Result<(std::path::PathBuf, String), ApiError> {
    use tokio::io::AsyncWriteExt;
    while let Some(mut field) = mp.next_field().await.map_err(|e| ApiError::bad(e.to_string()))? {
        if field.name() != Some("file") {
            continue;
        }
        let name = field.file_name().unwrap_or("upload.zip").to_string();
        let dir = app.cfg.cache_dir().join("uploads");
        tokio::fs::create_dir_all(&dir).await.map_err(anyhow::Error::from)?;
        let path = dir.join(format!("{}.zip", saves::new_id()));
        let mut f = tokio::fs::File::create(&path).await.map_err(anyhow::Error::from)?;
        while let Some(chunk) = field.chunk().await.map_err(|e| ApiError::bad(e.to_string()))? {
            f.write_all(&chunk).await.map_err(anyhow::Error::from)?;
        }
        f.flush().await.map_err(anyhow::Error::from)?;
        return Ok((path, name));
    }
    Err(ApiError::bad("aucun fichier reçu (champ « file »)"))
}

async fn saves_upload(State(app): State<App>, u: User, mp: Multipart) -> ApiResult {
    u.require(Role::Admin)?;
    let (path, name) = receive_file(&app, mp).await?;
    let a = app.clone();
    let p = path.clone();
    let rec = tokio::task::spawn_blocking(move || saves::import(&a, &p, &name)).await.map_err(|e| anyhow!("{e}"))?;
    let _ = std::fs::remove_file(&path);
    let rec = rec.map_err(|e| ApiError::bad(format!("{e:#}")))?;
    app.audit(Some(&u.0.username), "save.upload", &rec.name, json!({ "version": rec.game_version }));
    // Les mods manquants sont téléchargés tout de suite si le compte est configuré.
    let has_creds = !app.db().settings.factorio_token.is_empty();
    if has_creds && !rec.ready() {
        start_resolve(&app, rec.id.clone());
    }
    Ok(Json(json!({ "save": rec })))
}

pub(crate) fn start_resolve(app: &App, id: String) -> u64 {
    let name = app.db().saves.iter().find(|s| s.id == id).map(|s| s.name.clone()).unwrap_or_default();
    let (job, fresh) = app.jobs.start_once("resolve", format!("Téléchargement des mods de « {name} »"), &id);
    if !fresh {
        return job;
    }
    let a = app.clone();
    tokio::task::spawn_blocking(move || {
        let r = saves::resolve(&a, &id, |p, m| a.jobs.progress(job, p, m));
        a.jobs.finish(job, &r);
    });
    job
}

async fn save_get(State(app): State<App>, _u: User, Path(id): Path<String>) -> ApiResult {
    let s = app.db().saves.iter().find(|s| s.id == id).cloned().ok_or_else(|| ApiError::not_found("save"))?;
    let mut v = serde_json::to_value(&s).map_err(anyhow::Error::from)?;
    v["ready"] = json!(s.ready());
    v["branch"] = json!(s.branch());
    v["autosaves"] = json!(saves::autosaves(&app, &id));
    v["mod_settings"] = json!(saves::mod_settings_info(&app, &id));
    v["headless_resolved"] = json!(headless::pick_installed(&app, &s.game_version, s.headless_version.as_deref()));
    Ok(Json(v))
}

#[derive(Deserialize)]
struct SavePatch {
    name: Option<String>,
    /// Chaîne vide : revenir au choix automatique.
    headless_version: Option<String>,
}

async fn save_patch(State(app): State<App>, u: User, Path(id): Path<String>, Json(b): Json<SavePatch>) -> ApiResult {
    u.require(Role::Admin)?;
    let found = app.update(|db| {
        let Some(s) = db.saves.iter_mut().find(|s| s.id == id) else { return false };
        if let Some(n) = &b.name
            && !n.trim().is_empty()
        {
            s.name = n.trim().chars().take(80).collect();
        }
        if let Some(h) = &b.headless_version {
            s.headless_version = (!h.is_empty()).then(|| h.clone());
        }
        true
    })?;
    if !found {
        return Err(ApiError::not_found("save"));
    }
    save_get(State(app), u, Path(id)).await
}

async fn save_delete(State(app): State<App>, u: User, Path(id): Path<String>) -> ApiResult {
    u.require(Role::Admin)?;
    let st = app.game.state();
    if st.save_id.as_deref() == Some(&id) && st.status != Status::Stopped {
        return Err(ApiError::conflict("arrêtez la partie avant de supprimer sa save"));
    }
    let name = app.db().saves.iter().find(|s| s.id == id).map(|s| s.name.clone()).unwrap_or_default();
    saves::delete(&app, &id)?;
    app.audit(Some(&u.0.username), "save.delete", name, json!({}));
    Ok(Json(json!({})))
}

async fn save_resolve(State(app): State<App>, u: User, Path(id): Path<String>) -> ApiResult {
    u.require(Role::Admin)?;
    if !app.db().saves.iter().any(|s| s.id == id) {
        return Err(ApiError::not_found("save"));
    }
    let job = start_resolve(&app, id);
    Ok(Json(json!({ "job": job })))
}

#[derive(Deserialize)]
struct ModChoice {
    /// Version de remplacement (version voisine acceptée) ; null pour revenir à la version de la save.
    replacement: Option<String>,
}

async fn save_mod_choice(
    State(app): State<App>,
    u: User,
    Path((id, name)): Path<(String, String)>,
    Json(b): Json<ModChoice>,
) -> ApiResult {
    u.require(Role::Admin)?;
    if let Some(r) = &b.replacement {
        r.parse::<fmm_core::version::Version>().map_err(|_| ApiError::bad("version invalide"))?;
    }
    app.update(|db| {
        if let Some(s) = db.saves.iter_mut().find(|s| s.id == id)
            && let Some(m) = s.mods.iter_mut().find(|m| m.name == name)
        {
            m.replacement = b.replacement.clone();
            if m.status != ModStatus::Builtin {
                m.status = ModStatus::Missing;
            }
        }
    })?;
    let has_creds = !app.db().settings.factorio_token.is_empty();
    app.update(|db| {
        if let Some(s) = db.saves.iter_mut().find(|s| s.id == id) {
            saves::refresh_status(&app, s);
        }
    })?;
    if has_creds {
        start_resolve(&app, id.clone());
    }
    save_get(State(app), u, Path(id)).await
}

async fn save_download(State(app): State<App>, _u: User, Path(id): Path<String>) -> ApiResult<Response> {
    let s = app.db().saves.iter().find(|s| s.id == id).cloned().ok_or_else(|| ApiError::not_found("save"))?;
    file_response(&saves::save_file(&app, &id), &format!("{}.zip", s.name)).await
}

async fn autosave_download(State(app): State<App>, _u: User, Path((id, file)): Path<(String, String)>) -> ApiResult<Response> {
    let p = saves::autosave_path(&app, &id, &file).ok_or_else(|| ApiError::not_found("autosave"))?;
    file_response(&p, &file).await
}

async fn autosave_restore(State(app): State<App>, u: User, Path((id, file)): Path<(String, String)>) -> ApiResult {
    u.require(Role::Admin)?;
    let st = app.game.state();
    if st.save_id.as_deref() == Some(&id) && st.status != Status::Stopped {
        return Err(ApiError::conflict("arrêtez la partie avant de restaurer une autosave"));
    }
    saves::restore_autosave(&app, &id, &file)?;
    saves::refresh_size(&app, &id)?;
    app.audit(Some(&u.0.username), "save.restore", &id, json!({ "file": file }));
    Ok(Json(json!({})))
}

#[derive(Deserialize)]
struct CopyNowBody {
    /// Nom choisi (sans `.zip`) ; vide : nom automatique.
    #[serde(default)]
    name: String,
    /// `manual` (défaut), `scheduled` (lancement à la main de la planification) ou `safety`.
    #[serde(default)]
    kind: String,
    #[serde(default)]
    note: String,
    #[serde(default)]
    keep: bool,
}

async fn copy_now(State(app): State<App>, u: User, Path(id): Path<String>, Json(b): Json<CopyNowBody>) -> ApiResult {
    u.require(Role::Admin)?;
    if !app.db().saves.iter().any(|s| s.id == id) {
        return Err(ApiError::not_found("save"));
    }
    let scheduled = b.kind == "scheduled";
    let safety = b.kind == "safety";
    let wanted = b.name.trim().trim_end_matches(".zip");
    let file = if scheduled || safety || wanted.is_empty() {
        saves::new_copy_name(&app, &id, if scheduled { "scheduled" } else if safety { "safety" } else { "manual" })
    } else {
        let f = format!("{wanted}.zip");
        if !saves::safe_copy_name(&f) || f.starts_with("_autosave") || f.starts_with("fmm-") {
            return Err(ApiError::bad("nom de copie invalide (lettres, chiffres, . _ -)"));
        }
        if saves::copy_exists(&app, &id, &f) {
            return Err(ApiError::conflict("une copie porte déjà ce nom"));
        }
        f
    };
    backups::snapshot(&app, &id, &file).await?;
    let note: String = b.note.trim().chars().take(200).collect();
    let custom = saves::file_kind(&file).is_none();
    saves::set_file_meta(&app, &id, &file, |m| {
        if custom {
            m.kind = Some("manual".into());
        }
        m.note = note;
        m.by = Some(u.0.username.clone());
        m.kept = b.keep;
    })?;
    if scheduled {
        let keep = app.db().saves.iter().find(|s| s.id == id).and_then(|s| s.schedule.as_ref()).map(|s| s.keep);
        if let Some(keep) = keep {
            saves::prune_scheduled(&app, &id, keep);
        }
    }
    app.audit(Some(&u.0.username), "save.copy", &id, json!({ "file": file }));
    Ok(Json(json!({ "file": file })))
}

#[derive(Deserialize)]
struct KeepBody {
    kept: bool,
}

async fn copy_keep(State(app): State<App>, u: User, Path((id, file)): Path<(String, String)>, Json(b): Json<KeepBody>) -> ApiResult {
    u.require(Role::Admin)?;
    saves::autosave_path(&app, &id, &file).ok_or_else(|| ApiError::not_found("copie"))?;
    saves::set_file_meta(&app, &id, &file, |m| m.kept = b.kept)?;
    Ok(Json(json!({})))
}

async fn copy_delete(State(app): State<App>, u: User, Path((id, file)): Path<(String, String)>) -> ApiResult {
    u.require(Role::Admin)?;
    saves::delete_copy(&app, &id, &file).map_err(|_| ApiError::not_found("copie"))?;
    app.audit(Some(&u.0.username), "save.copy_delete", &id, json!({ "file": file }));
    Ok(Json(json!({})))
}

async fn schedule_put(State(app): State<App>, u: User, Path(id): Path<String>, Json(mut b): Json<Schedule>) -> ApiResult {
    u.require(Role::Admin)?;
    if b.mode != "interval" && b.mode != "hours" {
        return Err(ApiError::bad("mode de planification inconnu"));
    }
    b.every_h = b.every_h.clamp(1, 168);
    b.keep = b.keep.clamp(1, 100);
    b.hours.retain(|h| *h < 24);
    b.hours.sort();
    b.hours.dedup();
    if b.mode == "hours" && b.hours.is_empty() && b.enabled {
        return Err(ApiError::bad("choisissez au moins une heure"));
    }
    let keep = b.keep;
    let found = app.update(|db| match db.saves.iter_mut().find(|s| s.id == id) {
        Some(s) => {
            s.schedule = Some(b);
            true
        }
        None => false,
    })?;
    if !found {
        return Err(ApiError::not_found("save"));
    }
    let removed = saves::prune_scheduled(&app, &id, keep);
    app.audit(Some(&u.0.username), "save.schedule", &id, json!({}));
    Ok(Json(json!({ "removed": removed })))
}

async fn discord_test(State(app): State<App>, u: User) -> ApiResult {
    u.require(Role::Admin)?;
    let a = app.clone();
    let r = tokio::task::spawn_blocking(move || crate::notify::test(&a)).await.map_err(|e| anyhow!("{e}"))?;
    let (ok, err) = match &r {
        Ok(()) => (true, String::new()),
        Err(e) => (false, format!("{e:#}")),
    };
    app.update(|db| db.settings.discord.last_test = Some((now(), ok, err.clone())))?;
    if !ok {
        return Err(ApiError::bad(err));
    }
    Ok(Json(json!({ "ok": true, "at": now() })))
}

// ------------------------------------------------- remplacement du fichier et migration

async fn replace_upload(State(app): State<App>, u: User, Path(id): Path<String>, mp: Multipart) -> ApiResult {
    u.require(Role::Admin)?;
    let st = app.game.state();
    if st.save_id.as_deref() == Some(&id) && st.status != Status::Stopped {
        return Err(ApiError::conflict("arrêtez la partie avant de remplacer son fichier"));
    }
    let (path, _) = receive_file(&app, mp).await?;
    let (a, i, p) = (app.clone(), id.clone(), path.clone());
    let r = tokio::task::spawn_blocking(move || saves::replace_preview(&a, &i, &p)).await.map_err(|e| anyhow!("{e}"))?;
    let _ = std::fs::remove_file(&path);
    let diff = r.map_err(|e| ApiError::bad(format!("{e:#}")))?;
    Ok(Json(json!({ "diff": diff })))
}

async fn replace_apply(State(app): State<App>, u: User, Path(id): Path<String>) -> ApiResult {
    u.require(Role::Admin)?;
    let st = app.game.state();
    if st.save_id.as_deref() == Some(&id) && st.status != Status::Stopped {
        return Err(ApiError::conflict("arrêtez la partie avant de remplacer son fichier"));
    }
    let (a, i) = (app.clone(), id.clone());
    let rec = tokio::task::spawn_blocking(move || saves::replace_apply(&a, &i))
        .await
        .map_err(|e| anyhow!("{e}"))?
        .map_err(|e| ApiError::bad(format!("{e:#}")))?;
    app.audit(Some(&u.0.username), "save.replace", &rec.name, json!({ "version": rec.game_version }));
    if !rec.ready() && !app.db().settings.factorio_token.is_empty() {
        start_resolve(&app, id);
    }
    Ok(Json(json!({ "save": rec })))
}

async fn replace_cancel(State(app): State<App>, u: User, Path(id): Path<String>) -> ApiResult {
    u.require(Role::Admin)?;
    let _ = std::fs::remove_file(app.save_dir(&id).join("replace.pending.zip"));
    Ok(Json(json!({})))
}

#[derive(Deserialize)]
struct MigrateQuery {
    branch: String,
}

async fn migrate_plan(State(app): State<App>, u: User, Path(id): Path<String>, axum::extract::Query(q): axum::extract::Query<MigrateQuery>) -> ApiResult {
    u.require(Role::Admin)?;
    let a = app.clone();
    let plan = tokio::task::spawn_blocking(move || saves::migration_plan(&a, &id, &q.branch))
        .await
        .map_err(|e| anyhow!("{e}"))?
        .map_err(|e| ApiError::bad(format!("{e:#}")))?;
    Ok(Json(json!({ "plan": plan })))
}

#[derive(Deserialize)]
struct MigrateBody {
    /// Version exacte du jeu cible (ex. « 2.1.25 »).
    version: String,
}

async fn migrate_run(State(app): State<App>, u: User, Path(id): Path<String>, Json(b): Json<MigrateBody>) -> ApiResult {
    u.require(Role::Admin)?;
    b.version.parse::<fmm_core::version::Version>().map_err(|_| ApiError::bad("version invalide"))?;
    let st = app.game.state();
    if st.save_id.as_deref() == Some(&id) && st.status != Status::Stopped {
        return Err(ApiError::conflict("arrêtez la partie avant de la migrer"));
    }
    let name = crate::notify::save_name(&app, &id);
    let (job, fresh) = app.jobs.start_once("migrate", format!("Migration de « {name} » vers {}", b.version), &id);
    if !fresh {
        return Ok(Json(json!({ "job": job })));
    }
    app.audit(Some(&u.0.username), "save.migrate", &name, json!({ "to": b.version }));
    let a = app.clone();
    tokio::task::spawn_blocking(move || {
        a.jobs.progress(job, Some(0.1), "Copie de sécurité et choix des versions des mods");
        let r = saves::migrate(&a, &id, &b.version).map(|_| ());
        if r.is_ok() {
            crate::notify::send(&a, "migration_done", &[("save", &name), ("version", &b.version)]);
        }
        a.jobs.finish(job, &r);
        let has_creds = !a.db().settings.factorio_token.is_empty();
        if r.is_ok() && has_creds {
            start_resolve(&a, id);
        }
    });
    Ok(Json(json!({ "job": job })))
}

// ------------------------------------------------------------- branches du headless

#[derive(Deserialize)]
struct BranchBody {
    /// Some(None) : retirer le figeage.
    #[serde(default, deserialize_with = "double_option")]
    pinned: Option<Option<String>>,
    experimental: Option<bool>,
}

fn double_option<'de, D: serde::Deserializer<'de>>(d: D) -> Result<Option<Option<String>>, D::Error> {
    Option::<String>::deserialize(d).map(Some)
}

async fn branch_put(State(app): State<App>, u: User, Path(branch): Path<String>, Json(b): Json<BranchBody>) -> ApiResult {
    u.require(Role::Admin)?;
    if let Some(Some(v)) = &b.pinned {
        let ver: fmm_core::version::Version = v.parse().map_err(|_| ApiError::bad("version invalide"))?;
        if crate::state::branch_of(v) != branch {
            return Err(ApiError::bad("la version n'appartient pas à cette branche"));
        }
        // Une save plus récente que la version figée ne pourrait plus se lancer.
        let newer: Vec<String> = app
            .db()
            .saves
            .iter()
            .filter(|s| s.branch() == branch && s.game_version.parse::<fmm_core::version::Version>().is_ok_and(|g| g > ver))
            .map(|s| s.name.clone())
            .collect();
        if !newer.is_empty() {
            return Err(ApiError::conflict(format!("saves plus récentes que {v} : {}", newer.join(", "))));
        }
    }
    let details = json!({ "pinned": b.pinned, "experimental": b.experimental });
    app.update(|db| {
        let pref = db.settings.branches.entry(branch.clone()).or_default();
        if let Some(p) = b.pinned {
            pref.pinned = p;
        }
        if let Some(e) = b.experimental {
            pref.experimental = e;
        }
    })?;
    app.audit(Some(&u.0.username), "headless.branch", &branch, details);
    Ok(Json(json!({})))
}

/// Réglages modifiés qui ne s'appliquent qu'au lancement : redémarrage dès que le serveur est vide.
pub(crate) static RESTART_WHEN_EMPTY: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// Commandes `/config set` pour appliquer à chaud les réglages modifiés (texte envoyé, texte
/// affiché dans le journal), et vrai si d'autres réglages exigent un redémarrage.
pub(crate) fn live_changes(old: &GameSettings, new: &GameSettings) -> (Vec<(String, String)>, bool) {
    let mut cmds: Vec<(String, String)> = Vec::new();
    let mut set = |key: &str, value: String, secret: bool| {
        // Sans valeur, Factorio efface le réglage (mot de passe, description) ; `""` serait pris tel quel.
        let cmd = if value.is_empty() { format!("/config set {key}") } else { format!("/config set {key} {value}") };
        let shown = if secret && !value.is_empty() { format!("/config set {key} ***") } else { cmd.clone() };
        cmds.push((cmd, shown));
    };
    let text = |v: &str| v.replace(['\n', '\r'], " ").trim().to_string();
    if old.name != new.name {
        set("name", text(&new.name), false);
    }
    if old.description != new.description {
        set("description", text(&new.description), false);
    }
    if old.tags != new.tags {
        set("tags", text(&new.tags.join(" ")), false);
    }
    if old.max_players != new.max_players {
        set("max-players", new.max_players.to_string(), false);
    }
    if old.game_password != new.game_password {
        set("password", text(&new.game_password), true);
    }
    if old.require_user_verification != new.require_user_verification {
        set("require-user-verification", new.require_user_verification.to_string(), false);
    }
    if old.autosave_interval != new.autosave_interval {
        set("autosave-interval", new.autosave_interval.max(1).to_string(), false);
    }
    if old.autosave_only_on_server != new.autosave_only_on_server {
        set("autosave-only-on-server", new.autosave_only_on_server.to_string(), false);
    }
    if old.only_admins_can_pause_the_game != new.only_admins_can_pause_the_game {
        set("only-admins-can-pause", new.only_admins_can_pause_the_game.to_string(), false);
    }
    if old.afk_autokick_interval != new.afk_autokick_interval {
        set("afk-auto-kick", new.afk_autokick_interval.to_string(), false);
    }
    if old.max_upload_in_kilobytes_per_second != new.max_upload_in_kilobytes_per_second {
        set("max-upload-speed", new.max_upload_in_kilobytes_per_second.to_string(), false);
    }
    if old.allow_commands != new.allow_commands {
        set("allow-commands", saves::allow_commands(&new.allow_commands).to_string(), false);
    }
    let restart = old.port != new.port
        || old.auto_pause != new.auto_pause
        || old.autosave_slots != new.autosave_slots
        || old.non_blocking_saving != new.non_blocking_saving
        || old.visibility_public != new.visibility_public
        || old.visibility_lan != new.visibility_lan;
    (cmds, restart)
}

/// Branches dont la partie doit redémarrer sur la nouvelle version dès que le serveur est vide.
pub(crate) static SWITCH_WHEN_EMPTY: std::sync::Mutex<Vec<String>> = std::sync::Mutex::new(Vec::new());

/// Redémarre la partie en cours (pour charger une autre version du jeu).
pub(crate) fn restart_game(app: &App) -> Result<(), ApiError> {
    let save_id = app.game.state().save_id.ok_or_else(|| ApiError::conflict("aucune partie en cours"))?;
    game::stop(app).map_err(|e| ApiError::conflict(e.to_string()))?;
    let app2 = app.clone();
    tokio::spawn(async move {
        for _ in 0..400 {
            if app2.game.state().status == Status::Stopped {
                if let Err(e) = launch(&app2, save_id) {
                    app2.game.push("error", format!("Redémarrage impossible : {}", e.1));
                }
                return;
            }
            tokio::time::sleep(std::time::Duration::from_millis(500)).await;
        }
    });
    Ok(())
}

#[derive(Deserialize)]
struct SwitchBody {
    #[serde(default)]
    when_empty: bool,
}

async fn branch_switch(State(app): State<App>, u: User, Path(branch): Path<String>, Json(b): Json<SwitchBody>) -> ApiResult {
    u.require(Role::Admin)?;
    let st = app.game.state();
    let on_branch = st.status == Status::Running && st.version.as_deref().map(crate::state::branch_of).as_deref() == Some(branch.as_str());
    if !on_branch {
        return Ok(Json(json!({ "result": "done" })));
    }
    app.audit(Some(&u.0.username), "headless.switch", &branch, json!({ "when_empty": b.when_empty }));
    if b.when_empty && !st.players.is_empty() {
        let mut l = SWITCH_WHEN_EMPTY.lock().unwrap();
        if !l.contains(&branch) {
            l.push(branch);
        }
        return Ok(Json(json!({ "result": "scheduled" })));
    }
    restart_game(&app)?;
    Ok(Json(json!({ "result": "done" })))
}

async fn branch_switch_cancel(State(_app): State<App>, u: User, Path(branch): Path<String>) -> ApiResult {
    u.require(Role::Admin)?;
    SWITCH_WHEN_EMPTY.lock().unwrap().retain(|b| *b != branch);
    Ok(Json(json!({})))
}

// ------------------------------------------------------------------ mod-settings.dat

async fn mod_settings_upload(State(app): State<App>, u: User, Path(id): Path<String>, mp: Multipart) -> ApiResult {
    u.require(Role::Admin)?;
    if !app.db().saves.iter().any(|s| s.id == id) {
        return Err(ApiError::not_found("save"));
    }
    let (path, _) = receive_file(&app, mp).await?;
    let size = std::fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
    // mod-settings.dat : en-tête de version (8 octets) + arbre de propriétés ; quelques Kio en pratique.
    if !(9..=64 << 20).contains(&size) {
        let _ = std::fs::remove_file(&path);
        return Err(ApiError::bad("fichier mod-settings.dat invalide"));
    }
    let dest = saves::mod_settings_path(&app, &id);
    if dest.is_file() {
        let _ = std::fs::copy(&dest, app.save_dir(&id).join("mod-settings.before.dat"));
    }
    std::fs::rename(&path, &dest).or_else(|_| std::fs::copy(&path, &dest).map(|_| ())).map_err(anyhow::Error::from)?;
    let _ = std::fs::remove_file(&path);
    app.audit(Some(&u.0.username), "save.mod_settings", &id, json!({ "size": size }));
    Ok(Json(json!({ "mod_settings": saves::mod_settings_info(&app, &id) })))
}

async fn mod_settings_download(State(app): State<App>, _u: User, Path(id): Path<String>) -> ApiResult<Response> {
    let custom = saves::mod_settings_path(&app, &id);
    let p = if custom.is_file() { custom } else { app.save_dir(&id).join("run").join("mods").join("mod-settings.dat") };
    file_response(&p, "mod-settings.dat").await
}

async fn mod_settings_delete(State(app): State<App>, u: User, Path(id): Path<String>) -> ApiResult {
    u.require(Role::Admin)?;
    let _ = std::fs::remove_file(saves::mod_settings_path(&app, &id));
    app.audit(Some(&u.0.username), "save.mod_settings", &id, json!({ "deleted": true }));
    Ok(Json(json!({ "mod_settings": saves::mod_settings_info(&app, &id) })))
}

pub(crate) async fn file_response(path: &std::path::Path, name: &str) -> ApiResult<Response> {
    let bytes = tokio::fs::read(path).await.map_err(|_| ApiError::not_found("fichier"))?;
    let safe: String = name.chars().map(|c| if c.is_ascii_alphanumeric() || "._- ".contains(c) { c } else { '_' }).collect();
    Ok((
        [
            (header::CONTENT_TYPE, HeaderValue::from_static("application/zip")),
            (header::CONTENT_DISPOSITION, HeaderValue::from_str(&format!("attachment; filename=\"{safe}\"")).unwrap_or(HeaderValue::from_static("attachment"))),
        ],
        bytes,
    )
        .into_response())
}

#[derive(Deserialize)]
struct ModUploadQuery {
    /// Version hors portail (patch) : le zip est réécrit sous ce numéro avant d'entrer au dépôt.
    patch_version: Option<String>,
}

async fn mods_upload(State(app): State<App>, u: User, axum::extract::Query(q): axum::extract::Query<ModUploadQuery>, mp: Multipart) -> ApiResult {
    u.require(Role::Admin)?;
    if let Some(v) = &q.patch_version {
        v.parse::<fmm_core::version::Version>().map_err(|_| ApiError::bad("version de patch invalide"))?;
    }
    let (path, _) = receive_file(&app, mp).await?;
    let a = app.clone();
    let p = path.clone();
    let r = tokio::task::spawn_blocking(move || saves::add_mod_zip(&a, &p, q.patch_version.as_deref())).await.map_err(|e| anyhow!("{e}"))?;
    let _ = std::fs::remove_file(&path);
    let (name, version) = r.map_err(|e| ApiError::bad(format!("zip de mod invalide : {e:#}")))?;
    app.audit(Some(&u.0.username), "mod.upload", &name, json!({ "version": version }));
    Ok(Json(json!({ "name": name, "version": version })))
}

// ---------------------------------------------------------------- headless

async fn headless_catalog(State(app): State<App>, _u: User) -> ApiResult {
    let a = app.clone();
    let cat = tokio::task::spawn_blocking(move || headless::catalog(&a)).await.map_err(|e| anyhow!("{e}"))??;
    Ok(Json(serde_json::to_value(cat).map_err(anyhow::Error::from)?))
}

async fn headless_installed(State(app): State<App>, _u: User) -> Json<Value> {
    let branches = app.db().settings.branches.clone();
    let scheduled = SWITCH_WHEN_EMPTY.lock().unwrap().clone();
    Json(json!({
        "installed": headless::installed(&app),
        "installing": app.jobs.running("install"),
        "branches": branches,
        "switch_when_empty": scheduled,
    }))
}

#[derive(Deserialize)]
struct InstallBody {
    version: String,
}

async fn headless_install(State(app): State<App>, u: User, Json(b): Json<InstallBody>) -> ApiResult {
    u.require(Role::Admin)?;
    b.version.parse::<fmm_core::version::Version>().map_err(|_| ApiError::bad("version invalide"))?;
    let job = app.jobs.start("install", format!("Installation de Factorio {}", b.version));
    app.audit(Some(&u.0.username), "headless.install", &b.version, json!({}));
    let a = app.clone();
    tokio::task::spawn_blocking(move || {
        let r = headless::install(&a, &b.version, |p, m| a.jobs.progress(job, p, m));
        if r.is_ok() {
            crate::notify::send(&a, "headless", &[("version", &b.version)]);
        }
        a.jobs.finish(job, &r);
    });
    Ok(Json(json!({ "job": job })))
}

async fn headless_uninstall(State(app): State<App>, u: User, Path(version): Path<String>) -> ApiResult {
    u.require(Role::Admin)?;
    let st = app.game.state();
    if st.version.as_deref() == Some(&version) && st.status != Status::Stopped {
        return Err(ApiError::conflict("cette version fait tourner la partie en cours"));
    }
    headless::uninstall(&app, &version).map_err(|e| ApiError::bad(e.to_string()))?;
    app.audit(Some(&u.0.username), "headless.uninstall", &version, json!({}));
    Ok(Json(json!({})))
}

// ---------------------------------------------------------------- paramètres

fn settings_json(app: &App) -> Value {
    let s = app.db().settings.clone();
    json!({
        "factorio_username": s.factorio_username,
        "factorio_token_set": !s.factorio_token.is_empty(),
        "game": s.game,
        "public_url": s.public_url,
        "game_host": s.game_host,
        "discord": {
            "configured": !s.discord.url.is_empty(),
            "url_masked": crate::notify::masked(&s.discord.url),
            "locale": s.discord.locale,
            "events": s.discord.events,
            "last_test": s.discord.last_test.as_ref().map(|(at, ok, err)| json!({ "at": at, "ok": ok, "error": err })),
            "updated_at": s.discord.updated_at,
            "updated_by": s.discord.updated_by,
        },
        "shutdown": s.shutdown,
        "schedule_defaults": s.schedule_defaults,
    })
}

async fn settings_get(State(app): State<App>, u: User) -> ApiResult {
    u.require(Role::Admin)?;
    Ok(Json(settings_json(&app)))
}

#[derive(Deserialize)]
struct SettingsBody {
    game: Option<GameSettings>,
    factorio_username: Option<String>,
    /// Token du compte factorio.com (champ « token » de player-data.json).
    factorio_token: Option<String>,
    /// Mot de passe : échangé contre un token auprès de factorio.com, jamais enregistré.
    factorio_password: Option<String>,
    public_url: Option<String>,
    game_host: Option<String>,
    shutdown: Option<crate::state::Shutdown>,
    schedule_defaults: Option<crate::state::ScheduleDefaults>,
    discord: Option<DiscordBody>,
}

#[derive(Deserialize)]
struct DiscordBody {
    /// Absent : inchangée ; vide : webhook retiré.
    url: Option<String>,
    locale: Option<String>,
    events: Option<std::collections::BTreeMap<String, bool>>,
}

fn factorio_login(username: &str, password: &str) -> anyhow::Result<(String, String)> {
    let resp = reqwest::blocking::Client::new()
        .post("https://auth.factorio.com/api-login")
        .form(&[("username", username), ("password", password), ("api_version", "6"), ("require_game_ownership", "true")])
        .send()?;
    let status = resp.status();
    let body: Value = serde_json::from_str(&resp.text()?).unwrap_or_default();
    if !status.is_success() {
        let msg = body["message"].as_str().unwrap_or("connexion refusée");
        anyhow::bail!("factorio.com : {msg}");
    }
    let token = body["token"].as_str().ok_or_else(|| anyhow!("réponse inattendue de factorio.com"))?;
    let user = body["username"].as_str().unwrap_or(username);
    Ok((user.to_string(), token.to_string()))
}

async fn settings_put(State(app): State<App>, u: User, Json(b): Json<SettingsBody>) -> ApiResult {
    u.require(Role::Admin)?;
    let mut creds: Option<(String, String)> = None;
    if let Some(pw) = b.factorio_password.filter(|p| !p.is_empty()) {
        let user = b.factorio_username.clone().unwrap_or_default();
        creds = Some(
            tokio::task::spawn_blocking(move || factorio_login(&user, &pw))
                .await
                .map_err(|e| anyhow!("{e}"))?
                .map_err(|e| ApiError::bad(format!("{e:#}")))?,
        );
    }
    if let Some(u) = b.public_url.as_deref().map(str::trim).filter(|u| !u.is_empty()) {
        let ok = (u.starts_with("http://") || u.starts_with("https://")) && !u.chars().any(|c| c.is_whitespace() || c.is_control());
        if !ok || u.len() > 200 {
            return Err(ApiError::bad("URL publique invalide"));
        }
    }
    if let Some(h) = b.game_host.as_deref() {
        if h.len() > 200 || h.chars().any(|c| c.is_whitespace() || c.is_control() || c == '/') {
            return Err(ApiError::bad("adresse du jeu invalide"));
        }
    }
    if let Some(url) = b.discord.as_ref().and_then(|d| d.url.as_deref()).map(str::trim).filter(|u| !u.is_empty()) {
        if !crate::notify::valid_url(url) {
            return Err(ApiError::bad("URL de webhook Discord invalide (https://discord.com/api/webhooks/…)"));
        }
    }
    let network = b.public_url.is_some() || b.game_host.is_some();
    let what: Vec<&str> = [
        ("game", b.game.is_some()),
        ("credentials", creds.is_some() || b.factorio_token.is_some()),
        ("network", network),
        ("discord", b.discord.is_some()),
        ("shutdown", b.shutdown.is_some()),
        ("saving", b.schedule_defaults.is_some()),
    ]
        .iter()
        .filter(|(_, x)| *x)
        .map(|(k, _)| *k)
        .collect();
    app.audit(Some(&u.0.username), "settings.update", what.join(", "), json!({}));
    let old_game = app.db().settings.game.clone();
    app.update(|db| {
        if let Some(g) = b.game {
            db.settings.game = g;
        }
        if let Some(u) = b.public_url {
            db.settings.public_url = u.trim().trim_end_matches('/').to_string();
        }
        if let Some(h) = b.game_host {
            db.settings.game_host = h.trim().to_string();
        }
        if let Some(mut sd) = b.shutdown {
            sd.stop_timeout_s = sd.stop_timeout_s.clamp(10, 3600);
            sd.default_delay_s = sd.default_delay_s.min(3600);
            sd.default_message = sd.default_message.chars().take(200).collect();
            sd.auto_restart_max = sd.auto_restart_max.clamp(1, 20);
            sd.auto_restart_window_min = sd.auto_restart_window_min.clamp(1, 1440);
            db.settings.shutdown = sd;
        }
        if let Some(mut d) = b.schedule_defaults {
            d.every_h = d.every_h.clamp(1, 168);
            d.keep = d.keep.clamp(1, 100);
            db.settings.schedule_defaults = d;
        }
        if let Some(d) = b.discord {
            let cur = &mut db.settings.discord;
            if let Some(url) = d.url {
                cur.url = url.trim().to_string();
                cur.last_test = None;
            }
            if let Some(l) = d.locale.filter(|l| l == "fr" || l == "en") {
                cur.locale = l;
            }
            if let Some(ev) = d.events {
                cur.events = ev;
            }
            cur.updated_at = Some(now());
            cur.updated_by = Some(u.0.username.clone());
        }
        if let Some((user, token)) = creds {
            db.settings.factorio_username = user;
            db.settings.factorio_token = token;
        } else {
            if let Some(user) = b.factorio_username {
                db.settings.factorio_username = user;
            }
            if let Some(token) = b.factorio_token.filter(|t| !t.is_empty()) {
                db.settings.factorio_token = token;
            }
        }
    })?;
    let mut out = settings_json(&app);
    let new_game = app.db().settings.game.clone();
    if old_game != new_game && app.game.state().status == Status::Running {
        let (cmds, restart) = live_changes(&old_game, &new_game);
        out["applied"] = json!({ "live": cmds.len(), "restart_when_empty": restart });
        for (cmd, shown) in cmds {
            if let Err(e) = game::rcon_shown(&app, &cmd, &shown).await {
                app.game.push("error", format!("Réglage non appliqué à chaud ({shown}) : {e:#}"));
            }
        }
        if restart {
            RESTART_WHEN_EMPTY.store(true, std::sync::atomic::Ordering::SeqCst);
            app.game.push("manager", "Réglages modifiés : la partie redémarrera dès que le serveur sera vide".to_string());
        }
    }
    Ok(Json(out))
}

// ---------------------------------------------------------------- comptes

async fn accounts_list(State(app): State<App>, u: User) -> ApiResult {
    u.require(Role::Owner)?;
    Ok(Json(json!({ "accounts": app.db().accounts.iter().map(account_json).collect::<Vec<_>>() })))
}

#[derive(Deserialize)]
struct NewAccount {
    username: String,
    password: String,
    role: Role,
}

async fn accounts_create(State(app): State<App>, u: User, Json(b): Json<NewAccount>) -> ApiResult {
    u.require(Role::Owner)?;
    if !auth::valid_username(&b.username) {
        return Err(ApiError::bad("nom d'utilisateur invalide"));
    }
    auth::check_password_strength(&b.password).map_err(|e| ApiError::bad(e.to_string()))?;
    if app.db().accounts.iter().any(|a| a.username == b.username) {
        return Err(ApiError::conflict("ce nom est déjà pris"));
    }
    let acc = Account { username: b.username, password_hash: auth::hash_password(&b.password)?, role: b.role, created_at: now() };
    app.update(|db| db.accounts.push(acc.clone()))?;
    app.audit(Some(&u.0.username), "account.create", &acc.username, json!({ "role": auth::role_label(acc.role) }));
    Ok(Json(account_json(&acc)))
}

async fn accounts_delete(State(app): State<App>, u: User, Path(name): Path<String>) -> ApiResult {
    u.require(Role::Owner)?;
    if name == u.0.username {
        return Err(ApiError::bad("vous ne pouvez pas supprimer votre propre compte"));
    }
    app.update(|db| db.accounts.retain(|a| a.username != name))?;
    app.audit(Some(&u.0.username), "account.delete", &name, json!({}));
    app.update(|db| db.sessions.retain(|_, s| s.username != name))?;
    Ok(Json(json!({})))
}

#[derive(Deserialize)]
struct PasswordBody {
    current: String,
    new: String,
}

async fn change_password(State(app): State<App>, u: User, Json(b): Json<PasswordBody>) -> ApiResult {
    if !auth::verify_password(&b.current, &u.0.password_hash) {
        return Err(ApiError::bad("mot de passe actuel incorrect"));
    }
    auth::check_password_strength(&b.new).map_err(|e| ApiError::bad(e.to_string()))?;
    let hash = auth::hash_password(&b.new)?;
    app.update(|db| {
        if let Some(a) = db.accounts.iter_mut().find(|a| a.username == u.0.username) {
            a.password_hash = hash;
        }
    })?;
    Ok(Json(json!({})))
}

async fn jobs(State(app): State<App>, _u: User) -> Json<Value> {
    Json(json!({ "jobs": app.jobs.list() }))
}

// ---------------------------------------------------------------- routeur

/// Journalise les requêtes de l'API qui finissent en erreur serveur.
async fn log_errors(req: axum::extract::Request, next: axum::middleware::Next) -> Response {
    let what = format!("{} {}", req.method(), req.uri().path());
    let resp = next.run(req).await;
    if resp.status().is_server_error() {
        tracing::error!("{what} -> {}", resp.status());
    }
    resp
}

pub fn router(app: App) -> Router {
    let upload_limit = DefaultBodyLimit::max(4 << 30);
    let api = Router::new()
        .route("/session", get(session))
        .route("/setup", post(setup))
        .route("/login", post(login))
        .route("/logout", post(logout))
        .route("/status", get(status))
        .route("/metrics", get(metrics))
        .route("/logs", get(logs))
        .route("/logs/stream", get(logs_stream))
        .route("/console", post(console))
        .route("/game/start", post(game_start))
        .route("/game/stop", post(game_stop))
        .route("/game/restart", post(game_restart))
        .route("/saves", get(saves_list).post(saves_upload).layer(upload_limit.clone()))
        .route("/saves/{id}", get(save_get).patch(save_patch).delete(save_delete))
        .route("/saves/{id}/resolve", post(save_resolve))
        .route("/saves/{id}/mods/{name}", post(save_mod_choice))
        .route("/saves/{id}/download", get(save_download))
        .route("/saves/{id}/autosaves/{file}", get(autosave_download))
        .route("/saves/{id}/autosaves/{file}/restore", post(autosave_restore))
        .route("/saves/{id}/autosaves/{file}/keep", post(copy_keep))
        .route("/saves/{id}/copies", post(copy_now))
        .route("/saves/{id}/copies/{file}", delete(copy_delete))
        .route("/saves/{id}/schedule", axum::routing::put(schedule_put))
        .route("/saves/{id}/replace", post(replace_upload).delete(replace_cancel).layer(upload_limit.clone()))
        .route("/saves/{id}/replace/apply", post(replace_apply))
        .route("/saves/{id}/mod-settings", get(mod_settings_download).post(mod_settings_upload).delete(mod_settings_delete))
        .route("/saves/{id}/migrate", get(migrate_plan).post(migrate_run))
        .route("/headless/branches/{branch}", axum::routing::put(branch_put))
        .route("/headless/branches/{branch}/switch", post(branch_switch).delete(branch_switch_cancel))
        .route("/settings/discord/test", post(discord_test))
        .route("/mods", post(mods_upload).layer(upload_limit))
        .route("/headless", get(headless_installed))
        .route("/headless/catalog", get(headless_catalog))
        .route("/headless/install", post(headless_install))
        .route("/headless/{version}", delete(headless_uninstall))
        .route("/settings", get(settings_get).put(settings_put))
        .route("/accounts", get(accounts_list).post(accounts_create))
        .route("/accounts/{name}", delete(accounts_delete))
        .route("/me/password", post(change_password))
        .route("/jobs", get(jobs))
        .merge(crate::extra::routes())
        .merge(crate::modinfo::routes())
        .fallback(|| async { ApiError::not_found("route") })
        .with_state(app.clone());
    let web = ServeDir::new(&app.cfg.web).fallback(ServeFile::new(app.cfg.web.join("index.html")));
    Router::new().nest("/api", api.layer(axum::middleware::from_fn(log_errors))).fallback_service(web)
}

pub async fn serve(app: App) -> anyhow::Result<()> {
    let listener = tokio::net::TcpListener::bind(app.cfg.listen).await?;
    tracing::info!("Interface web : http://{}", app.cfg.listen);
    let router = router(app.clone());
    let shutdown_app = app.clone();
    axum::serve(listener, router)
        .with_graceful_shutdown(async move {
            let mut term = tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()).expect("SIGTERM");
            tokio::select! {
                _ = tokio::signal::ctrl_c() => {}
                _ = term.recv() => {}
            }
            // Arrêt propre de la partie avant de quitter (sauvegarde).
            if shutdown_app.game.state().status != Status::Stopped {
                let _ = game::stop(&shutdown_app);
                for _ in 0..360 {
                    if shutdown_app.game.state().status == Status::Stopped {
                        break;
                    }
                    tokio::time::sleep(std::time::Duration::from_millis(500)).await;
                }
            }
        })
        .await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn live_settings_changes() {
        let old = GameSettings::default();
        let mut new = old.clone();
        new.game_password = "secret mdp".into();
        new.max_players = 8;
        let (cmds, restart) = live_changes(&old, &new);
        assert!(!restart);
        assert_eq!(cmds[0], ("/config set max-players 8".to_string(), "/config set max-players 8".to_string()));
        assert_eq!(cmds[1], ("/config set password secret mdp".to_string(), "/config set password ***".to_string()));
        // Mot de passe retiré : chaîne vide explicite. Port : seulement au lancement.
        let mut back = new.clone();
        back.game_password.clear();
        back.port = 34198;
        let (cmds, restart) = live_changes(&new, &back);
        assert!(restart);
        assert_eq!(cmds, vec![("/config set password".to_string(), "/config set password".to_string())]);
    }
}
