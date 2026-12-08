//! Notifications Discord (webhook) : démarrage, arrêt, plantage, joueurs, sauvegardes…

use anyhow::{Result, bail};
use serde_json::json;

use crate::state::App;

/// Hôtes acceptés pour un webhook.
const HOSTS: [&str; 4] = ["discord.com", "discordapp.com", "canary.discord.com", "ptb.discord.com"];

pub fn valid_url(url: &str) -> bool {
    let Some(rest) = url.strip_prefix("https://") else { return false };
    let host = rest.split('/').next().unwrap_or("");
    HOSTS.contains(&host) && rest[host.len()..].starts_with("/api/webhooks/") && !url.chars().any(char::is_whitespace)
}

/// URL masquée pour l'interface : le jeton du webhook n'est jamais renvoyé.
pub fn masked(url: &str) -> Option<String> {
    if url.is_empty() {
        return None;
    }
    let mut parts: Vec<&str> = url.split('/').collect();
    if let Some(last) = parts.last_mut() {
        *last = "••••••";
    }
    Some(parts.join("/"))
}

fn color(event: &str) -> u32 {
    match event {
        "crash" | "backup_failed" => 0xe5484d,
        "stop" => 0x8b8d98,
        "players" | "backup_ok" => 0x3e63dd,
        _ => 0x30a46c,
    }
}

/// Titre et texte d'un événement, dans la langue des notifications.
fn template(locale: &str, event: &str) -> (&'static str, &'static str) {
    let fr = locale != "en";
    match (event, fr) {
        ("test", true) => ("Test de notification", "Les notifications de {server} arrivent bien dans ce salon."),
        ("test", false) => ("Notification test", "Notifications from {server} reach this channel."),
        ("start", true) => ("Serveur démarré", "« {save} » tourne en {version}."),
        ("start", false) => ("Server started", "“{save}” is running on {version}."),
        ("stop", true) => ("Serveur arrêté", "« {save} » a été arrêté."),
        ("stop", false) => ("Server stopped", "“{save}” was stopped."),
        ("crash", true) => ("Le serveur a planté", "« {save} » s’est arrêté ({detail})."),
        ("crash", false) => ("The server crashed", "“{save}” stopped ({detail})."),
        ("players", true) => ("Joueurs", "{detail}"),
        ("players", false) => ("Players", "{detail}"),
        ("backup_ok", true) => ("Sauvegarde planifiée", "« {save} » : {detail}."),
        ("backup_ok", false) => ("Scheduled save", "“{save}”: {detail}."),
        ("backup_failed", true) => ("Sauvegarde planifiée en échec", "« {save} » : {detail}."),
        ("backup_failed", false) => ("Scheduled save failed", "“{save}”: {detail}."),
        ("migration_done", true) => ("Migration terminée", "« {save} » est passée en {version}."),
        ("migration_done", false) => ("Migration done", "“{save}” moved to {version}."),
        ("headless", true) => ("Nouveau headless", "Factorio {version} est installé."),
        ("headless", false) => ("New headless", "Factorio {version} is installed."),
        (_, true) => ("Notification", "{detail}"),
        (_, false) => ("Notification", "{detail}"),
    }
}

fn fill(text: &str, vars: &[(&str, &str)]) -> String {
    vars.iter().fold(text.to_string(), |acc, (k, v)| acc.replace(&format!("{{{k}}}"), v))
}

fn post(url: &str, event: &str, title: &str, text: &str) -> Result<()> {
    // Aucune mention (@everyone, @here, rôles, joueurs) ne peut être déclenchée par un nom de save ou de joueur.
    let body = json!({
        "embeds": [{ "title": title, "description": text, "color": color(event) }],
        "allowed_mentions": { "parse": [] },
    });
    let resp = reqwest::blocking::Client::builder()
        .timeout(std::time::Duration::from_secs(10))
        .build()?
        .post(url)
        .header("content-type", "application/json")
        .body(serde_json::to_vec(&body)?)
        .send()?;
    if !resp.status().is_success() {
        bail!("Discord a répondu {}", resp.status());
    }
    Ok(())
}

/// Envoie la notification `event` si elle est activée (en arrière-plan, erreurs journalisées).
pub fn send(app: &App, event: &str, vars: &[(&str, &str)]) {
    let (url, locale, on, server) = {
        let db = app.db();
        let d = &db.settings.discord;
        (d.url.clone(), d.locale.clone(), d.events.get(event).copied().unwrap_or(false), db.settings.game.name.clone())
    };
    if url.is_empty() || !on {
        return;
    }
    let (title, text) = template(&locale, event);
    let mut all: Vec<(&str, &str)> = vec![("server", server.as_str())];
    all.extend_from_slice(vars);
    let (title, text) = (fill(title, &all), fill(text, &all));
    let event = event.to_string();
    tokio::task::spawn_blocking(move || {
        if let Err(e) = post(&url, &event, &title, &text) {
            tracing::warn!("notification Discord « {event} » : {e:#}");
        }
    });
}

/// Message de test (bloquant).
pub fn test(app: &App) -> Result<()> {
    let (url, locale, server) = {
        let db = app.db();
        (db.settings.discord.url.clone(), db.settings.discord.locale.clone(), db.settings.game.name.clone())
    };
    if url.is_empty() {
        bail!("aucun webhook configuré");
    }
    let (title, text) = template(&locale, "test");
    post(&url, "test", title, &fill(text, &[("server", &server)]))
}

/// Nom d'une save pour les messages.
pub fn save_name(app: &App, id: &str) -> String {
    app.db().saves.iter().find(|s| s.id == id).map(|s| s.name.clone()).unwrap_or_else(|| id.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn urls() {
        assert!(valid_url("https://discord.com/api/webhooks/1/abc"));
        assert!(!valid_url("https://evil.com/api/webhooks/1/abc"));
        assert!(!valid_url("http://discord.com/api/webhooks/1/abc"));
        assert_eq!(masked("https://discord.com/api/webhooks/1/abc").unwrap(), "https://discord.com/api/webhooks/1/••••••");
    }
}
