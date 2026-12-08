//! Configuration, état persistant (`state.json`) et état partagé du serveur.

use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::net::SocketAddr;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard};

use crate::game::Game;
use crate::jobs::Jobs;

/// Configuration de lancement (variables d'environnement).
#[derive(Clone, Debug)]
pub struct Config {
    /// Dossier des données : état, saves, mods, installations du headless.
    pub data: PathBuf,
    /// Adresse d'écoute de l'interface web et de l'API.
    pub listen: SocketAddr,
    /// Dossier du build de l'interface web (index.html).
    pub web: PathBuf,
}

impl Config {
    pub fn from_env() -> Config {
        let var = |k: &str| std::env::var(k).ok().filter(|v| !v.is_empty());
        Config {
            data: var("FMM_DATA").map(PathBuf::from).unwrap_or_else(|| PathBuf::from("/data")),
            listen: var("FMM_LISTEN").and_then(|v| v.parse().ok()).unwrap_or(([0, 0, 0, 0], 8080).into()),
            web: var("FMM_WEB").map(PathBuf::from).unwrap_or_else(|| PathBuf::from("web")),
        }
    }

    pub fn saves_dir(&self) -> PathBuf {
        self.data.join("saves")
    }
    pub fn mods_dir(&self) -> PathBuf {
        self.data.join("mods")
    }
    pub fn headless_dir(&self) -> PathBuf {
        self.data.join("headless")
    }
    pub fn cache_dir(&self) -> PathBuf {
        self.data.join("cache")
    }
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord)]
#[serde(rename_all = "lowercase")]
pub enum Role {
    Moderator,
    Admin,
    Owner,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Account {
    pub username: String,
    pub password_hash: String,
    pub role: Role,
    #[serde(default)]
    pub created_at: u64,
}

/// Réglages du serveur de jeu, écrits dans `server-settings.json` à chaque lancement.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct GameSettings {
    pub name: String,
    pub description: String,
    pub tags: Vec<String>,
    pub max_players: u32,
    /// Partie listée publiquement (exige le compte factorio.com).
    pub visibility_public: bool,
    pub visibility_lan: bool,
    pub game_password: String,
    pub require_user_verification: bool,
    /// Minutes entre deux autosaves.
    pub autosave_interval: u32,
    pub autosave_slots: u32,
    /// Autosaves écrites uniquement sur le serveur (pas chez les joueurs).
    pub autosave_only_on_server: bool,
    /// Sauvegarde en arrière-plan sans bloquer les joueurs (expérimental, Linux).
    pub non_blocking_saving: bool,
    pub auto_pause: bool,
    pub only_admins_can_pause_the_game: bool,
    /// Port UDP du jeu.
    pub port: u16,
}

impl Default for GameSettings {
    fn default() -> Self {
        GameSettings {
            name: "Serveur Factorio".into(),
            description: String::new(),
            tags: vec![],
            max_players: 0,
            visibility_public: false,
            visibility_lan: true,
            game_password: String::new(),
            require_user_verification: true,
            autosave_interval: 5,
            autosave_slots: 5,
            autosave_only_on_server: true,
            non_blocking_saving: false,
            auto_pause: true,
            only_admins_can_pause_the_game: true,
            port: 34197,
        }
    }
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    /// Compte factorio.com : téléchargement des mods du portail et partie publique.
    pub factorio_username: String,
    pub factorio_token: String,
    pub game: GameSettings,
}

/// État d'un mod requis par une save.
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ModStatus {
    /// Inclus dans le jeu (base, DLC).
    Builtin,
    /// Le zip est dans le dépôt du serveur.
    Present,
    /// À télécharger.
    Missing,
    /// Introuvable sur le portail dans cette version.
    NotFound,
    /// Erreur de téléchargement.
    Error,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct SaveMod {
    pub name: String,
    /// Version enregistrée dans la save.
    pub version: String,
    pub crc: u32,
    pub status: ModStatus,
    /// Version choisie à la place (version voisine acceptée par l'admin).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub replacement: Option<String>,
    /// Version voisine proposée quand la version exacte est introuvable.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub suggestion: Option<String>,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub message: String,
}

impl SaveMod {
    /// Version effectivement chargée.
    pub fn wanted(&self) -> &str {
        self.replacement.as_deref().unwrap_or(&self.version)
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct SaveRec {
    pub id: String,
    pub name: String,
    pub game_version: String,
    pub size: u64,
    pub uploaded_at: u64,
    #[serde(default)]
    pub last_played: Option<u64>,
    /// Version du headless à utiliser ; sinon la plus récente installée de la branche.
    #[serde(default)]
    pub headless_version: Option<String>,
    pub mods: Vec<SaveMod>,
}

impl SaveRec {
    pub fn branch(&self) -> String {
        branch_of(&self.game_version)
    }
    pub fn ready(&self) -> bool {
        self.mods.iter().all(|m| matches!(m.status, ModStatus::Builtin | ModStatus::Present))
    }
}

/// "2.1.25" -> "2.1".
pub fn branch_of(version: &str) -> String {
    version.split('.').take(2).collect::<Vec<_>>().join(".")
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Db {
    pub accounts: Vec<Account>,
    pub settings: Settings,
    pub saves: Vec<SaveRec>,
}

pub struct Session {
    pub username: String,
}

pub struct Inner {
    pub cfg: Config,
    db: Mutex<Db>,
    pub sessions: Mutex<HashMap<String, Session>>,
    pub setup_token: Mutex<Option<String>>,
    pub game: Game,
    pub jobs: Jobs,
}

pub type App = Arc<Inner>;

/// Charge l'état depuis le dossier de données (le crée au besoin).
pub fn load(cfg: Config) -> Result<App> {
    {
        for d in [cfg.data.clone(), cfg.saves_dir(), cfg.mods_dir(), cfg.headless_dir(), cfg.cache_dir()] {
            std::fs::create_dir_all(&d).with_context(|| format!("création de {}", d.display()))?;
        }
        let path = cfg.data.join("state.json");
        let db: Db = match std::fs::read(&path) {
            Ok(b) => serde_json::from_slice(&b).with_context(|| format!("lecture de {}", path.display()))?,
            Err(_) => Db::default(),
        };
        let setup_token = if db.accounts.is_empty() {
            let t = crate::auth::random_token(12);
            tracing::warn!("Aucun compte : ouvrez l'interface web et créez le compte propriétaire avec le jeton de setup {t}");
            let _ = std::fs::write(cfg.data.join("setup-token.txt"), &t);
            Some(t)
        } else {
            None
        };
        Ok(Arc::new(Inner {
            cfg,
            db: Mutex::new(db),
            sessions: Mutex::new(HashMap::new()),
            setup_token: Mutex::new(setup_token),
            game: Game::new(),
            jobs: Jobs::default(),
        }))
    }
}

impl Inner {
    pub fn db(&self) -> MutexGuard<'_, Db> {
        self.db.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Modifie l'état et l'enregistre (écriture atomique).
    pub fn update<T>(&self, f: impl FnOnce(&mut Db) -> T) -> Result<T> {
        let mut db = self.db();
        let out = f(&mut db);
        write_atomic(&self.cfg.data.join("state.json"), &serde_json::to_vec_pretty(&*db)?)?;
        Ok(out)
    }

    pub fn save_dir(&self, id: &str) -> PathBuf {
        self.cfg.saves_dir().join(id)
    }
}

pub fn write_atomic(path: &Path, bytes: &[u8]) -> Result<()> {
    let tmp = path.with_extension("tmp");
    std::fs::write(&tmp, bytes)?;
    std::fs::rename(&tmp, path)?;
    Ok(())
}

pub fn now() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}
