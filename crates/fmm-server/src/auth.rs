//! Comptes d'administration : mots de passe (argon2), sessions par cookie.

use anyhow::{Result, anyhow};
use argon2::password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString, rand_core::OsRng};
use argon2::Argon2;
use axum::http::HeaderMap;
use rand::RngCore;

use crate::state::{Account, App, Role, Session};

pub const COOKIE: &str = "fmm_session";

pub fn random_token(bytes: usize) -> String {
    let mut b = vec![0u8; bytes];
    rand::thread_rng().fill_bytes(&mut b);
    hex::encode(b)
}

pub fn hash_password(password: &str) -> Result<String> {
    let salt = SaltString::generate(&mut OsRng);
    Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .map(|h| h.to_string())
        .map_err(|e| anyhow!("hachage du mot de passe : {e}"))
}

pub fn verify_password(password: &str, hash: &str) -> bool {
    PasswordHash::new(hash)
        .map(|h| Argon2::default().verify_password(password.as_bytes(), &h).is_ok())
        .unwrap_or(false)
}

pub fn valid_username(u: &str) -> bool {
    (1..=40).contains(&u.len()) && u.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '.'))
}

pub fn check_password_strength(p: &str) -> Result<()> {
    if p.chars().count() < 8 {
        return Err(anyhow!("le mot de passe doit faire au moins 8 caractères"));
    }
    Ok(())
}

/// Ouvre une session et renvoie l'en-tête Set-Cookie.
/// Clé d'une session dans l'état : le jeton n'est jamais enregistré en clair.
fn session_key(token: &str) -> String {
    use sha2::Digest;
    hex::encode(sha2::Sha256::digest(token.as_bytes()))
}

const SESSION_TTL: u64 = 30 * 24 * 3600;

pub fn open_session(app: &App, username: &str) -> String {
    let token = random_token(32);
    let now = crate::state::now();
    let _ = app.update(|db| {
        db.sessions.retain(|_, s| s.created_at + SESSION_TTL > now);
        db.sessions.insert(session_key(&token), Session { username: username.to_string(), created_at: now });
    });
    format!("{COOKIE}={token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000")
}

pub fn close_session(app: &App, headers: &HeaderMap) {
    if let Some(t) = session_token(headers) {
        let _ = app.update(|db| db.sessions.remove(&session_key(&t)));
    }
}

pub fn clear_cookie() -> String {
    format!("{COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0")
}

fn session_token(headers: &HeaderMap) -> Option<String> {
    headers
        .get_all(axum::http::header::COOKIE)
        .iter()
        .filter_map(|v| v.to_str().ok())
        .flat_map(|v| v.split(';'))
        .filter_map(|kv| kv.trim().split_once('='))
        .find(|(k, _)| *k == COOKIE)
        .map(|(_, v)| v.to_string())
}

/// Compte connecté, s'il y en a un.
pub fn current(app: &App, headers: &HeaderMap) -> Option<Account> {
    let token = session_token(headers)?;
    let db = app.db();
    let s = db.sessions.get(&session_key(&token))?;
    if s.created_at + SESSION_TTL < crate::state::now() {
        return None;
    }
    db.accounts.iter().find(|a| a.username == s.username).cloned()
}

pub fn role_label(r: Role) -> &'static str {
    match r {
        Role::Owner => "owner",
        Role::Admin => "admin",
        Role::Moderator => "moderator",
    }
}
