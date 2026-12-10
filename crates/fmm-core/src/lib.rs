//! Code de l'application de bureau hors interface : versions, lecture des sauvegardes, client du
//! portail de mods, dépôt de mods, client du serveur manager.

pub mod changelog;
pub mod manager;
pub mod portal;
pub mod ptree;
pub mod savefile;
pub mod store;
pub mod version;

use std::sync::OnceLock;

static LOGGER: OnceLock<fn(&str)> = OnceLock::new();

/// Branche le journal de l'application (bureau : fichier ; serveur : journal du serveur).
pub fn set_logger(f: fn(&str)) {
    let _ = LOGGER.set(f);
}

/// Écrit une ligne dans le journal branché, s'il y en a un.
pub fn log(msg: impl AsRef<str>) {
    if let Some(f) = LOGGER.get() {
        f(msg.as_ref());
    }
}
