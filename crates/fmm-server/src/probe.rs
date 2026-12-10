//! Réception des events de la sonde native (crate `fmm-probe`), chargée dans le headless par
//! `LD_PRELOAD`.
//!
//! Le manager écoute un socket Unix dans le dossier de la partie ; la sonde s'y connecte et envoie
//! un event par ligne JSON (`{"ev": "...", "t": ms, ...}`). Les events sont publiés sur
//! `Game::events` pour qui veut s'y abonner ; seuls l'annonce de la sonde et les pertes d'events
//! vont dans le journal de la partie. Voir docs/server-manager/PROBE.md.

use crate::state::App;
use serde_json::Value;
use std::ffi::OsString;
use std::path::Path;
use std::sync::Arc;
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::net::{UnixListener, UnixStream};

const SOCKET: &str = "fmm-probe.sock";

/// Ouvre l'écoute pour la partie qui démarre ; renvoie les variables d'environnement à donner au
/// jeu, ou rien si la sonde est désactivée ou inadaptée à ce binaire.
pub fn listen(app: &App, exe: &Path, run_dir: &Path) -> Option<Vec<(&'static str, OsString)>> {
    let lib = app.cfg.probe.clone()?;
    // La sonde est construite pour x86_64 : le headless arm64 démarre sans elle.
    if !exe.components().any(|c| c.as_os_str() == "x64") {
        return None;
    }
    let path = run_dir.join(SOCKET);
    let _ = std::fs::remove_file(&path);
    let listener = match UnixListener::bind(&path) {
        Ok(l) => l,
        Err(e) => {
            app.game.push("error", format!("Sonde : écoute impossible sur {} : {e}", path.display()));
            return None;
        }
    };
    let app2 = app.clone();
    app.game.set_probe_task(tokio::spawn(async move {
        // La sonde se reconnecte si la liaison tombe : on accepte en boucle.
        while let Ok((stream, _)) = listener.accept().await {
            read(&app2, stream).await;
        }
    }));
    let mut env = vec![("LD_PRELOAD", lib.into_os_string()), ("FMM_PROBE_SOCKET", path.into_os_string())];
    // Le jeu est lancé avec un environnement vide : on lui transmet les réglages de la sonde.
    for k in ["FMM_PROBE_EXCLUDE", "FMM_PROBE_POSITION_MS"] {
        if let Some(v) = std::env::var_os(k) {
            env.push((k, v));
        }
    }
    Some(env)
}

async fn read(app: &App, stream: UnixStream) {
    let mut lines = BufReader::new(stream).lines();
    while let Ok(Some(line)) = lines.next_line().await {
        let Ok(v) = serde_json::from_str::<Value>(&line) else { continue };
        match v["ev"].as_str() {
            Some("probe_hello") => {
                let hooks = v["hooks"].as_array().map_or(0, Vec::len);
                let missing = v["missing"].as_array().map_or(0, Vec::len);
                let mut msg = format!("Sonde native active : {hooks} events écoutés");
                if missing > 0 {
                    msg += &format!(", {missing} introuvables dans cette version");
                }
                if v["layout"] != Value::Bool(true) {
                    msg += " ; version du jeu non vérifiée : events sans numéro de joueur ni position";
                }
                app.game.push("manager", msg);
            }
            Some("probe_dropped") => {
                app.game.push("error", format!("Sonde : {} events perdus (file pleine ou manager déconnecté)", v["count"]));
            }
            Some(_) => {
                let _ = app.game.events.send(Arc::new(v));
            }
            None => {}
        }
    }
}
