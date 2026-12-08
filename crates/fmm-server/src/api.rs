//! API HTTP (`/api/...`) et service de l'interface web.

use anyhow::anyhow;
use axum::extract::{DefaultBodyLimit, FromRequestParts, Multipart, Path, State};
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
use crate::game::{self, Launch, Status};
use crate::headless;
use crate::saves;
use crate::state::{Account, App, GameSettings, ModStatus, Role, now};

// ---------------------------------------------------------------- erreurs

pub struct ApiError(StatusCode, String);

impl ApiError {
    fn bad(msg: impl Into<String>) -> ApiError {
        ApiError(StatusCode::BAD_REQUEST, msg.into())
    }
    fn forbidden() -> ApiError {
        ApiError(StatusCode::FORBIDDEN, "action réservée à un rôle supérieur".into())
    }
    fn not_found(what: &str) -> ApiError {
        ApiError(StatusCode::NOT_FOUND, format!("{what} introuvable"))
    }
    fn conflict(msg: impl Into<String>) -> ApiError {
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
        (self.0, Json(json!({ "error": self.1 }))).into_response()
    }
}

type ApiResult<T = Json<Value>> = Result<T, ApiError>;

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
    fn require(&self, role: Role) -> Result<(), ApiError> {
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
    json!({
        "process": process,
        "host": { "mem_total": mem_total, "cores": cores },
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
    Ok(Json(json!({ "output": out })))
}

// ---------------------------------------------------------------- partie

#[derive(Deserialize)]
struct StartBody {
    save_id: String,
}

/// Lance la préparation (installation du headless si besoin, mods, --sync-mods) puis le jeu.
fn launch(app: &App, save_id: String) -> Result<(), ApiError> {
    let save = app.db().saves.iter().find(|s| s.id == save_id).cloned().ok_or_else(|| ApiError::not_found("save"))?;
    if !save.ready() {
        return Err(ApiError::conflict("des mods manquent encore pour cette save"));
    }
    app.game.reserve(&save_id).map_err(|e| ApiError::conflict(e.to_string()))?;
    let job = app.jobs.start("start", format!("Démarrage de « {} »", save.name));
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
            let run_dir = saves::prepare_run(&a, &s, &exe)?;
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
    launch(&app, b.save_id)?;
    Ok(Json(status_json(&app)))
}

async fn game_stop(State(app): State<App>, u: User) -> ApiResult {
    u.require(Role::Moderator)?;
    game::stop(&app).map_err(|e| ApiError::conflict(e.to_string()))?;
    Ok(Json(status_json(&app)))
}

async fn game_restart(State(app): State<App>, u: User) -> ApiResult {
    u.require(Role::Moderator)?;
    let save_id = app.game.state().save_id.ok_or_else(|| ApiError::conflict("aucune partie en cours"))?;
    game::stop(&app).map_err(|e| ApiError::conflict(e.to_string()))?;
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
async fn receive_file(app: &App, mut mp: Multipart) -> Result<(std::path::PathBuf, String), ApiError> {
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
    // Les mods manquants sont téléchargés tout de suite si le compte est configuré.
    let has_creds = !app.db().settings.factorio_token.is_empty();
    if has_creds && !rec.ready() {
        start_resolve(&app, rec.id.clone());
    }
    Ok(Json(json!({ "save": rec })))
}

fn start_resolve(app: &App, id: String) -> u64 {
    let job = app.jobs.start("resolve", "Téléchargement des mods");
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
    saves::delete(&app, &id)?;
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
    Ok(Json(json!({})))
}

async fn file_response(path: &std::path::Path, name: &str) -> ApiResult<Response> {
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

async fn mods_upload(State(app): State<App>, u: User, mp: Multipart) -> ApiResult {
    u.require(Role::Admin)?;
    let (path, _) = receive_file(&app, mp).await?;
    let a = app.clone();
    let p = path.clone();
    let r = tokio::task::spawn_blocking(move || saves::add_mod_zip(&a, &p)).await.map_err(|e| anyhow!("{e}"))?;
    let _ = std::fs::remove_file(&path);
    let (name, version) = r.map_err(|e| ApiError::bad(format!("zip de mod invalide : {e:#}")))?;
    Ok(Json(json!({ "name": name, "version": version })))
}

// ---------------------------------------------------------------- headless

async fn headless_catalog(State(app): State<App>, _u: User) -> ApiResult {
    let a = app.clone();
    let cat = tokio::task::spawn_blocking(move || headless::catalog(&a)).await.map_err(|e| anyhow!("{e}"))??;
    Ok(Json(serde_json::to_value(cat).map_err(anyhow::Error::from)?))
}

async fn headless_installed(State(app): State<App>, _u: User) -> Json<Value> {
    Json(json!({ "installed": headless::installed(&app), "installing": app.jobs.running("install") }))
}

#[derive(Deserialize)]
struct InstallBody {
    version: String,
}

async fn headless_install(State(app): State<App>, u: User, Json(b): Json<InstallBody>) -> ApiResult {
    u.require(Role::Admin)?;
    b.version.parse::<fmm_core::version::Version>().map_err(|_| ApiError::bad("version invalide"))?;
    let job = app.jobs.start("install", format!("Installation de Factorio {}", b.version));
    let a = app.clone();
    tokio::task::spawn_blocking(move || {
        let r = headless::install(&a, &b.version, |p, m| a.jobs.progress(job, p, m));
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
    Ok(Json(json!({})))
}

// ---------------------------------------------------------------- paramètres

fn settings_json(app: &App) -> Value {
    let s = app.db().settings.clone();
    json!({
        "factorio_username": s.factorio_username,
        "factorio_token_set": !s.factorio_token.is_empty(),
        "game": s.game,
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
    app.update(|db| {
        if let Some(g) = b.game {
            db.settings.game = g;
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
    Ok(Json(settings_json(&app)))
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
    Ok(Json(account_json(&acc)))
}

async fn accounts_delete(State(app): State<App>, u: User, Path(name): Path<String>) -> ApiResult {
    u.require(Role::Owner)?;
    if name == u.0.username {
        return Err(ApiError::bad("vous ne pouvez pas supprimer votre propre compte"));
    }
    app.update(|db| db.accounts.retain(|a| a.username != name))?;
    app.sessions.lock().unwrap().retain(|_, s| s.username != name);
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

pub fn router(app: App) -> Router {
    let upload_limit = DefaultBodyLimit::max(4 << 30);
    let api = Router::new()
        .route("/session", get(session))
        .route("/setup", post(setup))
        .route("/login", post(login))
        .route("/logout", post(logout))
        .route("/status", get(status))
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
        .fallback(|| async { ApiError::not_found("route") })
        .with_state(app.clone());
    let web = ServeDir::new(&app.cfg.web).fallback(ServeFile::new(app.cfg.web.join("index.html")));
    Router::new().nest("/api", api).fallback_service(web)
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
