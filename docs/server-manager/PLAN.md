# Plan d'architecture, version finale : module Serveur Manager (Factorio Mod Manager)

Points vérifiés dans le code du dépôt avant de rédiger ce plan :
- **`Cargo.toml`** : une seule crate, `factorio-mod-manager` 0.1.9, en édition 2024.
- **CI**. Dans `.github/workflows/ci.yml`, les étapes s'enchaînent ainsi :
  1. `cargo test --locked` ;
  2. puis `cargo build --release --locked`, à la racine ;
  3. enfin l'envoi de `target/release/FactorioModManager*`.
- **Release**. Dans `release.yml` :
  - la vérification de version fait `grep -m1 '^version' Cargo.toml` ;
  - l'étape Build fait `cargo build --release --locked $TARGET_ARG`, à la racine ;
  - l'empaquetage fait `cargo packager --release`, à la racine aussi ;
  - la cible macOS x64 est compilée en croisé depuis un runner ARM.
- **`src/savefile.rs`** :
  - les lignes 36-38 choisissent `level-init.dat` en priorité ;
  - la ligne 90 saute le CRC (`r.skip(4)?`) ;
  - le champ `mods` est un `Vec<(String, Version)>`.
- **`src/version.rs:7`** : `Version(u32,u32,u32)`. Le `FromStr` accepte une version à 1 ou 2 composantes, et des valeurs au-delà de 65535.
- **`src/sync.rs:214-246`** : `build_profile` saute un fichier si `dst.exists()`. Il prend un `Index` issu de `Store::scan`. Il range les mods absents dans `missing`, mais écrit quand même `mod-list.json`. Il ne copie `mod-settings.dat` que si le fichier est fourni.
- **`src/store.rs`** :
  - lignes 69-112 : `read_zip` lit `info.json` et `thumbnail.png` sans limite de taille ;
  - lignes 159-176 : `scan` ne descend que d'un niveau.
- **`src/transfer.rs:100-127`** : `import` lit `manifest.json` et `mod-settings.dat` sans limite.
- **`src/portal.rs`** :
  - lignes 336-342 : le token passe dans la query de l'URL ;
  - la vérification SHA1 est sautée quand `sha1` est vide.
- **`src/server.rs`** :
  - lignes 86-95 : `GameDetails` n'a ni `tags` ni `description` ;
  - lignes 114-128 : `get-games` exige les identifiants du joueur.

**Plateformes.** Le serveur tourne **uniquement** sous Linux, en service systemd ou en conteneur Docker. Il n'y a **aucun support Windows natif**, car Factorio ne publie pas de headless officiel pour Windows.
- Les utilisateurs Windows lancent l'image Docker avec Docker Desktop (backend WSL2).
- Côté code, le serveur est isolé derrière `#[cfg(unix)]` pour que l'IDE et `cargo check` continuent de marcher sur le poste de dev Windows. Ce n'est pas une cible supportée.
- L'application de bureau reste multiplateforme (Windows, Linux, macOS).

**Repères.** Les critiques intégrées sont citées entre crochets : F = faisabilité, C = complétude, S = sécurité. Celles qui ne sont pas retenues sont listées dans la section finale « Critiques écartées ».

---

## 1. Vue d'ensemble

### 1.1 Composants

```
                         +-------------------------------------------+
 Navigateur admin  ----> | écouteur ADMIN 127.0.0.1:8080 (ou 443 TLS) |
 (Svelte, FR/EN)         |   /api/v1, interface web, + routes publiques|
 via proxy / TLS / local |                                           |
                         |  fmm-server (Linux / Docker)              |---- RCON 127.0.0.1:<port aléatoire> ----+
 Joueurs / app bureau -> | écouteur PUBLIC 0.0.0.0:<port jeu>/TCP     |---- stdin/stdout ------------------+   |
                         |   /.well-known, /api/public, /join, 308    |                                    |   |
                         |  axum + SQLite + rust-embed                |                         factorio headless
                         |  acteur superviseur / jobs / planificateur |                  (1 seule partie active, Landlock)
                         +-------------------------------------------+
 App de bureau (Slint) : portail mods.factorio.com = source principale (SHA1 vérifié)
   + manifeste signé ed25519 du manager, zips de secours, fmm://join (avec confirmation)
```

### 1.2 Workspace Cargo

```
Cargo.toml                 [workspace] members = ["crates/*", "xtask"], resolver = "3"
                           default-members = ["crates/fmm-core", "crates/fmm-api", "crates/fmm-desktop"]   [F4]
                           [workspace.package] version = "0.2.0", edition = "2024"
                           [workspace.dependencies] serde, serde_json, anyhow, thiserror, zip, flate2,
                           sha1, sha2, reqwest, url, chrono, log, tokio, axum, ed25519-dalek...
crates/fmm-core/           lib synchrone, sans UI : modèle, portail, saves, store, modpacks, ops, validation de manifeste
crates/fmm-api/            lib : DTO serde partagés serveur/bureau/web (+ feature "ts" -> ts-rs)
crates/fmm-desktop/        bin FactorioModManager (Slint), build.rs, ui/, metadata.packager
crates/fmm-server/         bin fmm-server (axum). Code système sous #[cfg(unix)] ; sous Windows, il compile en stub
                           qui affiche « plateforme non supportée : utilisez Docker »
crates/fake-factorio/      bin de test (Linux) : journaux réalistes, RCON, SIGINT -> écriture de save
web/                       Svelte (SvelteKit adapter-static), build -> web/build embarqué
deploy/                    Dockerfile, .dockerignore, compose.yaml, fmm-server.service, exemples Caddy/nginx, docs
tools/spike/               script de vérification sur un vrai headless (étape 0)
xtask/                     cargo xtask dist : build web puis serveur
```

- **`default-members`** : `cargo build` et `cargo test` lancés à la racine (CI, RustRover sous Windows) ne compilent pas le serveur [F4].
- **`fmm-api` reste une crate séparée.** Elle ne dépend que de serde et de `ts-rs`, ce qui permet de générer `web/src/lib/api/types.ts`. Le bureau la lit pour les manifestes, sans dépendre du serveur.
- **Boucle de dev du serveur.** Le développement se fait sous Windows, mais les tests du serveur ne tournent que sous Linux. On passe donc par WSL2 ou par un conteneur de dev (`deploy/devcontainer`). Les tests `fake-factorio` et e2e ne tournent que sous Linux. C'est documenté dans `CONTRIBUTING.md` [F4].

### 1.3 Déplacement des fichiers

| Origine | Destination | Changements |
|---|---|---|
| `version.rs`, `changelog.rs` | `fmm-core/src/` | Ajouter `Version::parse_strict`, qui exige 3 composantes ≤ 65535. `DepKind::label` passe côté présentation. |
| `savefile.rs` | `fmm-core` | Lire `level.dat0` en premier. Garder le CRC (`SaveMod{name,version,crc}`). Lire aussi les réglages startup, stockés juste après la liste des mods. `level.dat0` est un seul flux zlib de 1 Mio décompressé au plus, et l'en-tête y tient. La carte continue dans `level.dat1…N` : pour aller plus loin, trier par N, pas par l'ordre du zip (spike). Lecture bornée à 8 entrées et 8 Mio [S28]. Valider les noms de mod (§9). Version minimale du serveur : 2.0 (`save.unsupported_version` en dessous) [C-P1-11]. |
| `store.rs` | `fmm-core` | Index SHA1 persistant (`.index.json` : sha1, taille, mtime, **origine**, manager). Variantes par hash, avec un **scan explicite** de `<nom>/variants/<sha1>/` [F7]. Lectures bornées. `small_png` derrière la feature `icons`. |
| `sync.rs` | `fmm-core` | `build_profile` est refactorisé. Il prend une liste `(file_name, source_path, sha1, size)` au lieu d'un `Index`, ce qui sert aux deux dispositions (dépôt du bureau, blobs du serveur) [F7]. Les écarts de hash donnent lieu à un remplacement. Il échoue si `missing` n'est pas vide (aucun `mod-list.json` écrit) [S1]. Il supprime `mod-settings.dat` en l'absence de réglages, et le copie toujours au lieu de le lier [S37]. Il construit dans `mods.tmp/`, puis fait un `rename` atomique. |
| `portal.rs` | `fmm-core` | `log` remplace `journal`. 404 typé. Détection des mods absents de `namelist`. Champs `license` et `deprecated`. Trait `ModSource`. `err.without_url()` partout, et un type `Redacted` pour les URL signées [S18]. |
| `modpack.rs`, `transfer.rs`, `check.rs` | `fmm-core` | `write_atomic` passe dans `util`. Libellés structurés. `State::load` renvoie une erreur au lieu de repartir de zéro. `Manifest` gagne des champs optionnels, toujours en format 1. `transfer::import` est borné : manifeste 1 Mio, `mod-settings.dat` 16 Mio, plafond total et nombre d'entrées pour `mods/` [S28]. |
| `server.rs` | `fmm-core/src/game_query.rs` | Garder le CRC. `GameDetails` gagne `tags` et `description`. |
| `factorio.rs` | Partie installation vers `fmm-core/src/install.rs` : `data_dir`, `detect_version`, `builtin_mods`, `ModList`, `split_zip_name`, `log_version`, `parse_log_header`. Partie bureau vers `fmm-desktop/src/factorio_desktop.rs` : `default_user_dir`, `detect_exe`, `read_credentials`, `launch` (avec `--mp-connect`). | |
| `journal.rs` | Façade `log`. Le bureau garde un logger fichier (`journal.log`). | |
| `config.rs` | `write_atomic` passe dans `fmm-core::util`. `Paths` et `Config` restent dans le bureau. | |
| `app.rs` (logique) | `fmm-core/src/ops/{deps,updates,download,fetch,diff}.rs` | Voir le §7 et l'étape 7 du §10. |
| `main.rs`, `app.rs`, `instance.rs`, `updater.rs`, `ui/`, `build.rs` | `fmm-desktop` | Pendant la transition, `pub use fmm_core::x;` remplace `mod x;`. |

### 1.4 Nouveaux modules de `fmm-core`

**`util.rs`**
- `write_atomic`, `sanitize`, `urlencode`, `new_id() -> Ulid` (crate `ulid`), `parallel_map` ;
- `read_bounded(r, max) -> Result<Vec<u8>>` ;
- `zip_open_bounded(path, max_entries)`, qui lit le nombre d'entrées dans l'EOCD **avant** `ZipArchive::new` [S28].

**`validate.rs`**
- `mod_name` : `^[A-Za-z0-9][A-Za-z0-9_\- .]{0,99}$`, ce qui exclut `.` et `..` ;
- `player_name` : `^[A-Za-z0-9_.-]{1,60}$` ;
- `slug` : `^[a-z0-9-]{1,64}$`.

Ces règles s'appliquent côté serveur et côté client [S4, S5].

**`net.rs`**
```rust
pub fn download_verified(client: &Client, url: &str, auth: Option<(&str,&str)>,
    expected_sha1: &str /* OBLIGATOIRE */, max_size: u64, dest: &Path,
    progress: &dyn Fn(u64, Option<u64>)) -> Result<()>
```
La fonction coupe le transfert au-delà de `max_size`. Le fichier est écrit en `.part`, puis renommé une fois le SHA1 vérifié [S4].

**`ops/`**
- `deps.rs` : `required_closure`, `build_plan -> DepPlan` (données seulement, sans texte). Exclut les fichiers d'origine `patched` ou `manager` sauf pour le pack qui les référence par SHA1 [C-P0-10, S31].
- `updates.rs` : `compute(index, portal, target_factorio, exclude: &dyn Fn(&ModRef)->bool) -> Vec<UpdateCandidate>`. Même exclusion.
- `download.rs` : `DownloadQueue { jobs: Vec<DlJob{name, version, source: Source, sha1, size}> }`, avec `run(par=4, on_progress)`.
- `fetch.rs` : `prepare(manifest, portal, config) -> FetchPlan { verified, conflict, unverifiable, nearest, missing }`. La classification est faite **par le client** (§7) [S4].
- `diff.rs` : `diff_mods(a, b) -> ModsDiff { added, removed, changed{from,to}, sha1_changed, crc_changed, settings_changed, builtins_changed }` [S8].

**`portal.rs`, `catalog.rs` et `patch.rs`**
```rust
pub trait ModSource: Send + Sync {
    fn full(&self, name: &str) -> Result<PortalLookup>; // Found(ModFull) | NotFound | Deprecated(ModFull)
    fn download(&self, rel: &Release, dest: &Path, cb: &dyn Fn(u64,Option<u64>)) -> Result<PathBuf>;
}
pub trait VersionCatalog {      // portail, mod_files du serveur, manager, dépôt local du bureau
    fn versions(&self, name: &str) -> Result<Vec<CatalogEntry /*version, factorio_version, sha1?, source*/>>;
}
pub fn nearest_candidate(name: &str, wanted: Version, branch: &str,
    sources: &[&dyn VersionCatalog]) -> Option<(CatalogEntry, Distance)>;   // [C-P0-1]
```
`fmm_core::patch::reversion(zip_in, name, v') -> zip_out` (§3.6).

**Règle de la version voisine** [C-P0-1]
- **Candidats** : les versions compatibles avec la branche visée, hors version demandée, prises dans **toutes** les sources. Ainsi, un mod supprimé du portail (404) peut quand même avoir un voisin dans `mod_files` ou chez le manager.
- **Tri** : `(major != w.major, minor != w.minor, |minor - w.minor|, |patch - w.patch|, version plus récente d'abord, source portail d'abord)`.
- La version voisine n'est **jamais appliquée seule**. Elle est proposée avec l'avertissement « contenu Lua différent : le CRC ne correspondra pas ».

**Erreurs.** `fmm_core::Error` (thiserror) porte un `code() -> &'static str` et des paramètres. Le texte FR/EN est produit par le bureau (FR), par le front web (FR/EN) et par les gabarits serveur pour Discord et la page `/join` (§6).

### 1.5 Build, CI et release

**`ci.yml`**
- **Job `desktop`** (Windows, macOS, Ubuntu avec les dépendances Slint) :
  - `cargo test --locked` puis `cargo build --release --locked -p fmm-desktop` ;
  - l'artefact ne change pas (`target/release/FactorioModManager*`) [F4] ;
  - sous Windows, en plus : `cargo check --workspace` pour vérifier que les stubs `cfg(unix)` compilent.
- **Job `server`** (Ubuntu, sans les dépendances Slint) [C-P1-18] :
  - `SQLX_OFFLINE=true cargo test -p fmm-server -p fake-factorio --locked` ;
  - `cargo sqlx prepare --check` ;
  - test de migration des bases témoins de chaque version publiée [S10] ;
  - envoie les binaires `fmm-server` et `fake-factorio` en artefacts.
- **Job `web`** : `npm ci && npm run check && npm run build`. Le job Playwright récupère les artefacts du job `server` [C-P1-18].
- **Types** : vérifier que `types.ts` est à jour (générer, puis `git diff --exit-code`).
- **Audits** : `cargo deny check` et `cargo audit`. Le `deny.toml` autorise explicitement la licence de Slint (`GPL-3.0-only OR LicenseRef-Slint-…`). `npm audit --omit=dev`.
- **`rust-embed` sans build web** : le serveur compile même sans `web/build`. On utilise `#[allow_missing = true]` (à vérifier selon la version de rust-embed). À défaut, un `build.rs` crée un `web/build` vide. Le handler sert alors la page de remplacement [F12, C-P1-18].
- **Job e2e nocturne** (`schedule`) : vrai headless 2.0 et 2.1, avec le `.tar.xz` en cache (`actions/cache`, clé = version).

**`release.yml`**
- La version se lit avec `cargo metadata --no-deps --format-version 1 | jq -r '.packages[]|select(.name=="fmm-desktop").version'`. Le `grep` ne fonctionne plus avec `[workspace.package]`.
- Étape Build : `cargo build --release --locked -p fmm-desktop $TARGET_ARG` [F4].
- Empaquetage : `cargo packager -p fmm-desktop --release --formats … $TARGET_ARG`. Les chemins `icons` deviennent relatifs à la crate.
- **Nouveau job `server`** :
  - binaires natifs sur `ubuntu-22.04` (x86_64) et `ubuntu-22.04-arm` (aarch64), cibles `*-unknown-linux-musl`. Le binaire est statique et tourne aussi sur Debian 11 [C-P2-6] ;
  - produit `fmm-server-<v>-linux-<arch>.tar.gz` (binaire, unit systemd, config d'exemple, `install.sh`) et un `.deb` (cargo-deb) ;
  - **images Docker construites nativement sur chaque architecture**, poussées par digest, puis manifeste assemblé avec `docker buildx imagetools create`. Pas de QEMU [F13] ;
  - étiquettes `:<v>`, `:<major.minor>` et `:latest`. Permissions `packages: write` [C-P1-18].
- Un seul tag `vX.Y.Z` publie le bureau et le serveur. L'updater du bureau ne retient que `-setup.exe`, `.dmg` ou `.appimage` : les assets du serveur ne le gênent pas.

---

## 2. Modèle de données serveur et stockage

### 2.1 SQLite

**Choix : SQLite via `sqlx`** (features `sqlite`, `runtime-tokio`, `migrate`).

**Pourquoi** :
- les données sont relationnelles (saves, packs, révisions, fichiers, comptes, sessions, audit) ;
- il faut des transactions ;
- plusieurs admins sont connectés en même temps ;
- un fichier JSON reproduirait le défaut de `State::load`.

**Réglages à l'ouverture** [S25]
- `journal_mode=WAL`, `foreign_keys=ON`, `busy_timeout=5000` ;
- `BEGIN IMMEDIATE` pour toute transaction qui lit puis écrit : pack + révision + audit, setup initial, consommation d'un jeton d'aperçu ;
- la progression des jobs reste en mémoire. Seuls les changements de statut sont écrits en base.

**Migrations** (`sqlx::migrate!()`, embarquées) [S10]
1. Si des migrations sont en attente, on fait d'abord `VACUUM INTO backups/db/pre-migrate-<from>-<to>.db`.
2. Si la base est **plus récente** que le binaire, le démarrage est refusé, avec un message et la commande de restauration.
3. Une migration publiée n'est jamais modifiée (sqlx vérifie sa somme de contrôle).
4. Le fichier `data_dir/LAYOUT_VERSION` versionne l'arborescence. Il est vérifié au démarrage.

Les **gros fichiers restent sur disque**, adressés par contenu : zips de mods, saves, `mod-settings.dat`. Sauvegarde de la base : `VACUUM INTO 'backups/db/fmm-<ts>.db'` chaque nuit, avec rotation sur 7 copies.

### 2.2 Schéma (`crates/fmm-server/migrations/0001_init.sql`)

```sql
CREATE TABLE accounts (id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('owner','admin','operator','viewer')),
  locale TEXT NOT NULL DEFAULT 'fr', disabled INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, password_changed_at TEXT NOT NULL);
CREATE TABLE sessions (token_hash BLOB PRIMARY KEY, account_id INTEGER NOT NULL REFERENCES accounts ON DELETE CASCADE,
  created_at TEXT, expires_at TEXT, last_seen TEXT, ip TEXT, user_agent TEXT);
CREATE TABLE audit_log (id INTEGER PRIMARY KEY, at TEXT NOT NULL, account_id INTEGER, ip TEXT,
  action TEXT NOT NULL /*catalogue fermé fmm_api::AuditAction*/, target_kind TEXT, target_id TEXT, details TEXT /*json*/);
CREATE INDEX audit_at ON audit_log(at);
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL /*json*/);
CREATE TABLE secrets (name TEXT PRIMARY KEY, nonce BLOB NOT NULL, ciphertext BLOB NOT NULL, updated_at TEXT);
CREATE TABLE preview_nonces (nonce BLOB PRIMARY KEY, expires_at TEXT NOT NULL, used_at TEXT);

CREATE TABLE headless_installs (id INTEGER PRIMARY KEY, branch TEXT NOT NULL /*'2.0'*/, version TEXT NOT NULL,
  channel TEXT NOT NULL CHECK(channel IN ('stable','experimental')), arch TEXT NOT NULL,
  dir TEXT NOT NULL, exe_path TEXT NOT NULL /*bin/*/factorio trouvé après extraction*/,      -- [F2]
  sha256 TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('downloading','ready','retired')),
  builtins TEXT NOT NULL /*json: data/*/info.json hors core*/, installed_at TEXT, UNIQUE(branch, version, arch));
CREATE TABLE branches (branch TEXT PRIMARY KEY, current_install INTEGER REFERENCES headless_installs,
  pending_install INTEGER REFERENCES headless_installs, pinned_version TEXT,                 -- [C-P1-12]
  channel TEXT NOT NULL DEFAULT 'stable');

CREATE TABLE mod_files (sha1 TEXT PRIMARY KEY, name TEXT NOT NULL, version TEXT NOT NULL, size INTEGER NOT NULL,
  origin TEXT NOT NULL CHECK(origin IN ('portal','upload','patched')),
  patched_from TEXT, patch_note TEXT, portal_sha1 TEXT /*sha1 de la même version sur le portail, si connue*/,
  portal_status TEXT NOT NULL DEFAULT 'unknown'
    CHECK(portal_status IN ('unknown','available','version_deleted','mod_deleted','deprecated')),  -- [C-P0-8, F9]
  portal_checked_at TEXT,
  factorio_version TEXT, info_json TEXT, license_id TEXT, license_title TEXT, redistributable INTEGER,
  serve_public INTEGER NOT NULL DEFAULT 1, license_ack_by INTEGER, license_ack_at TEXT,       -- [C-P0-15]
  added_at TEXT, added_by INTEGER);
CREATE INDEX mod_files_nv ON mod_files(name, version);
CREATE TABLE mod_crcs (sha1 TEXT NOT NULL REFERENCES mod_files, factorio_version TEXT NOT NULL,
  context TEXT NOT NULL /*sha1(settings_sha1 ou '' + DLC actifs triés) : jamais NULL*/,     -- [F3c] gardé par prudence : au spike, ni les réglages ni les DLC ne changent le CRC
  crc INTEGER NOT NULL, measured_at TEXT, PRIMARY KEY(sha1, factorio_version, context)) WITHOUT ROWID;
CREATE TABLE settings_files (sha1 TEXT PRIMARY KEY, size INTEGER, added_at TEXT); -- mod-settings.dat

CREATE TABLE packs (id TEXT PRIMARY KEY /*ulid*/, name TEXT NOT NULL, description TEXT,
  kind TEXT NOT NULL CHECK(kind IN ('frozen','shared')), branch TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1, created_at TEXT, updated_at TEXT);
CREATE TABLE pack_mods (pack_id TEXT REFERENCES packs ON DELETE CASCADE, name TEXT, version TEXT,
  sha1 TEXT REFERENCES mod_files /*NULL tant que non résolu*/, enabled INTEGER NOT NULL DEFAULT 1,
  pinned INTEGER NOT NULL DEFAULT 0,                                                          -- [C-P0-15]
  PRIMARY KEY(pack_id, name));
CREATE TABLE pack_revisions (pack_id TEXT, revision INTEGER, at TEXT, account_id INTEGER,
  snapshot TEXT NOT NULL /*json mods: name, version, sha1, enabled*/, comment TEXT, PRIMARY KEY(pack_id, revision));

CREATE TABLE saves (id TEXT PRIMARY KEY /*ulid*/, slug TEXT NOT NULL UNIQUE /*immuable*/, name TEXT NOT NULL,
  branch TEXT NOT NULL, game_version TEXT NOT NULL /*relue à chaque arrêt*/, pack_id TEXT NOT NULL REFERENCES packs,
  settings_sha1 TEXT REFERENCES settings_files,                                                -- pas de colonne public : seule la partie en cours est distribuée
  server_settings_override TEXT /*json*/,                                                     -- [C-P1-14]
  status TEXT NOT NULL CHECK(status IN ('analyzing','needs_mods','ready','migrating','error')),
  file_sha256 TEXT, created_at TEXT, last_started TEXT, size INTEGER);
CREATE TABLE save_builtins (save_id TEXT REFERENCES saves ON DELETE CASCADE, name TEXT, enabled INTEGER NOT NULL,
  PRIMARY KEY(save_id, name));                                     -- DLC PAR SAVE, conforme au CdC [C-P0-3]
CREATE TABLE save_header_mods (save_id TEXT REFERENCES saves ON DELETE CASCADE, name TEXT, version TEXT,
  crc INTEGER, PRIMARY KEY(save_id, name));                        -- en-tête lu au dernier arrêt ou à l'upload
CREATE TABLE save_resolutions (save_id TEXT REFERENCES saves ON DELETE CASCADE, name TEXT, wanted_version TEXT,
  wanted_crc INTEGER, status TEXT NOT NULL CHECK(status IN ('found','downloading','mod_deleted','version_deleted',
  'hash_mismatch','nearest_proposed','crc_mismatch','provided','removed','accepted')),
  proposed_version TEXT, proposed_source TEXT, sha1 TEXT, PRIMARY KEY(save_id, name));       -- [C-P0-15]
CREATE TABLE save_last_run (save_id TEXT PRIMARY KEY REFERENCES saves ON DELETE CASCADE, at TEXT NOT NULL,
  install_id INTEGER NOT NULL, settings_sha1 TEXT, builtins TEXT NOT NULL /*json*/,
  mods TEXT NOT NULL /*json: name, version, sha1, crc*/, loaded_file TEXT NOT NULL);         -- [S3, S8, S12]
CREATE TABLE instance (singleton INTEGER PRIMARY KEY CHECK(singleton=1), active_save TEXT REFERENCES saves,
  desired_state TEXT /*running|stopped*/, generation INTEGER NOT NULL DEFAULT 0,             -- [S11]
  pid INTEGER, pid_starttime INTEGER, last_exit_code INTEGER, last_started TEXT);            -- [S13]

CREATE TABLE player_lists (kind TEXT CHECK(kind IN ('admin','whitelist','ban')), username TEXT COLLATE NOCASE,
  reason TEXT, added_at TEXT, added_by INTEGER, PRIMARY KEY(kind, username));
CREATE TABLE player_sessions (id INTEGER PRIMARY KEY, save_id TEXT, username TEXT, joined_at TEXT, left_at TEXT);

CREATE TABLE backups (id TEXT PRIMARY KEY, save_id TEXT REFERENCES saves ON DELETE SET NULL, file TEXT NOT NULL,
  reason TEXT NOT NULL CHECK(reason IN ('scheduled','manual','pre_mods','pre_headless','pre_migration','pre_replace','pre_restore')),
  size INTEGER, sha256 TEXT, game_version TEXT, branch TEXT, install_version TEXT,
  pack_id TEXT, pack_revision INTEGER, settings_sha1 TEXT, builtins TEXT /*json*/,
  mods_snapshot TEXT NOT NULL /*json name,version,sha1*/, header TEXT /*json*/,              -- [F5, C-P0-12, S8]
  pinned INTEGER NOT NULL DEFAULT 0, created_at TEXT);
CREATE TABLE jobs (id TEXT PRIMARY KEY, kind TEXT, status TEXT /*queued|running|done|failed|interrupted|cancelled*/,
  account_id INTEGER, started_at TEXT, finished_at TEXT, result TEXT, error_code TEXT, error_params TEXT);
CREATE TABLE update_proposals (id INTEGER PRIMARY KEY, created_at TEXT, pack_id TEXT, name TEXT,
  from_version TEXT, to_version TEXT, important INTEGER, new_deps TEXT,
  status TEXT /*open|applied|dismissed|obsolete*/, UNIQUE(pack_id, name, to_version));       -- [C-P2-3]
CREATE TABLE metrics_minute (at TEXT PRIMARY KEY, cpu REAL, ram INTEGER, ups REAL, players INTEGER, disk_free INTEGER);
```

**Choix de modélisation**
- **Packs figés ou partagés**
  - Un upload crée un pack `frozen` qui appartient à la save.
  - `POST /packs/{id}/share` le passe en `shared`.
  - `POST /saves/{id}/detach-pack` copie un pack partagé en pack figé ; sur un pack déjà figé, l'appel ne fait rien.
  - Les saves touchées par un changement : `SELECT … FROM saves WHERE pack_id = ?`.
  - `PUT /saves/{id}/pack` est refusé si `packs.branch != saves.branch`. Un pack figé devenu orphelin est supprimé, mais ses révisions restent tant qu'un backup y fait référence [C-P1-2].
- **DLC par save** [C-P0-3]. `save_builtins` porte l'activation des DLC, conformément au CdC. Le pack ne les porte pas. `modpack::issues` s'évalue sur le couple (pack, DLC de la save) : deux saves qui partagent un pack peuvent avoir des DLC différents.
- **`mod-settings.dat` par save** : `saves.settings_sha1`, fichier dans `store/settings/<sha1>.dat`.
- **Révisions** : la révision d'un pack augmente à tout changement de (version, sha1, enabled) d'une entrée dès que la save liée est `ready`. Pendant l'analyse initiale, la rev 1 se complète [S8].
- **Mods patchés** : `origin = 'patched'`, `patched_from = '1.2.3'`, version `1.2.65000+k`.
  - Ils sont exclus des propositions automatiques.
  - Une version du portail plus récente que `patched_from` est signalée comme « remplacerait le patch ».
- **Hashes** :
  - le SHA1 du zip identifie le fichier ;
  - le CRC (`mod_crcs`) est mesuré par le headless pour un triplet (fichier, version du jeu, contexte) ;
  - le CRC de la save est dans `save_header_mods` ;
  - l'état réellement lancé est dans `save_last_run`.
- **Identifiants** : ULID partout.

### 2.3 Arborescence des données

Le dossier vaut `/var/lib/fmm-server` sous systemd et `/data` sous Docker. **Tout doit être sur un seul système de fichiers** (liens physiques), à l'exception du dossier des sauvegardes supplémentaires, qui peut être monté à part avec `FMM_BACKUP_DIR` [S38].

```
LAYOUT_VERSION
fmm.db  fmm.db-wal  fmm.db-shm
secret.key                      (0600, 32 octets ; ou FMM_SECRET_KEY_FILE)
manifest.key                    (0600, clé ed25519 de signature des manifestes)
config.toml                     (ou /etc/fmm-server/config.toml)
acme/                           (cache rustls-acme)
cache/portal_index.json
run/factorio.pid                (pid + starttime + exe)
game/server-id.json             (partagé par toutes les saves : --server-id) [F15]
headless/<version>-<arch>/factorio/{bin/<x64|arm64>/factorio,data/...}   (chmod -R a-w après installation) [S7]
headless/downloads/             (.tar.xz temporaires)
store/blobs/<aa>/<sha1>.zip     (zips de mods adressés par contenu, 0444) [S7]
store/settings/<sha1>.dat
store/incoming/                 (réception HTTP uniquement ; déplacé avant analyse) [S9]
saves/<save_id>/                (write-data de l'instance de CETTE save)
  config/config.ini             (read-data=<headless>/data, write-data=saves/<save_id>)
  mods/                         (reconstruit via mods.tmp/ + rename : liens vers blobs, mod-list.json, copie de mod-settings.dat)
  saves/main.zip + _autosave*.zip   (nom fixe : renommer la save ne change aucun chemin) [S2]
  .snap/                        (lien physique instantané pour les sauvegardes à chaud) [S17]
  server-settings.json (0600) server-adminlist.json server-whitelist.json server-banlist.json (+ .base)
  console.log factorio-current.log server.log script-output/
backups/<save_id>/<ts>_<kind>.zip        (manuelles, planifiées, pre_* ; ou $FMM_BACKUP_DIR/…)
backups/db/
check/<job_id>/                 (instances jetables : --create, --dump-data, --sync-mods)
tmp/
```

Une instance par save évite de déplacer des fichiers quand on change de save active, et chaque save garde ses autosaves. La règle « une seule partie active » est imposée par l'acteur superviseur.

### 2.4 Références et ramasse-miettes [C-P0-13, S8]

- **Blobs.** Un blob est référencé s'il apparaît :
  - dans `pack_mods` ;
  - dans un `pack_revisions.snapshot` ;
  - dans `save_last_run.mods` ;
  - dans le `mods_snapshot` d'un backup conservé.

  Le nettoyage se fait par marquage puis balayage, sous le verrou du dépôt, avec un délai de grâce de 24 h. `DELETE /mods/{sha1}` n'est possible que pour un blob non référencé.
- **Installations headless.**
  - Une installation `retired` n'est supprimée que si aucune save ni aucun backup épinglé n'en a besoin.
  - Sinon, une restauration retélécharge la version exacte (`get-download/<ver>`, SHA-256 obligatoire).

---

## 3. Flux détaillés

### 3.0 Modèle d'exécution [S11]

L'**acteur superviseur** est le seul à toucher l'instance. Il n'y a pas de mutex en parallèle.

- **File de commandes.** Toute opération qui touche l'instance devient un job, qui envoie des commandes à l'acteur.
- **Réponses HTTP.** L'API répond `202 {job_id}`, ou `409 instance.busy {job_id en cours}`.
- **Téléchargements.** Mods et headless sont téléchargés **avant** d'entrer dans la file. On ne tient jamais l'instance pendant un téléchargement.
- **Redémarrage automatique.** `instance.desired_state` porte un compteur `generation`, incrémenté à chaque action admin. Le redémarrage automatique n'a lieu que si `desired_state=running` **et** si la génération n'a pas changé.
- **Tâches planifiées.** Sauvegardes planifiées, bascule de headless « quand vide » et vérifications passent leur tour si l'instance est occupée.
- **Progression.** Chaque job publie sa progression sur le bus d'événements (SSE `jobs`).

### 3.1 Upload d'une save (`saves::upload`)

1. **Réception.** Multipart en flux vers `store/incoming/<ulid>.zip`, plafonné à `max_save_bytes` (1 Gio par défaut). Le SHA256 est calculé pendant la réception.
   - Un `mod-settings.dat` peut être joint (64 Mio au plus).
   - Si une save a déjà le même SHA256, on le signale.
   - Le fichier est ensuite **déplacé vers `saves/<id>/saves/main.zip` avant l'analyse** [S9].
   - Le slug, dérivé du nom et rendu unique, est **immuable**.
   - Rien n'est exposé publiquement : seule la partie **en cours d'exécution** est distribuée (§4.4).
2. **Lecture de l'en-tête** (`fmm_core::savefile::read`, corrigé) :
   - `level.dat0` en priorité, puis `level-init.dat` (qui garde l'état de la création de la partie : versions possiblement périmées) ;
   - on obtient `game_version`, puis `[(name, version, crc)]`, puis les réglages startup ;
   - si la version est antérieure à 2.0 : `save.unsupported_version` ;
   - le reste de la save n'est jamais extrait.
3. **Installation du headless** [F1, C-P0-4, S26]. La branche vaut `major.minor` de `game_version`.
   - Si aucune installation de la branche n'a une version **≥ `game_version`** :
     - si la version exacte existe dans `sha256sums` (stable ou expérimentale), on lance un sous-job « installer X.Y.Z » ;
     - le passage au canal expérimental demande une confirmation, avec un avertissement : les joueurs doivent avoir la même version ;
     - sinon, erreur `save.newer_than_headless`.
   - Sur un hôte arm64 avec une branche < 2.1 : erreur `headless.arm64_unavailable`.
4. **DLC.** Les mods intégrés viennent de `headless_installs.builtins`. Ceux présents dans l'en-tête sont activés dans `save_builtins`, les autres désactivés.
5. **Résolution de chaque mod non intégré**, enregistrée dans `save_resolutions` :
   1. Si `mod_files` contient (name, version) avec un **SHA1 égal à celui du portail** (ou `origin='upload'` déjà associé à cette save), on le réutilise. Pas de comparaison de CRC à ce stade : aucun CRC n'a encore été mesuré [F3a, C-P0-7].
   2. Sinon on interroge `portal.full(name)` :
      - **404** : `mod_deleted` ;
      - **version absente** : `version_deleted` ;
      - **version présente** : téléchargement (`download_verified` avec le SHA1 du portail, `origin='portal'`, `portal_status='available'`).
   3. Pour `mod_deleted` et `version_deleted`, on calcule `nearest_candidate`. La proposition est enregistrée (`nearest_proposed`), **pas appliquée**.
6. **Pack figé `rev 1`** avec les versions exactes. `pack_mods.sha1` reste NULL tant que le fichier n'est pas là. La save passe en `needs_mods`, ou en `ready` si tout est résolu et mesuré.
7. **Écran d'analyse.** Pour chaque mod non résolu, l'admin choisit :
   - (a) accepter la version voisine ;
   - (b) envoyer le zip à la main (`POST /mods/upload`, qui s'associe s'il porte le même nom et la même version, voir §3.6 pour le cas d'un hash différent) ;
   - (c) retirer le mod, avec l'avertissement « perte des entités ».
8. **Vérification de la closure.** `modpack::issues` sur (pack, DLC de la save) : dépendances requises, DLC requis désactivés.
9. **Mesure des CRC** [C-P0-7, F3]. Une fois tous les fichiers présents, le job `measure_crc` mesure les CRC :
   - instance jetable dans `check/<job>/` (une seule à la fois, contrôle de la mémoire libre, `oom_score_adj=+1000`) [S22] ;
   - lancement de `--create check/<job>/tmp.zip` avec le `mods/` construit. `--dump-data` marche aussi (spike : ~3 s), mais écrit ~30 Mo dans `script-output/`, à supprimer ;
   - lecture des lignes `Checksum of X: N` vers `mod_crcs`. Elles ne sortent que sur stdout.

   Un écart avec le CRC de l'en-tête met le mod en `crc_mismatch`. Le message est « contenu Lua des étapes settings/data différent de celui de la dernière partie » [F3b]. Le spike montre que seuls `settings*.lua` et `data*.lua` changent le CRC : ni `control.lua`, ni la locale, ni la version d'`info.json`, ni les réglages startup, ni les DLC. Les réglages startup se comparent donc à part (étape 10). L'admin peut :
   - fournir le zip d'origine ;
   - accepter l'écart (`accepted`).

   Le manifeste publie le CRC mesuré.
10. **Réglages startup.** Sans `mod-settings.dat`, on affiche l'avertissement « réglages startup par défaut : risque de divergence ». Deux sources, dans l'ordre :
    1. **le property tree de l'en-tête de `level.dat0`**, qui contient les réglages startup de la dernière partie (spike). On en tire un `mod-settings.dat` **proposé** à l'admin [F11]. Les réglages runtime-global ne sont pas dans l'en-tête : ils gardent leur valeur par défaut ;
    2. **en vérification croisée**, `--sync-mods <save>` dans `check/<job>/`, avec les mods déjà présents. Il recopie bien les réglages startup. Mais il sort avec le code 0 et « Mods synced » même quand un mod manque (il le désactive) ou n'a pas la bonne version : on ne se fie qu'au `mod-settings.dat` produit. Il interroge `mods.factorio.com` pour un mod absent.

    Dans les deux cas, rien n'est appliqué sans validation : on affiche un diff des réglages et on fait une sauvegarde `pre_mods` [S39].

### 3.2 Activation d'une save (une seule active)

1. `POST /saves/{id}/activate/preview` calcule :
   - `diff_mods(save_last_run ou en-tête, configuration cible)`, qui porte sur la version, le **SHA1**, les réglages et les DLC [S8] ;
   - l'installation headless qui sera utilisée (≥ `game_version`) ;
   - les fichiers manquants ;
   - les DLC actifs, avec l'avertissement « chaque joueur doit posséder Space Age ».

   L'appel renvoie un `preview_token` (§4.3) [S24].
2. `POST /saves/{id}/activate {preview_token, stop_delay_s, message}` renvoie 202 et crée un job :
   1. Le jeton est vérifié et consommé. Si l'état a changé : `409 preview.stale`.
   2. Si une partie tourne : message de chat assaini (§5.10), compte à rebours, arrêt propre (§5.3). On relit ensuite l'en-tête du **fichier réellement chargé** vers `save_header_mods`, et on met à jour `saves.game_version`.
   3. Si le diff n'est pas vide : sauvegarde `pre_mods` de la save cible, avec l'instantané complet (§5.5).
   4. On prépare `saves/<id>/` :
      - `config.ini` ;
      - `mods/` via `instance::build_mods_dir`, c'est-à-dire `build_profile` refactorisé :
        - liens physiques depuis les blobs ;
        - `mod-list.json` avec les DLC de la save ;
        - **copie** de `mod-settings.dat`, ou suppression s'il n'y en a pas ;
        - construction dans `mods.tmp/`, puis `rename` ;
      - `server-settings.json` (réglages globaux + surcharge de la save) ;
      - les trois listes de joueurs, et leur copie `.base` ;
      - suppression des `*.tmp.zip`.
   5. **Contrôle avant lancement** par le superviseur (§5.1), puis démarrage. On attend `Hosting game`, puis `Starting RCON interface` (RCON prêt), avec un timeout de 10 min.
   6. On lit les lignes `Checksum of X: N` vers `mod_crcs`. Un écart avec le CRC de l'en-tête n'est **pas bloquant** (c'est la comparaison client/serveur qui conditionne le join, et elle est garantie par le SHA1), mais il est signalé.
   7. On écrit `save_last_run` (installation, mods et SHA1, DLC, réglages, fichier chargé). `instance.active_save = id`, audit, Discord.
3. **Après une bascule de version du headless**, le tableau de bord et Discord annoncent : « nouvelle version X.Y.Z : les joueurs doivent mettre leur jeu à jour » [C-P0-5].

### 3.3 Migration vers la dernière branche

1. `migrate/preview {target_branch}`. Pour chaque mod, on cherche une release compatible avec la cible (`nearest_candidate` restreint aux versions ≥ actuelle). Résultat par mod :
   - `ok (vX)` ;
   - `none` : le mod sera retiré, avec un avertissement « perte d'entités » ;
   - `patched` : à re-patcher à la main.

   On ajoute les nouvelles dépendances (closure) et les DLC de la cible. La migration exige une installation de la cible, installée au besoin.
2. Après confirmation (jeton d'aperçu) :
   1. sauvegarde `pre_migration`, avec l'instantané complet : pack, révision, branche, version d'installation, réglages, DLC, en-tête ;
   2. nouveau pack figé (le pack partagé d'origine n'est pas modifié) ;
   3. téléchargements, puis mesure des CRC ;
   4. `saves.branch = cible`, statut `migrating` ;
   5. démarrage avec le headless cible. La migration est faite par le jeu. Ensuite `/server-save` par RCON, attente de `Saving finished` (la réponse RCON arrive avant la fin de l'écriture), lecture de l'en-tête, statut `ready`.

   La partie reste démarrée ou est arrêtée, au choix de l'admin. **En cas d'échec**, la sauvegarde `pre_migration` se restaure en un clic (§3.8). La restauration crée elle-même une sauvegarde `pre_restore` de l'état courant [C-P0-12].

### 3.4 Mise à jour de mods (alerte et sauvegarde de sécurité)

1. Sources des propositions : `update_proposals` (nuit), ou une sélection manuelle dans le pack.
2. `POST /packs/{id}/changes/preview {ops:[Set{name,version}|Add|Remove|Toggle|Pin]}` renvoie :
   - le changelog entre les deux versions, typé par `changelog::lines` ; `has_important` met le mod en évidence ;
   - les nouvelles dépendances requises et les conflits, évalués pour **chaque save touchée** avec ses DLC ;
   - les **mods retirés**, avec l'avertissement « perte d'entités ». Option : analyse des prototypes supprimés avec `--dump-data` avant et après dans `check/<job>/`, en comparant `data-raw-dump.json`. Le spike confirme que `--dump-data` marche en headless (~3 s, fichier de ~30 Mo) [F10] ;
   - les **saves touchées** (pack partagé), la licence des nouveaux fichiers, et l'avertissement « version jamais appliquée seule » pour les voisines.
3. Application :
   - transaction `BEGIN IMMEDIATE` : `pack_mods` + `revision+1` + `pack_revisions` + audit ;
   - sauvegarde `pre_mods` de la save active ;
   - les autres saves touchées reçoivent leur sauvegarde de sécurité à leur activation, puisque leur diff ne sera pas vide ;
   - la révision appliquée n'est publiée aux joueurs qu'après le redémarrage (§4.4) [S3] ;
   - redémarrage proposé : maintenant, quand le serveur est vide, ou à une heure donnée. Chaque redémarrage différé est un démarrage **voulu**, qui passe par le contrôle avant lancement.
4. Annulation : `POST /packs/{id}/revisions/{rev}/restore`, qui crée une nouvelle révision.

### 3.5 Nouvelle partie [C-P1-15]

- **Valeurs par défaut** : `GET /headless/{branch}/defaults` renvoie `map-gen-settings.example.json` et `map-settings.example.json` de l'installation visée.
- **Assistant** :
  - nom (le slug en est dérivé, unique et immuable) ;
  - branche et installation ;
  - pack (nouveau figé, ou partagé existant) ;
  - DLC de la save ;
  - `map-gen-settings` et `map-settings` (formulaire typé pré-rempli, avec un éditeur JSON brut validé côté serveur, 1 Mio au plus) ;
  - preset, seed ou chaîne d'échange ;
  - surcharge de `server-settings` pour cette save.
- **Job** : construction de `mods/`, contrôle avant lancement, puis `factorio --config … --mod-directory … --create saves/<id>/saves/main.zip --map-gen-settings f --map-settings f [--map-gen-seed N] [--preset P]`. Ensuite lecture de l'en-tête, mesure des CRC, statut `ready`, et activation si demandée.

### 3.6 Mods patchés et zips au hash différent [C-P0-2, F8, S4]

`POST /mods/upload` (multipart : zip, `patch`, `note`, `license_ack`). `info.json` est lu de façon bornée.

**Cas 1 : (name, version) existe sur le portail avec un autre SHA1 et `patch=false`.**

L'admin choisit entre deux options :
- **(a) Servir tel quel** :
  - `origin='upload'`, même version, `reason=hash_mismatch` ;
  - c'est le cas « hash différent » du CdC ;
  - recommandé quand le CRC mesuré correspond à celui de l'en-tête de la save : c'est le contenu avec lequel elle a été jouée ;
  - risque documenté : la synchronisation interne du jeu, si un joueur l'utilise à la place de l'app de bureau, retéléchargerait l'original. Le bureau dépose la variante par SHA1.
- **(b) En faire un mod patché**, re-versionné (cas 2). C'est recommandé si le zip a été modifié volontairement.

**Cas 2 : `patch=true`, ou option (b).**
1. On calcule `v' = major.minor.(65000+k)`, avec le premier `k` libre et `≤ 65535`.
2. `fmm_core::patch::reversion` réécrit le dossier racine `name_v/` en `name_v'/` et `info.json.version`, puis recompresse en deflate, avec les limites du §9.
3. Contrôles :
   - aucune dépendance stricte `X = v` dans le pack (sinon c'est bloquant) ;
   - `Version::parse_strict`.
4. Enregistrement : `origin='patched'`, `patched_from`, `note`. Remplacement dans le pack, avec un aperçu (§3.4).

**Dans les deux cas :**
- avertissement de licence (§9), avec `license_ack` ;
- côté joueur, **le même garde-fou** que pour un mod patché s'applique. La classification est faite par le client, sans lire `reason` (§7). Le réglage « Accepter les mods modifiés fournis par un serveur » est désactivé par défaut.

### 3.7 Vérification nocturne (proposition seulement)

`scheduler.rs` (`tokio-cron-scheduler`, ou une boucle `sleep_until`). L'heure est réglable : 04:00 par défaut, fuseau `TZ`. Une tâche passe son tour si l'instance est occupée.

1. Rafraîchir l'index du portail.
2. **Revalider le statut sur le portail** de chaque (name, version) référencé par une save publique, via `/full`, en distinguant 404, version absente et dépréciation [F9, C-P0-8].
   - Les changements de `portal_status` modifient le manifeste (`source=server` si `serve_public=1` et la licence le permet), puis déclenchent une notification Discord.
   - Si le secours est interdit, alerte « les joueurs ne pourront plus obtenir X ».
3. Pour chaque pack : `ops::updates::compute`, limité à la branche du pack, hors mods `pinned` et `patched`.
4. Insertion dans `update_proposals` (contrainte d'unicité) et résumé Discord. Les propositions dont le pack a changé passent en `obsolete`. **Aucune application automatique.**
5. Headless :
   - chercher la dernière patch de chaque branche installée sur son canal, hors branches épinglées ;
   - la télécharger (`pending_install`, SHA-256 obligatoire ; si `sha256sums` ne la contient pas encore, on réessaie plus tard [S29]) ;
   - bascule réglable : « au prochain démarrage voulu par un admin » (par défaut), ou « dès que le serveur est vide ». La bascule ne modifie aucun fichier de save (pas de sauvegarde `pre_headless`) et n'a **jamais** lieu lors d'un redémarrage automatique après crash [S12].
6. Sauvegardes planifiées de chaque save (§5.5), `VACUUM INTO`, purge des métriques, de l'audit (rétention réglable, 365 jours par défaut) et des `preview_nonces`.

### 3.8 Restauration d'une sauvegarde [C-P0-12, S8]

S'applique à une autosave native ou à une sauvegarde manuelle, planifiée ou de sécurité de la save (§5.5).

1. `POST /backups/{id}/restore/preview` renvoie le diff entre l'état courant et l'instantané de la sauvegarde : fichier, pack et révision, branche et version d'installation, réglages, DLC.
   - L'installation absente sera retéléchargée.
   - Une branche épinglée plus bas que la version de la save est refusée.
2. `POST /backups/{id}/restore {preview_token}` lance un job, qui exige la partie arrêtée si c'est la save active :
   1. sauvegarde `pre_restore` de l'état courant ;
   2. remise du fichier en `main.zip`, avec suppression des autosaves plus récentes (déplacées dans la sauvegarde `pre_restore`) ;
   3. remise de `saves.pack_id`, `branch`, `settings_sha1`, `save_builtins`. Si le pack est partagé et a changé depuis, la save est **détachée** vers un pack figé recréé à partir de l'instantané ;
   4. statut `ready`. Démarrage si demandé.

### 3.9 Reprise au démarrage du manager [C-P1-10, S9]

Avant d'ouvrir les écouteurs :
1. Migrations protégées (§2.1), puis contrôle de `LAYOUT_VERSION`.
2. Orphelin éventuel : lecture de `run/factorio.pid` (pid, starttime, exe). Si le processus correspond encore, **on attend sa sortie sans le signaler de nouveau**. Sinon, on supprime le fichier [S13].
3. Jobs `running` ou `queued` : passés en `interrupted`, avec le code `job.interrupted` et une proposition de relance.
4. Statuts intermédiaires :
   - `analyzing` → nouvelle analyse proposée ;
   - `migrating` → `error`, avec un lien vers la sauvegarde `pre_migration` ;
   - installations `downloading` → supprimées.
5. Nettoyage de `store/incoming/`, `check/`, `tmp/`, `mods.tmp/`, `*.tmp.zip` et `.snap/`.
6. Si `desired_state=running`, on relance la save active **à l'identique de `save_last_run`**, sur le fichier le plus récent valide (§5.1), après le contrôle avant lancement.

### 3.10 Remplacement et suppression d'une save [C-P1-1, S27]

- **`PUT /saves/{id}/file`** (multipart). La partie doit être arrêtée si la save est active.
  1. sauvegarde `pre_replace` ;
  2. nouvelle analyse (§3.1, étapes 2 à 10) ;
  3. diff avec le pack actuel ;
  4. l'admin confirme la mise à jour du pack figé, ou garde le pack.
- **`DELETE /saves/{id}`** :
  - refusé pour la save active ;
  - tout est supprimé avec la save, après confirmation : dossier, autosaves, sauvegardes manuelles, planifiées et de sécurité (l'interface rappelle leur nombre, leur taille et celles marquées « conservées »).

---

## 4. API HTTP

**Stack** :
- axum 0.8, tokio, tower-http (`trace`, `compression-gzip` **hors `text/event-stream`**, `limit`, `set-header`, `fs::ServeFile` pour les Range) [S34] ;
- axum-extra (`cookie`), tower_governor ;
- timeouts **par route** : délai court pour les requêtes JSON ; délai d'inactivité seulement pour le SSE et les uploads [S34] ;
- toutes les réponses JSON passent par des types `fmm-api`.

**Erreurs** : `{ "code": "save.mod_not_found", "params": { "name": "x", "version": "1.2.3" } }`.

### 4.0 Écouteurs [C-P0-11, S6, F14]

| Écouteur | Adresse par défaut | Sert | Ne sert pas |
|---|---|---|---|
| **public** | `0.0.0.0:<game.port>/TCP` (34197 par défaut, suit le port UDP du jeu) | `/.well-known/fmm-server.json`, `/healthz`. `/api/public/*` et `/join/*` si `public_url` désigne cet écouteur, sinon une redirection 308 vers `public_url` | `/api/v1`, interface admin, cookies |
| **admin** | `127.0.0.1:8080` | tout (admin + public) : c'est la cible du reverse proxy | — |
| **tls** (si `tls.mode != off`) | `0.0.0.0:443` | tout | — |

**Règles de l'écouteur admin**
- S'il écoute sur une adresse non locale sans TLS, il exige soit `trusted_proxies` non vide, soit `allow_insecure_admin = true` explicite.
- L'image Docker règle `allow_insecure_admin = true` pour son écoute `0.0.0.0:8080` dans le conteneur. L'isolation vient de la publication `127.0.0.1:8080:8080` dans `compose.yaml`. C'est documenté.
- `/auth/login` est refusé en HTTP clair depuis une IP non locale, hors proxy de confiance.

### 4.1 Authentification
- **Mots de passe** : `argon2` (Argon2id, m=19 MiB, t=2, p=1), 12 caractères au minimum.
- **Session** :
  - jeton aléatoire de 32 octets dans le cookie `fmm_session`, ou `__Host-fmm_session` en https [S6] ;
  - attributs `HttpOnly`, `SameSite=Strict`, `Secure` en https ;
  - on ne stocke que son SHA256 ;
  - durée glissante de 7 jours, absolue de 30 jours ;
  - le jeton change à la connexion. Toutes les sessions d'un compte sont invalidées quand son mot de passe change.
- **CSRF** : `SameSite=Strict`, plus une vérification de `Origin`/`Host` sur toutes les méthodes non sûres.
- **Rôles**, imposés par l'extracteur `RequireRole<const R: Role>` :
  - `viewer` : lecture seule. Il ne voit ni les secrets ni les paramètres d'erreur sensibles ;
  - `operator` : démarrer, arrêter, redémarrer, console en **liste d'autorisations** (§5.10), whitelist, ban, kick ;
  - `admin` : tout sauf les comptes et les secrets. Lua, `/promote`, `/demote` et la liste des admins en jeu lui sont réservés [S5] ;
  - `owner` : comptes et secrets.
- **Limitation des connexions** [S20] : délai progressif par paire (IP, compte) plutôt qu'un blocage dur, pour qu'on ne puisse pas verrouiller l'owner à distance. Chaque échec est audité (IP et nom saisi, jamais le mot de passe).
- **Démarrage initial** [S35] :
  - sans aucun compte, le serveur écrit dans son journal un jeton de setup à usage unique, qui expire en 24 h ;
  - `POST /api/v1/setup` compare ce jeton en temps constant et vérifie « aucun compte » dans une transaction `IMMEDIATE` ;
  - on peut aussi passer par la CLI `fmm-server admin create|reset-password`.
- **Comptes** [C-P2-1, S35] :
  - on ne peut pas supprimer, désactiver ou rétrograder le dernier `owner` ;
  - réinitialisation d'un mot de passe par un owner.

### 4.2 Routes d'administration (`/api/v1`, session requise)

```
POST   /auth/login                 POST /auth/logout        GET /auth/me      POST /auth/password
GET    /setup/status               POST /setup {token, username, password}
GET|POST /accounts                 PATCH|DELETE /accounts/{id}   POST /accounts/{id}/reset-password   (owner)
GET    /audit?cursor=&limit=&action=&account=

GET    /server/status              POST /server/start | /server/stop | /server/restart {delay_s, message}  -> 202 | 409
POST   /server/console {command, allow_lua?: bool}   (liste d'autorisations operator ; Lua : admin + allow_lua, audité)
GET    /server/logs?tail=500       GET /server/players  GET /metrics?range=1h|24h|7d

GET    /saves                      POST /saves (multipart: save, mod_settings?) -> 202 {save_id, job_id}
GET    /saves/{id}                 PATCH /saves/{id} {name, public}     DELETE /saves/{id}
PUT    /saves/{id}/file (multipart)                  GET /saves/{id}/download
GET|PUT|DELETE /saves/{id}/mod-settings              GET|PUT /saves/{id}/builtins
GET|PUT /saves/{id}/server-settings                  (surcharge par save)
GET    /saves/{id}/analysis        POST /saves/{id}/resolve {choices: [{name, action: accept_nearest|remove|provided|accept_crc, version?}]}
POST   /saves/{id}/activate/preview   POST /saves/{id}/activate {preview_token, stop_delay_s, message}
POST   /saves/{id}/migrate/preview {target_branch}   POST /saves/{id}/migrate {preview_token}
POST   /saves/{id}/detach-pack     PUT /saves/{id}/pack {pack_id}
GET    /saves/compare?a={id}&b={id}  -> ModsDiff (+SHA1, CRC, DLC)
POST   /saves/new {name, branch, pack, builtins, map_gen, map_settings, seed?, preset?, exchange?, server_settings?, activate}
GET    /saves/{id}/backups         POST /saves/{id}/backups {name?, note?, kept?}   (autosaves natives comprises)
GET|PUT /saves/{id}/backups/schedule {inherit, enabled, every_h | hours[], keep, only_running}
POST   /saves/{id}/autosaves/{file}/restore
POST   /backups/{id}/restore/preview   POST /backups/{id}/restore {preview_token}
PATCH  /backups/{id} {kept}        DELETE /backups/{id}

GET|POST /packs                    GET|PATCH|DELETE /packs/{id}   GET /packs/{id}/impact
POST   /packs/{id}/changes/preview {ops}   POST /packs/{id}/changes {preview_token, comment}
GET    /packs/{id}/revisions       POST /packs/{id}/revisions/{rev}/restore
POST   /packs/{id}/share           GET /packs/{id}/export.fmpack

GET    /mods?query=                GET /mods/{sha1}     PATCH /mods/{sha1} {serve_public}
DELETE /mods/{sha1} (si non référencé)
POST   /mods/upload (multipart: zip, patch?, note?, license_ack)
GET    /portal/search?q=           GET /portal/mods/{name}
GET    /updates                    POST /updates/check   POST /updates/{id}/dismiss

GET    /headless                   GET /headless/{branch}/defaults
POST   /headless/branches {branch, channel?}   POST /headless/branches/{b}/update
POST   /headless/branches/{b}/switch   POST /headless/branches/{b}/pin {version}   DELETE /headless/branches/{b}/pin
DELETE /headless/installs/{id}

GET    /players/lists              POST /players/{kind} {username, reason?}   DELETE /players/{kind}/{username}
PUT    /players/whitelist/enabled {enabled}     GET /players/history?save=

GET|PUT /settings/server           (server-settings globaux, hors secrets)
PUT    /settings/credentials/portal {username, token}   (owner ; écriture seule ; GET -> {configured, username})
PUT    /settings/credentials/game  PUT /settings/game-password                (owner)
GET|PUT /settings/discord          POST /settings/discord/test                (URL : owner)
GET|PUT /settings/saving           GET|PUT /settings/schedule   GET|PUT /settings/distribution

GET    /jobs   GET /jobs/{id}   POST /jobs/{id}/cancel
GET    /events?topics=status,log,console,players,metrics,jobs,notify    (SSE)
```

`GET /healthz` est servi sur tous les écouteurs. `fmm-server healthcheck` l'interroge [C-P1-8].

**Temps réel en SSE** plutôt qu'en WebSocket :
- c'est plus simple derrière un proxy ;
- un seul flux par onglet, multiplexé par `event:` ;
- bus interne : `tokio::sync::broadcast` par sujet ;
- les commandes de console passent par `POST /server/console`.

### 4.3 DTO et conventions [C-P1-3]

**Types de `fmm-api`**
- `ServerStatus`, `ActivatePreview`, `MigratePreview`, `RestorePreview`, `ChangesPreview` ;
- `PackImpact`, `ModsDiff`, `SaveAnalysis` (lignes de `save_resolutions`) ;
- `Job`, `PlayerList`, `HeadlessState`, `ApiError`, `AuditAction` (enum fermée) ;
- `PublicManifest`, `WellKnown` ;
- une enum `SseEvent` par sujet, chacun avec sa charge JSON.

**Conventions**
- **Horodatages** : RFC 3339 UTC.
- **Pagination** : `cursor` opaque et `limit` (100 au plus), réponse `{items, next_cursor}`.
- **`Last-Event-ID`** : compteur **global** monotone. Le serveur rejoue l'anneau (5 000 événements) à partir de cet identifiant. S'il est trop ancien, l'événement `reset` demande au client de recharger.
- **`preview_token`** [S24] : HMAC-SHA256 avec une clé dérivée de `secret.key` (HKDF, label `preview`). Il porte :
  - `kind`, la cible et `account_id` ;
  - `pack_id` et sa révision, `settings_sha1`, l'empreinte des DLC ;
  - `install_id` visé, et le SHA256 ou le mtime du fichier de save ;
  - le hash du diff, `exp` (10 min) et un nonce consommé dans `preview_nonces` (usage unique).

  Si l'un de ces éléments a changé : `409 preview.stale`. Le jeton remplace aussi le contrôle optimiste `WHERE revision = ?`.

### 4.4 API publique (sans compte, limitée en débit)

Décision : **seule la partie actuellement en cours d'exécution est distribuée**. Il n'y a ni interrupteur public/privé ni liste de saves publiées : une save qui ne tourne pas n'est jamais visible depuis l'API publique.

```
GET /.well-known/fmm-server.json
    {"api":1,"name":"...","url":"https://mods.example.org","signing_key":"ed25519:<b64>",
     "game":{"host":"play.example.org","port":34197},
     "running":{"name":"RaziMulti","factorio_version":"2.1.25"} | null}
GET /api/public/v1/current/manifest      (ETag = SHA-256 du corps ; If-None-Match -> 304 ; en-tête FMM-Signature)
GET /api/public/v1/files/{sha1}          (seulement si référencé par le manifeste courant avec source=server et serve_public=1)
GET /api/public/v1/current/mod-settings.dat
GET /api/public/v1/current.fmpack        (format 1, SANS aucun zip, avec manager_url : compatible clients 0.1.x) [S32]
GET /join                                (page HTML rendue par le serveur, FR/EN selon Accept-Language)
```

**Contenu distribué** [S3, C-P2-8]
- **Partie en cours** (processus headless à l'état `running`) : on publie l'instantané **`save_last_run`**, c'est-à-dire ce qui tourne vraiment (mods et SHA1, DLC, réglages, version de l'installation). Si une révision est appliquée mais pas encore redémarrée, un bloc `pending: {factorio_version, scheduled_at}` indique seulement qu'une mise à jour arrive, sans la liste des mods.
- **Aucune partie en cours** (arrêtée, en démarrage, en bascule) : `503 server.not_running` sur le manifeste, `mod-settings.dat` et `.fmpack` ; `/files` renvoie 404. Le bureau garde le dernier manifeste reçu et réessaie plus tard.
- Pendant une bascule A → B, le manifeste passe directement de A à B une fois B démarré ; il n'est jamais servi pour une save en préparation.

**Calcul** : le manifeste est calculé **uniquement depuis la base**, sans appel au portail (statuts `portal_status`, §3.7). Il est mis en cache mémoire et invalidé par les événements. L'ETag est le SHA-256 du corps canonique, ce qui couvre tous les changements : pack, version de l'installation, statut sur le portail, CRC, `active`, adresse [F6, C-P0-9].

**Signature** [S30] : le corps est signé en ed25519 par `manifest.key`, dans l'en-tête `FMM-Signature`. La clé publique est dans `/.well-known`.

**Manifeste** (`fmm_api::PublicManifest`) :

```json
{
  "format": 1,
  "server": {"name": "...", "url": "https://mods.example.org", "game_address": "play.example.org:34197"},
  "game": {"name": "RaziMulti", "pack_id": "01J…", "started_at": "2026-12-06T20:00:00Z"},
  "revision": 12,
  "factorio_version": "2.1.25",
  "builtins": [{"name": "space-age", "enabled": true}, {"name": "quality", "enabled": true}],
  "mods": [
    {"name": "flib", "version": "0.16.2", "sha1": "…", "size": 123456, "crc": 1234567,
     "source": "portal", "license": "default_mit"},
    {"name": "Muria", "version": "1.11.6", "sha1": "…", "size": 9876, "crc": 2580385194,
     "source": "server", "reason": "version_deleted", "license": "custom_…", "url": "/api/public/v1/files/…"},
    {"name": "y", "version": "2.0.4", "sha1": "…", "size": 5555, "source": "server", "reason": "hash_mismatch",
     "url": "/api/public/v1/files/…"},
    {"name": "x", "version": "1.2.65000", "sha1": "…", "size": 4444, "source": "server", "reason": "patched",
     "patched_from": "1.2.3", "note": "Fix conflit avec y", "url": "/api/public/v1/files/…"}
  ],
  "mod_settings": {"sha1": "…", "size": 2048, "url": "/api/public/v1/current/mod-settings.dat"},
  "pending": null
}
```

- **`source = "server"`** dans quatre cas seulement :
  - version absente du portail (`version_deleted`) ;
  - mod supprimé du portail (`mod_deleted`) ;
  - SHA1 différent de celui du portail (`hash_mismatch`) ;
  - mod patché.

  Il faut aussi `serve_public = 1` et que le zip soit référencé par le manifeste de la partie en cours. Ce sont les seuls zips que sert `/files`. Les mods disponibles à l'identique sur le portail ne sont jamais redistribués.
- **`reason`** n'est qu'**informatif** : le client classe chaque mod lui-même (§7).
- **`url`** est toujours **relative** à l'origine du manager.
- **`crc`** : CRC mesuré par le headless dans le contexte de cette save, à défaut celui de l'en-tête. Il sert au diagnostic côté joueur.

### 4.5 Lien `fmm://join` et découverte

- **Forme complète** : `fmm://join?v=1&url=<manager_url encodée>` (pas d'identifiant de save : le lien vise toujours la partie en cours).
- **Forme courte** : `fmm://join/<host>[:<port_jeu>]`, qui déclenche la découverte.
- **Découverte** (`fmm_core::manager::discover(host, game_port)`), dans l'ordre :
  1. URL du manager stockée dans le modpack (`Modpack.manager`, ou `manager` du `.fmpack`) ;
  2. `https://<host>/.well-known/fmm-server.json` ;
  3. **port connu** : `http://<host>:<port_jeu>/.well-known/fmm-server.json`, puis `:34197` si le port diffère [F14, C-P1-4].
     - Le jeu n'utilise ce port qu'en UDP : il est libre en TCP.
     - La réponse donne l'URL canonique (https si elle existe).
     - Ce canal en HTTP peut être modifié en route : la clé de signature est retenue à la première connexion, et tout changement de clé ensuite est bloquant (§7) ;
  4. **matchmaking** : le bureau appelle `get-games` avec le token du joueur (`player-data.json`, comme `server::query` aujourd'hui), filtre sur `host_address`, puis lit `tags` (`fmm=<url>`) et `description` (ligne `FMM: <url>`) via `get-game-details`.
     - **Sans token joueur, cette étape est sautée** [F14, C-P1-5].
     - Côté serveur, il faut une partie publique (`username`/`token` dans `server-settings`). Le manager ajoute le tag et la ligne quand `distribution.publish_in_matchmaking = true`.

---

## 5. Pilotage du headless

### 5.1 Superviseur (`supervisor/`)

C'est un acteur : une tâche tokio avec `mpsc<Command>`, qui expose son état par `watch<InstanceStatus>`. C'est le **seul** propriétaire de l'instance (§3.0).

```rust
pub enum Command { Start{save_id, reason: StartReason /*Admin|AutoRestart|Recovery*/}, Stop{grace, message},
                   Rcon{cmd, reply: oneshot::Sender<Result<String>>}, Snapshot{reply}, ... }
pub enum InstanceStatus { Stopped, Starting{since}, Running{pid, since, version}, Stopping, Crashed{code, at} }
```

**Contrôle avant lancement**, exécuté avant **chaque** `Start`, y compris les redémarrages automatiques et différés [S1] :
- `mods/` correspond exactement à la configuration attendue : nom, version, SHA1 et taille de chaque zip, `mod-list.json` et SHA1 de `mod-settings.dat` ;
- l'installation existe et sa version est ≥ `saves.game_version` [F1] ;
- l'en-tête de la save correspond à la configuration, ou un accord est enregistré (aperçu consommé) pour cette révision ;
- l'espace disque libre suffit (§5.5).

En cas d'échec : refus avec le code `instance.preflight_failed` et le détail. Un lancement n'a **jamais** lieu si un mod manque. C'est la seule protection : au spike, `--start-server` avec un mod manquant, une autre version, un `data.lua` modifié ou d'autres réglages ne journalise aucun avertissement, et réécrit l'en-tête avec la nouvelle configuration à l'arrêt.

**Choix du fichier chargé** [C-P0-6, S2]
- On prend le plus récent, par mtime, parmi `main.zip` et `_autosave*.zip`, après avoir vérifié qu'il s'ouvre en zip et que son en-tête se lit.
- Le fichier choisi est enregistré dans `save_last_run.loaded_file`. L'arrêt par signal sauvegarde dans ce fichier (spike).
- Les autosaves vont à côté du fichier chargé en 2.1, et dans `<write-data>/saves/` en 2.0. Les deux coïncident ici, puisqu'on charge toujours depuis `saves/<id>/saves/`.
- `--start-server-load-latest` n'est **pas** équivalent : au spike, il prend le fichier le plus récent, y compris un `*.tmp.zip`, et échoue s'il est illisible. On garde le choix explicite.

**Redémarrage automatique** après un crash [S12] :
- même configuration que `save_last_run` : même installation et même `mods/`, sans appliquer les bascules en attente ;
- seulement si `desired_state=running` et que la génération n'a pas changé ;
- 3 essais en 10 min, puis arrêt et alerte Discord.

**Lancement** (`tokio::process::Command`, jamais via un shell) :

```
<install.exe_path> --config saves/<id>/config/config.ini --mod-directory saves/<id>/mods
  --start-server <fichier choisi> --server-settings saves/<id>/server-settings.json
  --server-id <data>/game/server-id.json
  --port <udp> --bind <addr> --rcon-bind 127.0.0.1:<rcon_port> --rcon-password <rnd>
  --server-adminlist … --server-whitelist … [--use-server-whitelist] --server-banlist …
  --console-log saves/<id>/console.log
```

- **Whitelist** : `--use-server-whitelist` sans valeur, seulement si la whitelist est active. On ne passe jamais `false` : `--use-server-whitelist=false` avec `--server-whitelist` fait sortir le jeu (code 1, spike). Le cas « whitelist inactive avec `--server-whitelist` » est à confirmer à l'étape 12.

- **Chemin de l'exécutable** : `exe_path` est lu dans `headless_installs`. On ne suppose jamais `bin/x64` [F2].
- **`--server-id` partagé** : l'identité du serveur dans le matchmaking ne change pas d'une save à l'autre [F15]. Au spike, le jeu ne crée pas le fichier pour une partie privée et laisse intact un fichier existant ; la création pour une partie publique est à vérifier à l'étape 12.
- **Environnement** [S7] : `env_clear()`, puis seulement `HOME=saves/<id>`, `LANG` et `TZ`. Aucun `FMM_*` ne passe au jeu.
- **Processus** : `stdin` en pipe (gardé ouvert), `stdout` et `stderr` en pipe, `process_group(0)`.
- **Isolation** (`pre_exec`, dans cet ordre) [S7, S13] :
  1. `prctl(PR_SET_PDEATHSIG, SIGINT)` ;
  2. vérification de `getppid()` (sortie immédiate si le parent est déjà mort) ;
  3. règles **Landlock** (crate `landlock`) :
     - lecture seule : installation, `store/blobs`, chemins système (`/usr`, `/lib*`, `/etc`, `/proc`, `/dev`) ;
     - lecture et écriture : `saves/<id>/`, `game/server-id.json`, `/tmp` ;
     - aucun accès à `fmm.db`, `secret.key`, `manifest.key` ni `config.toml` ;
     - si le noyau ne prend pas en charge Landlock (< 5.13), le tableau de bord affiche un avertissement.
- **Thread de lancement** : le processus est lancé depuis un **thread dédié qui vit autant que le programme** (PDEATHSIG suit le thread parent). Ce thread entre dans le runtime avec `Handle::enter()` avant `spawn`, sinon le spawn panique [F18].
- **Fichier PID** : `run/factorio.pid` contient le pid, le `starttime` de `/proc/<pid>/stat` et la cible de `/proc/<pid>/exe`. Avant tout signal, on vérifie que le processus correspond et que l'exécutable est dans `headless/` [S13].
- **Paniques** [S14] :
  - chaque acteur tourne sous un parent qui le relance ;
  - une panique dans un handler HTTP est capturée (`CatchPanicLayer`) ;
  - si le manager meurt quand même, le jeu reçoit SIGINT par PDEATHSIG et sauvegarde en moins d'une seconde (spike). Mais sous Docker, le conteneur s'arrête avant la fin de cette sauvegarde (`main.zip` reste intact). Sous systemd, cela dépend de `KillMode` (§8.2). La perte est bornée par `autosave_interval`, réglé à **5 min par défaut**. Ce scénario est testé à l'étape 12.

### 5.2 RCON (`supervisor/rcon.rs`)

- Client Source RCON maison (~200 lignes) sur `TcpStream`.
- Codec : `i32 len | i32 id | i32 type | body\0\0`. Authentification de type 3, commande de type 2.
- **Taille des réponses.** Factorio ne fragmente pas (spike, 2.0 et 2.1) : une commande donne un seul paquet, même avec un corps de 5 000 001 octets. On lit donc un paquet par requête, et on accepte un corps jusqu'à 8 Mio. L'astuce du paquet sentinelle ne marche pas : le jeu n'y répond jamais [F17]. Timeout de 10 s par commande.
- Une seule connexion, sérialisée par l'acteur, avec reconnexion automatique.
- **Port** [S16] :
  - port **aléatoire libre** à chaque démarrage, sur `127.0.0.1` ;
  - avant d'envoyer le mot de passe, on vérifie que le socket qui écoute appartient au PID du jeu (`/proc/net/tcp`, inode, puis `/proc/<pid>/fd`) ;
  - pas de port 0 : `--rcon-bind 127.0.0.1:0` est refusé par 2.0.77 (code 1), et `--rcon-port` écoute sur toutes les interfaces (spike). Le manager choisit lui-même le port libre et passe toujours `--rcon-bind 127.0.0.1:<port>` ;
  - **le port RCON n'est jamais exposé**.
- **Mot de passe** : 32 octets aléatoires, renouvelé à chaque démarrage, passé en argument. Il est donc visible dans `/proc/<pid>/cmdline` pour les autres utilisateurs locaux d'un hôte systemd. C'est documenté : hôte dédié, `hidepid=2` sur `/proc`. Sous Docker, le conteneur isole le processus [F17, S16].

### 5.3 Arrêt propre [S15]

1. Arrêt voulu par un admin : message de chat facultatif et assaini, puis compte à rebours.
2. `kill(pid, SIGINT)` via `rustix`. Le jeu sauvegarde puis quitte.
3. Attente de `stop_timeout` (120 s, réglable, affiché dans le tableau de bord), puis SIGKILL et alerte. Ce délai est **indispensable** : au spike, un 2.0.77 s'est bloqué une fois après SIGINT, sans rien journaliser ni sauvegarder. Après un SIGKILL, on repart de la dernière save valide.
4. Au démarrage suivant : nettoyage des `*.tmp.zip`.

SIGTERM, SIGHUP et `/quit` sauvegardent aussi (spike). Un second signal **identique** pendant la sauvegarde fait sortir le jeu tout de suite (code 1, `*.tmp.zip` tronqué, save d'origine intacte). Deux signaux différents (SIGTERM puis SIGINT) ne gênent pas la sauvegarde.

**Arrêt du manager.** SIGTERM ou SIGINT reçu par `fmm-server` (systemd ou Docker) :
- **pas de compte à rebours** ;
- SIGINT immédiat au jeu ;
- budget égal au délai accordé par l'hôte moins 15 s de marge (`TimeoutStopSec` ou `stop_grace_period`) ;
- puis sortie.

Le jeu ne reçoit jamais un second SIGINT.

### 5.4 Logs et joueurs (`supervisor/logparse.rs`)

- `stdout` est lu ligne par ligne vers trois destinations : l'anneau mémoire, `saves/<id>/server.log` (rotation à 10 Mio, 5 fichiers) et le SSE `log`.
- Expressions reconnues, figées sur les fixtures du spike :
  - `Checksum of (\S+): (\d+)` (stdout seulement) ;
  - `Hosting game at` ;
  - `Starting RCON interface at` (sans le numéro de ligne cpp, qui change entre 2.0 et 2.1) ;
  - `changing state from\(\w+\) to\(\w+\)` ;
  - `Saving finished` ;
  - `\[JOIN\]`, `\[LEAVE\]`, `\[CHAT\]`, `\[BAN\]`, `\[KICK\]` : formats **non observés** au spike (aucun client), à figer à l'étape 12.
- **Joueurs connectés** :
  - `/players online` toutes les 15 s fait foi. Le spike n'a vu que le format vide (`Online players (0):`) ; le format avec joueurs est à figer à l'étape 12 ;
  - les lignes JOIN et LEAVE donnent un retour immédiat et alimentent `player_sessions` ;
  - **repli** si le format n'est pas exploitable : JOIN et LEAVE seuls, avec une remise à zéro à chaque démarrage [C-P1-9].

### 5.5 Sauvegardes : autosaves natives et sauvegardes par save (`backups.rs`)

Il n'y a **pas de copies de sauvegarde globales** ni d'écran dédié. On s'appuie sur les **autosaves natives** de Factorio (`_autosave1..N.zip`, rangées avec la save, intervalle et nombre d'emplacements tirés de `server-settings`, surchargeables par save). Le manager y ajoute, **rattachées à la save** et listées dans son onglet « Sauvegardes » : les sauvegardes manuelles, les sauvegardes planifiées et les sauvegardes de sécurité `pre_*`.

- **Sauvegarde à chaud** [S17] :
  1. `/server-save` par RCON (n'affecte pas les succès) ;
  2. attente de `Saving finished`, avec un timeout de 5 min ;
  3. **lien physique immédiat** du fichier vers `saves/<id>/.snap/`, ce qui donne un instantané atomique ;
  4. copie vers le dossier des sauvegardes de la save (reflink si le système de fichiers le permet) ;
  5. vérification que le zip et l'en-tête se lisent, puis suppression du lien.
- **Sauvegarde à froid** : copie directe du fichier le plus récent valide (§5.1).
- **Contenu d'une sauvegarde** : le zip, plus l'instantané complet en base (pack, révision, mods et SHA1, branche, version d'installation, réglages, DLC, en-tête) [C-P0-12, S8].
- **Sauvegardes de sécurité** automatiques avant :
  - un changement de mods (`pre_mods`) ;
  - une migration (`pre_migration`) ;
  - le remplacement d'une save (`pre_replace`) ;
  - une restauration (`pre_restore`).
- **Sauvegardes planifiées** : réglées **dans le menu de chaque save** (intervalle de 1 à 24 h ou heures fixes, nombre conservé, seulement si la partie tourne). Une save suit par défaut les réglages des Paramètres (toutes les 6 h, 10 conservées). Elles passent leur tour si l'instance est occupée ou si la save n'a pas changé.
- **Espace disque** [S23] :
  - avant toute sauvegarde, tout téléchargement de headless et toute migration, on vérifie l'espace libre (taille de la save × 2 + archive) ;
  - si la sauvegarde de sécurité d'une opération risquée est impossible, **l'opération est refusée**.
- **Rotation, par save** :
  - autosaves : rotation native de Factorio sur N emplacements ;
  - `scheduled` : on garde les N dernières (10 par défaut) ;
  - sauvegardes avant changement : on garde les M dernières (20) ;
  - **la dernière sauvegarde `pre_*` d'une save n'est jamais supprimée** ;
  - les sauvegardes marquées « conservées » non plus ;
  - plafond disque global, avec une alerte quand on l'atteint.
- **Volume séparé** : `FMM_BACKUP_DIR` permet de ranger les sauvegardes manuelles, planifiées et de sécurité sur un volume distinct (rangées par save). Le dossier n'a pas besoin de liens physiques [S38]. Le téléchargement d'une sauvegarde depuis l'interface est possible.
- **Écriture des sauvegardes** (Paramètres) : `autosave_only_on_server` (les clients ne sauvegardent pas de leur côté) et `non_blocking_saving` (sauvegarde dans un processus forké, expérimental, Linux uniquement, RAM supplémentaire) de `server-settings.json`.

### 5.6 Tableau de bord (`metrics.rs`)

- **CPU et RAM** : `sysinfo`, pour le système et pour le processus factorio.
- **Disque** : `sysinfo::Disks`, pour le dossier de données et le dossier des sauvegardes.
- **UPS** [F19], sans toucher aux succès :
  - on échantillonne `/time` toutes les 30 s ;
  - UPS ≈ 60 × Δtemps_de_jeu / Δtemps_réel, sur une **fenêtre de 120 s** ;
  - la valeur est affichée comme une « estimation » : la résolution est d'une seconde, soit environ ±1 UPS ;
  - format observé au spike : `2 seconds`, `29 minutes`, `1 hour, 1 minute and 3 seconds`. On le lit par jetons (nombre + unité, séparés par `,` et `and`). Les jours ne sont pas observés ;
  - « en pause » si Δ = 0, ou si le corps est vide (moins d'une seconde de jeu, ou pause automatique sans joueur) ;
  - repli « indisponible » si le format de `/time` n'est pas exploitable ;
  - option explicite par save : `/sc rcon.print(game.tick)`, avec **l'avertissement : désactive définitivement les succès**. La 1re commande Lua d'une save est refusée (réponse vide, « Please repeat the command ») : le manager la renvoie une fois.
- **Stockage** : anneau en mémoire à 10 s de résolution sur 24 h, plus `metrics_minute` en SQLite sur 7 jours.

### 5.7 Joueurs (whitelist, ban, admins)

- La source de vérité est `player_lists`. Les listes sont **globales au serveur**. `use_server_whitelist` est une clé de `settings`.
- **Partie arrêtée** : on écrit `server-*.json` et leur copie `.base` avant le démarrage.
- **Partie en cours** :
  - commandes RCON `/whitelist add|remove`, `/ban <p> <raison>`, `/unban`, puis mise à jour en base. Le jeu réécrit aussitôt les fichiers passés en option (spike) ;
  - `/promote` et `/demote` sont réservés au rôle `admin` ;
  - `/admins` renvoie une réponse vide, même avec des admins : on lit `server-adminlist.json` ;
  - les noms et raisons sont validés et assainis (§5.10).
- **Fichiers toujours passés** : sans `--server-whitelist`, la whitelist n'existe qu'en mémoire et se perd au redémarrage ; elle n'est pas stockée dans la save (spike).
- **Activation de la whitelist** : `--use-server-whitelist` est une option de lancement. Le spike a trouvé `/whitelist enable|disable` (accepté, réponse vide, aucun fichier écrit), mais son effet sur un vrai client n'est pas vérifié. D'ici l'étape 12, l'interface affiche « effectif au prochain démarrage » [F16, C-P1-16].
- **Réconciliation à l'arrêt** [F16, C-P1-16, S33] : fusion à trois sources pour les trois listes (admin, whitelist, ban) :
  - la base de référence est `.base`, le fichier écrit au démarrage ;
  - le fichier courant reflète les changements faits en jeu ;
  - la base de données reflète les changements faits par l'interface.

  Un ajout ou une suppression d'un seul côté l'emporte. En cas de conflit, la **base de données prime**, avec une entrée d'audit. Après un crash, les lignes `[BAN]` du journal complètent le fichier.

### 5.8 Notifications Discord (`notify/discord.rs`)

- `reqwest` async avec `redirect::Policy::none()` [S19]. POST JSON (`embeds`), avec `allowed_mentions: {"parse": []}`, échappement du markdown des noms de joueurs et de mods, gestion du 429 (`retry_after`) et une file bornée [S36].
- **Langue** : réglage `notify.locale` (FR ou EN), avec des gabarits côté serveur [C-P1-7].
- **Événements**, chacun activable par une case à cocher :
  - démarrage, arrêt, crash ;
  - mises à jour proposées ;
  - nouveau headless, avec « les joueurs doivent mettre à jour » ;
  - mod disparu du portail ;
  - échec ou réussite d'une sauvegarde planifiée ;
  - fin d'une migration ;
  - arrivée ou départ de joueurs (désactivé par défaut).
- **URL** [S19, F21] : analysée avec `url::Url`. On exige :
  - le schéma https ;
  - un hôte **exactement** égal à `discord.com`, `discordapp.com`, `canary.discord.com` ou `ptb.discord.com` ;
  - ni userinfo ni port explicite ;
  - un chemin qui commence par `/api/webhooks/`.

  L'URL est stockée comme secret et seul un owner peut l'écrire.

### 5.9 Installation du headless (`headless/`)

- **`releases.rs`** :
  - `latest_releases()` lit `https://factorio.com/api/latest-releases`, clés `.stable.headless` et `.experimental.headless` (`/api/releases` répond 404) ;
  - `sha256sums()` lit `/download/sha256sums/` (lignes `<sha256>  <fichier>`) et en extrait les archives avec le motif `^factorio-headless_linux(-arm64)?_(\d+\.\d+\.\d+)\.tar\.xz$`, figé sur la fixture du spike ;
  - `latest_in_branch(branch, channel)` ;
  - `exact(version)` pour installer une version précise : save plus récente, épinglage, restauration [F1, C-P0-13, C-P1-12] ;
  - `catalog()` : **toutes les versions publiées** du headless Linux, stables et expérimentales, des plus récentes jusqu'à 0.13 (2.x, 1.1, 1.0, 0.18, 0.17…), avec date et taille. Toute version du catalogue s'installe dans sa branche ; une save d'une branche sans installation est signalée avec « Installer X ». Source exacte (`sha256sums` complet ou pages `/download/archive`) à figer à l'implémentation ;
  - repli sur `updater.factorio.com/get-available-versions`.
- **`install.rs`** :
  1. téléchargement de `https://factorio.com/get-download/<ver>/headless/<linux64|linux-arm64>` vers `headless/downloads/`. Il est gratuit et sans compte. L'espace disque est vérifié avant ;
  2. vérification **SHA-256 obligatoire**. Si la version n'est pas encore dans `sha256sums`, on réessaie plus tard et on n'installe jamais sans hash [S29] ;
  3. extraction `tar` + `xz2` dans `headless/.<ver>.tmp/`. On rejette les chemins absolus, les entrées contenant `..`, les liens symboliques qui sortent du dossier, **les liens physiques, les fichiers de périphérique et les bits setuid ou setgid**. La taille totale extraite est plafonnée à 4 Gio [S29] ;
  4. `rename` atomique ;
  5. recherche de `bin/*/factorio`, qui donne `exe_path` [F2]. Contrôle avec `install::builtin_mods` (lecture de `data/*/info.json`) et `detect_version` (`linux64` ou `linux-arm64` dans la sortie de `--version`). Sans `mod-list.json`, le jeu active tous les mods intégrés : le manager en écrit toujours un ;
  6. `chmod -R a-w` sur l'installation [S7] ;
  7. ligne dans `headless_installs`.
- **Épinglage** [C-P1-12] : `POST /headless/branches/{b}/pin {version}` installe la version exacte et en fait la version courante de la branche. Il est **refusé** si une save de la branche a une `game_version` supérieure [F1].
- **Retrait** : une ancienne version passe en `retired`, puis est supprimée selon les règles du §2.4.

### 5.10 Politique des commandes de console [C-P0-14, S5]

- **Normalisation** avant toute comparaison : suppression des espaces de tête, minuscules sur le nom de commande, rejet de `\r`, `\n` et des caractères de contrôle.
- **`operator`** : **liste d'autorisations**. Sont permis :
  - le chat simple (texte sans `/` ni `\` en tête) ;
  - `/players`, `/kick`, `/ban`, `/unban`, `/bans` ;
  - `/whitelist`, `/server-save`, `/time`, `/version`, `/admins`.

  Tout le reste est refusé (`console.forbidden`).
- **`admin`** : toutes les commandes. Celles qui désactivent les succès demandent `allow_lua=true`, une confirmation et une entrée d'audit. Ce sont `is_achievement_breaking()` :
  - `/c`, `/command`, `/sc`, `/silent-command`, `/mc`, `/measured-command` ;
  - `/editor`, `/cheat`.
- **Messages de chat** générés par le manager (redémarrage, activation) : préfixés d'une espace, sans `/` ni `\` en tête, caractères de contrôle retirés, 200 caractères au plus.
- **Noms de joueurs et raisons** : nom validé par `validate::player_name`, raison assainie.
- **`server-settings` générés** : `allow_commands = "admins-only"` par défaut.
- `is_lua_command` et `is_achievement_breaking` ont un test unitaire et une cible de fuzzing.

---

## 6. Interface web Svelte

### 6.1 Technique

- SvelteKit + `adapter-static`, en SPA (`fallback: 'index.html'`), Svelte 5, TypeScript, Vite.
- Client API typé par les types générés (`ts-rs`). Pas de framework CSS lourd.

**i18n**
- `paraglide-js`, avec `messages/fr.json` et `messages/en.json`. La langue suit `accounts.locale`, puis `Accept-Language`.
- Les codes d'erreur et les codes `AuditAction` ont chacun leur clé.
- Un test CI vérifie que toutes les clés FR existent en EN, et que tous les codes de `fmm_core::Error`, `ApiError` et `AuditAction` sont traduits.
- **Hors du front** [C-P1-7] :
  - Discord : gabarits FR et EN côté serveur, choisis par `notify.locale` ;
  - page `/join` : rendue côté serveur (petit gabarit `askama`, sans JavaScript), langue selon `Accept-Language`.

**Thème Factorio**
- Panneaux sombres (#313031 et #242324), bordures en relief et en creux (box-shadow inset).
- Boutons orange et vert, titres en beige, police **Titillium Web** (OFL) embarquée.
- **Aucune ressource graphique de Wube** : le style est recréé en CSS, avec des icônes SVG libres (Lucide).
- Mode compact.

**Intégration**
- `rust-embed` sur `../../web/build`, feature `embed-web` (par défaut), avec `allow_missing` et une page de remplacement si le build est absent [F12].
- En debug, lecture sur disque. `npm run dev` passe par un proxy `/api` vers `localhost:8080` (écouteur admin).
- Servi avec ETag, `Cache-Control: immutable` sur `/_app/immutable/*`, et repli SPA.
- **CSP** : `default-src 'self'; img-src 'self' data: https://assets-mod.factorio.com; connect-src 'self'; frame-ancestors 'none'`.

**Build** : `build.rs` **ne lance pas npm**. On passe par `cargo xtask dist`, la CI ou le Dockerfile.

### 6.2 Écrans

1. **Connexion et setup initial** (jeton de setup).
2. **Tableau de bord** :
   - état : save active, branche et version, durée de fonctionnement, version que les joueurs doivent avoir ;
   - boutons Démarrer, Arrêter, Redémarrer (délai, message). Les boutons sont désactivés avec le job en cours si l'instance est occupée ;
   - joueurs connectés ;
   - graphiques CPU, RAM, UPS (estimation), disque ;
   - alertes :
     - mises à jour proposées ;
     - mods manquants ou disparus du portail ;
     - headless en attente ;
     - disque bas ;
     - Landlock indisponible ;
     - `public_url` en HTTP ;
     - UPS indisponible ;
   - délai d'arrêt accordé par l'hôte ;
   - derniers événements.
3. **Console** :
   - flux de logs filtrable (chat, connexions, erreurs, tout) ;
   - saisie RCON avec historique ;
   - commandes refusées signalées tout de suite selon le rôle ;
   - bandeau rouge et case de confirmation pour les commandes qui désactivent les succès.
4. **Saves** :
   - liste : active, branche, pack figé ou partagé, taille, dernière partie. Elle sert à choisir la save à lancer : **aucune save n'est distribuée**, le serveur lance la partie et c'est Factorio qui transmet la carte aux joueurs à la connexion ;
   - glisser-déposer pour l'upload ;
   - **assistant d'analyse**, une ligne par mod de `save_resolutions` : trouvé, téléchargé, introuvable, `hash_mismatch`, version voisine (avec avertissement), `crc_mismatch`. Actions : fournir le zip, fournir les réglages, accepter, retirer.
5. **Détail d'une save** :
   - mods de l'en-tête avec CRC, et ce qui a réellement tourné (`save_last_run`) ;
   - pack lié, avec un lien vers l'impact ;
   - DLC de la save ;
   - `mod-settings.dat` (téléverser, télécharger, supprimer ; proposition issue de `--sync-mods` avec un diff) ;
   - surcharge de `server-settings` ;
   - onglet **Sauvegardes** : autosaves natives de la save, sauvegardes manuelles (« Sauvegarder maintenant »), planifiées et de sécurité ; restauration avec aperçu ; **planification** des sauvegardes supplémentaires de cette save (réglages par défaut repris des Paramètres) ;
   - connexion des joueurs : version du jeu requise, mods servis par le serveur et rappel des licences, lien `fmm://join` et page `/join` (mods de la partie en cours seulement ; la carte ne passe jamais par le manager) ;
   - actions : activer (aperçu), migrer, remplacer le fichier, détacher le pack, télécharger.
6. **Nouvelle partie** : assistant en 4 étapes (version, pack et DLC, génération de carte, réglages serveur) :
   - sélecteur couvrant toutes les versions publiées (catalogue du §5.9), une version non installée étant téléchargée à la création ;
   - choix des mods par **une seule barre de recherche** sur le dépôt du serveur et sur le portail (si ses identifiants sont configurés), puis choix de la version, la dernière version du portail compatible par défaut ; dépendances ajoutées automatiquement ;
   - formulaire de carte **adapté au modpack** : ressources ajoutées par les mods, presets fournis par des mods, réglages startup qui influent sur la carte, surfaces ajoutées ; ce que le pack demande est appliqué d'office. Grille régulière, libellés et champs alignés.
7. **Comparaison de deux saves** : mods ajoutés, retirés, de version, de SHA1 ou de CRC différents ; DLC différents.
8. **Modpacks** :
   - liste, avec les saves liées ;
   - détail : version, source (portail, serveur ou patché), statut sur le portail, licence, SHA1 court, CRC, épinglage ;
   - ajout d'un mod ou changement de version par la même recherche unifiée (dépôt + portail) qu'à l'écran 6 ;
   - édition avec **boîte d'aperçu** : changelog, mods importants, dépendances par save, mods retirés, saves touchées ;
   - révisions et restauration ;
   - export `.fmpack`.
9. **Dépôt de mods** :
   - fichiers, références et upload ;
   - choix « servir tel quel » ou « patcher » quand le hash diffère ;
   - rappel de licence et interrupteur « ne jamais servir publiquement » ;
   - suppression des fichiers non référencés.
10. **Mises à jour** : propositions de la nuit groupées par pack, changelog dépliable, bouton « préparer le changement ».
11. **Headless** : branches installées, version courante, en attente ou épinglée ; bascule ; canal, avec un avertissement fort pour l'expérimental ; **catalogue de toutes les versions publiées** (2.x, 1.1, 1.0, 0.18, 0.17…) avec recherche, filtre stable / expérimental et installation ou épinglage de n'importe quelle version ; saves qu'aucune installation ne peut charger.
12. **Joueurs** : onglets Admins (réservé au rôle admin), Whitelist (interrupteur « effectif au prochain démarrage »), Bannis ; historique des connexions.
13. ~~Copies de sauvegarde~~ : **supprimé**. Les sauvegardes sont rattachées à chaque save (écran 5) ; les réglages par défaut sont dans les Paramètres (écran 14).
14. **Paramètres** :
    - `server-settings` globaux (nom, description, tags, visibilité, mot de passe de jeu, pause auto, `allow_commands`) ;
    - onglet Sauvegardes : intervalle des autosaves (5 min par défaut) et nombre d'emplacements, `autosave_only_on_server`, `non_blocking_saving` (expérimental, Linux uniquement), réglages par défaut des sauvegardes planifiées ;
    - identifiants du portail et de factorio.com ;
    - Discord (langue, bouton de test) ;
    - URL publique, HTTPS, distribution (publier dans le matchmaking) ;
    - délais d'arrêt ;
    - langue.
15. **Comptes admin** (owner seulement).
16. **Journal des actions**, avec filtres.
17. **Tâches** : progression, annulation, erreurs, tâches interrompues à relancer.

---

## 7. Changements dans l'app de bureau

| Fichier ou fonction | Changement |
|---|---|
| `fmm-core/src/manager.rs` (nouveau) | `discover(host, game_port) -> Option<Url>`, `fetch_manifest(url, etag) -> Result<Option<(PublicManifest, Signature)>>`, `parse_join_url(&str) -> JoinTarget`. Client reqwest blocking construit une seule fois. **Validation du manifeste avant usage** [S4] : `validate::mod_name` et `Version::parse_strict` sur chaque entrée ; `url` relative uniquement, résolue sur l'origine du manager ; `sha1` et `size` obligatoires ; `mod-settings.dat` ≤ 16 Mio ; vérification de la signature ed25519. |
| **Confiance au manager** [S30] | La clé de signature est retenue à la première connexion, après une confirmation qui affiche l'hôte. `Config.trusted_managers: Vec<{url, key}>` : la confiance est attachée à la **clé**, pas à l'URL. Si la clé change, la mise à jour est bloquée jusqu'à une confirmation explicite. |
| `fmm-core::net::download_verified` | Généralise `portal::download_once` (portal.rs:356-374), qui l'appelle désormais. `expected_sha1` est obligatoire, y compris pour le portail (plus de saut quand le champ est vide). `auth = None` pour le manager. Après téléchargement, on vérifie que l'`info.json` du zip porte le nom et la version annoncés [S4]. |
| `store.rs` | Index `store/.index.json` : `{path: {sha1, size, mtime, origin: portal\|manager\|patched, manager}}`. **Variantes** : `<store>/<name>/variants/<sha1>/<name>_<ver>.zip` quand le hash diffère du fichier canonique, avec un scan explicite [F7]. `find_exact(index, name, ver, sha1)`. Lectures bornées à 1 Mio et 2 Mio. |
| `ops::updates`, `ops::deps`, `follow_latest`, `is_latest`, `installed_compatible`, `check_updates`, `required_closure` [C-P0-10, S31] | Les fichiers d'origine `manager` ou `patched` sont **exclus de toute sélection automatique**, sauf pour le pack qui les référence par SHA1. Une 1.2.65000 ne devient jamais la « dernière » version pour les autres modpacks. Recherche par SHA1 (`find_exact`) partout où le pack porte un SHA1. |
| `modpack.rs` | `PackEntry` gagne `sha1: Option<String>` et `source: Option<String>` (`skip_serializing_if`). `Modpack` gagne `manager: Option<ManagerLink { url, key, revision, etag, subscribed, last_check }>`, en `#[serde(default)]`. `PackSync` gagne `hash_changed`. |
| `transfer.rs` `Manifest` | Champs optionnels `manager`, ainsi que `sha1` et `source` par mod. **Toujours `format: 1`.** Un export au format 1 n'inclut **jamais** de zip hors portail [S32]. Lectures bornées à l'import [S28]. |
| `sync.rs` `build_profile` | Version refactorisée (§1.3) : comparaison taille + SHA1, liaison de la variante attendue par `PackEntry.sha1`. |
| `app.rs` `ServerFetch::prepare` (4156-4183) → `fmm_core::ops::fetch::prepare` [S4] | **Classification par le client**, sans lire `reason`. Pour chaque mod :<br>- **vérifié** : (nom, version) existe sur le portail avec le même SHA1. Job portail ;<br>- **en conflit** : (nom, version) existe sur le portail avec un autre SHA1. Traité comme un mod patché ;<br>- **invérifiable** : version absente du portail. Même garde-fou, avec un avertissement.<br>« En conflit » et « invérifiable » ne sont téléchargés depuis le manager que si `config.accept_patched_mods` est actif, que la clé du manager est approuvée et que l'utilisateur a confirmé pour ce manager. Mod absent partout : `nearest_candidate` (portail + dépôt local) avec avertissement. |
| `download_jobs` (1654) et `import_pack` (4048-4067) | Unifiés dans `ops::download::DownloadQueue` : `DlJob.source = Portal \| Manager{url}`, SHA1 et taille attendus, rappel de progression qui appelle `post_mod_progress`. |
| Exigence d'identifiants (app.rs:1566-1572, 2156-2162, 4175-4181) | N'exiger le compte du portail que s'il reste au moins un job portail. |
| `query_server_update` (4360-4407) | Si `pack.manager` est connu : `fetch_manifest`, puis `sync_from_server` étendu aux hashes. Sinon comportement actuel, plus la découverte (`GameDetails.tags/description` via `get-games` avec le token du joueur, port connu). |
| **Abonnement** | Le minuteur de 60 s (app.rs:3142-3155) vérifie chaque pack abonné toutes les 15 min (requête conditionnelle par ETag), puis affiche un badge « mise à jour du serveur ». Aperçu dans un nouveau composant Slint `ManagerDiffDialog` : ajoutés, retirés, modifiés, hash changé, patchés ou en conflit, réglages modifiés, bloc `pending` du serveur. Application via `PackSync::apply` + `record_history` + `DownloadQueue`. **Désabonnement** : le pack reste local et redevient un pack ordinaire [C-P1-6]. |
| **Réglage** | `Config.accept_patched_mods: bool`, faux par défaut. Interface : `wire_settings` (4840+), `refresh_settings` (859), propriété `s-accept-patched` et case à cocher dans `ui/app.slint` (≈ 2075-2087). Libellé : « Accepter les mods modifiés ou hors portail fournis par un serveur ». La première fois, une boîte de dialogue liste le nom, la version de base, la note et le SHA1. |
| **Handler `fmm://`** [S30] | `main.rs` lit `std::env::args()` et n'accepte **qu'un seul argument** commençant par `fmm://`. `instance.rs` transmet l'URL à l'instance principale par socket local (crate `interprocess`) : named pipe sous Windows, socket Unix en `0700` dans `XDG_RUNTIME_DIR` ailleurs. Repli sur un fichier `<data>/pending-url` lu par le minuteur de 2 s (3157-3165). La répartition est calquée sur `handle_drop` (2242-2265). |
| **Empaquetage** | `[package.metadata.packager] deep-link-protocols = [{ schemes = ["fmm"] }]` (NSIS en HKCU, deb, macOS). AppImage : auto-enregistrement au démarrage (`~/.local/share/applications/fmm.desktop` + `xdg-mime default`). macOS : hook `objc2` sur `application:openURLs:`, car winit 0.30 ne l'expose pas. Builds de dev Windows : enregistrement HKCU au démarrage si absent. |
| **Rejoindre** [S30, C-P0-5, C-P1-6] | `fmm://join` déclenche, dans l'ordre :<br>1. **toujours une confirmation**, qui affiche l'hôte du manager, le nom de la partie en cours et un avertissement si l'hôte du manager diffère de celui du jeu. Rien n'est téléchargé ni lancé avant ;<br>2. découverte, puis aperçu du pack ;<br>3. **comparaison de la version locale du jeu avec `manifest.factorio_version`**. En cas d'écart : avertissement et instructions (mise à jour, ou branche bêta Steam d'une ancienne version) ;<br>4. création ou mise à jour du modpack abonné ;<br>5. téléchargements et copie de `mod-settings.dat` ;<br>6. lancement avec **uniquement le pack abonné actif**, sans union avec les autres packs, via `factorio::launch` + `--mp-connect <game_address>`. |

---

## 8. Déploiement

### 8.1 Docker (`deploy/Dockerfile`, une image par architecture, assemblées en multi-arch)

```dockerfile
FROM node:22-bookworm-slim AS web
WORKDIR /src/web
COPY web/package*.json ./
RUN npm ci
COPY web/ .
RUN npm run build

FROM rust:1-bookworm AS chef
RUN cargo install cargo-chef --locked
WORKDIR /src

FROM chef AS plan
COPY . .
RUN cargo chef prepare --recipe-path recipe.json

FROM chef AS build
COPY --from=plan /src/recipe.json .
RUN cargo chef cook --release -p fmm-server --recipe-path recipe.json
COPY . .
COPY --from=web /src/web/build web/build
RUN SQLX_OFFLINE=true cargo build --release --locked -p fmm-server

FROM debian:trixie-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates tini \
 && rm -rf /var/lib/apt/lists/* \
 && groupadd -g 845 fmm \
 && useradd -u 845 -g 845 -d /data -s /usr/sbin/nologin fmm \
 && mkdir /data \
 && chown fmm:fmm /data
COPY --from=build /src/target/release/fmm-server /usr/local/bin/fmm-server
USER 845:845
ENV FMM_DATA_DIR=/data \
    FMM_HTTP__ADMIN_LISTEN=0.0.0.0:8080 \
    FMM_HTTP__ALLOW_INSECURE_ADMIN=true
VOLUME /data
EXPOSE 34197/udp 34197/tcp 8080/tcp 443/tcp
HEALTHCHECK --interval=30s --timeout=5s CMD ["fmm-server","healthcheck"]
STOPSIGNAL SIGTERM
ENTRYPOINT ["/usr/bin/tini","--","fmm-server"]
CMD ["serve"]
```

- **`.dockerignore`** : `target/`, `web/node_modules/`, `web/build/`, `.git/` [C-P2-5].
- **Construction** : en CI, l'image est construite **nativement** sur chaque architecture (runners x86_64 et arm64), puis assemblée avec `docker buildx imagetools create`. Pas de QEMU [F13].
- **Image Debian (glibc)** : obligatoire pour le headless. La base est `debian:trixie-slim` : le headless arm64 2.1 exige GLIBC_2.38 et ne démarre pas sur bookworm (2.36). Le x64 n'exige que GLIBC_2.30 (spike).
- **Utilisateur** : non root, UID 845. `--user` est surchargeable tant que `/data` reste accessible en écriture.
- **arm64** : le headless 2.0 n'existe pas en arm64. L'image arm64 refuse proprement les branches < 2.1.
- **Landlock** : il fonctionne dans le profil seccomp par défaut des Docker récents. Sinon, le tableau de bord affiche un avertissement.
- **Port 443 en non-root** : mapper `443:8443` avec `tls.listen = 0.0.0.0:8443`.

`deploy/compose.yaml` :

```yaml
services:
  fmm:
    image: ghcr.io/<owner>/fmm-server:0.2      # étiquette majeure épinglée, pas :latest [S10]
    restart: unless-stopped
    stop_grace_period: 150s
    ports:
      - "34197:34197/udp"          # jeu
      - "34197:34197/tcp"          # écouteur public (découverte, manifeste)
      - "127.0.0.1:8080:8080"      # administration : uniquement depuis l'hôte (ou via un proxy)
      # - "443:8443"               # HTTPS intégré (tls.mode = acme)
    volumes:
      - fmm-data:/data
      # - fmm-backups:/backups     # + FMM_BACKUP_DIR=/backups pour un volume de sauvegardes séparé
    environment:
      TZ: Europe/Paris
volumes:
  fmm-data: {}
```

**Documentation Docker et utilisateurs Windows (Docker Desktop)** : c'est **la seule voie pour Windows**. Il n'y a pas de binaire serveur Windows.
- **Installation** : Docker Desktop avec le backend WSL2, puis `docker compose up -d` avec le fichier ci-dessus. L'administration est sur `http://localhost:8080`.
- **Volumes** : utiliser un **volume nommé** (`fmm-data`), **pas un bind mount de `C:\`**. drvfs/9p est lent (spike : `--create` en ~42 s avec l'installation sur un montage Windows, ~1 s sur un volume nommé) et ne garantit pas les liens physiques, ce qui recopierait les mods.
- **Pare-feu** : autoriser le pare-feu Windows sur UDP 34197 et TCP 34197.
- **Arrêt** :
  - avec compose : `docker compose down`, dont le délai de 150 s permet la sauvegarde ;
  - avec `docker run` : `--stop-timeout 150`, sinon le délai par défaut de 10 s s'applique, y compris au bouton Stop de Docker Desktop [C-P2-5].
- **Arrêts brutaux** [F20, S15] : quitter Docker Desktop, `wsl --shutdown`, une mise à jour ou un arrêt de Windows, la mise en veille peuvent couper la VM sans arrêt propre. La perte est bornée par l'autosave, à 5 min par défaut. On recommande des sauvegardes planifiées, et on rappelle le nettoyage des `*.tmp.zip` au démarrage.
- **Hôte ARM** (Windows ARM, Mac Apple Silicon) : la branche 2.0 n'existe pas en arm64. Il faut soit `--platform linux/amd64` (émulation lente), soit se limiter à la branche 2.1 et suivantes [C-P2-5].
- **Limitation de débit** : sous Docker Desktop, tous les clients arrivent avec l'IP de la passerelle de la VM. Une limite par IP devient alors globale. Les seuils de l'API publique sont donc relevés dans ce cas, et il faut mettre un reverse proxy devant pour un usage public [S20].
- **Sauvegarde des saves** : télécharger les saves et leurs sauvegardes par l'interface.

### 8.2 systemd (`deploy/fmm-server.service`)

```ini
[Unit]
Description=Factorio Mod Manager server
After=network-online.target
Wants=network-online.target

[Service]
Type=notify
User=fmm
Group=fmm
ExecStart=/usr/local/bin/fmm-server serve --config /etc/fmm-server/config.toml
StateDirectory=fmm-server
Environment=FMM_DATA_DIR=/var/lib/fmm-server
KillMode=control-group
TimeoutStopSec=180
Restart=on-failure
RestartSec=10
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
ReadWritePaths=/var/lib/fmm-server
# ReadWritePaths=/srv/fmm-backups          (si FMM_BACKUP_DIR)
# AmbientCapabilities=CAP_NET_BIND_SERVICE (seulement si HTTPS intégré sur 443)
LimitNOFILE=65536

[Install]
WantedBy=multi-user.target
```

- **`KillMode=control-group`** (choisi d'après le spike, au lieu de `mixed`) : lors d'un arrêt normal, SIGTERM va au manager **et** à Factorio. Le jeu sauvegarde ; le SIGINT que le manager envoie ensuite est un signal différent et ne gêne pas la sauvegarde (vérifié). Le manager attend la sortie du jeu dans le budget de `TimeoutStopSec` (§5.3). Les processus restants reçoivent SIGKILL en fin de délai.
- **Mort du manager** : avec `control-group`, le jeu reçoit SIGINT par PDEATHSIG et sa sauvegarde aboutit (spike, systemd 252). Avec `mixed`, systemd envoie tout de suite SIGKILL à tout le cgroup et rien n'est sauvegardé. La perte reste bornée par l'autosave, et la reprise (§3.9) relance la partie sur la save la plus récente [S14].
- **Hôte arm64** : le headless arm64 exige glibc ≥ 2.38 (Debian 13, Ubuntu 24.04). L'installation le vérifie avant de télécharger.
- **`Type=notify`** : crate `sd-notify`, `READY=1` une fois les écouteurs ouverts.
- **Livraison** : dans le `.deb` (cargo-deb, avec un `postinst` qui crée l'utilisateur) et dans le tar.gz avec `install.sh`. Le binaire est statique (musl) [C-P2-6].
- **Hôte partagé** : on recommande `hidepid=2` sur `/proc`, à cause du mot de passe RCON visible dans la ligne de commande [S16].

### 8.3 HTTP et HTTPS

**`config.toml`** :
```toml
data_dir = "/var/lib/fmm-server"
public_url = "https://mods.example.org"

[http]
admin_listen = "127.0.0.1:8080"
public_listen = "0.0.0.0:34197"      # par défaut : 0.0.0.0:<game.port> [F14]
trusted_proxies = ["127.0.0.1/32"]   # en réseau Docker : le sous-réseau du proxy
allow_insecure_admin = false

[tls]
mode = "off"            # off | acme | files
domains = ["mods.example.org"]
email = "…"
listen = "0.0.0.0:443"
cert = "…"
key = "…"

[game]
port = 34197
bind = "0.0.0.0"

[shutdown]
stop_timeout_s = 120
```

**Variables d'environnement** [C-P2-4] :
- les clés imbriquées s'écrivent avec un double souligné (`FMM_TLS__MODE`, `FMM_HTTP__ADMIN_LISTEN`) ;
- ordre de priorité : environnement > fichier > valeurs par défaut ;
- les secrets se passent de préférence par fichier : `FMM_SECRET_KEY_FILE`, `FMM_PORTAL_TOKEN_FILE`, secrets Docker. Une variable `FMM_SECRET_KEY` reste visible avec `docker inspect` [S19].

**Proxys de confiance** [S20] : `X-Forwarded-For` et `X-Forwarded-Proto` ne sont crus que depuis `trusted_proxies`. `X-Forwarded-For` se lit **de droite à gauche**, jusqu'à la première IP qui n'est pas un proxy de confiance.

- **Mode `off`** : le reverse proxy vise l'écouteur admin. Exemples fournis :
  - Caddy : `reverse_proxy 127.0.0.1:8080`, `flush_interval -1` pour le SSE ;
  - nginx : `proxy_buffering off`, `client_max_body_size 1g`.

  L'écouteur public reste en HTTP pour la découverte, et redirige en 308 vers `public_url`.
- **Mode `acme`** : `rustls-acme` avec `AcmeConfig::new(domains).contact_push(mailto).cache(DirCache::new(data/acme)).directory_lets_encrypt(true)`, monté sur `axum-server`.
  - Le challenge TLS-ALPN-01 **exige le port 443** joignable.
  - L'écouteur public sert `/.well-known/fmm-server.json` et des 308 vers https.
- **Mode `files`** : certificats fournis, rechargés au SIGHUP (`RustlsConfig::reload_from_pem_file`).

---

## 9. Sécurité et risques

| Risque | Mesures |
|---|---|
| **Zip bombs** (saves, mods, `.fmpack`) [S28] | Uploads en flux avec plafond (`DefaultBodyLimit` par route). Nombre d'entrées lu dans l'EOCD avant `ZipArchive::new`. En-tête de save borné (4 Mio bruts, 1 Mio décompressé ; lecture au-delà de `level.dat0` limitée à 8 entrées et 8 Mio). `store::read_zip` borné à 1 Mio et 2 Mio. `transfer::import` borné (manifeste, `mod-settings.dat`, total, nombre d'entrées). Patch et réécriture : 100 000 entrées au plus, 4 Gio décompressés au total, ratio de compression ≤ 200 par entrée. Les saves ne sont jamais extraites. |
| **Path traversal** | Aucun nom venu d'un zip, d'un manifeste ou de l'utilisateur ne sert de chemin. Blobs par SHA1, saves par ULID, fichier `main.zip` à nom fixe, slug validé. Noms de mod validés **côté serveur et côté client**, ce qui exclut `.` et `..`. Tar du headless durci (§5.9). Le garde-fou de `transfer::import` est conservé. |
| **Injection de commande** | `Command::args` uniquement, jamais de shell. Les `server-settings` sont sérialisés en JSON. Les messages de chat, noms de joueurs et raisons sont assainis (§5.10). |
| **Console et succès** [S5, C-P0-14] | Liste d'autorisations pour `operator`, après normalisation. Les 6 formes Lua plus `/editor` et `/cheat` sont réservées à `admin`, avec confirmation et audit. `/promote` et `/demote` sont réservés à `admin`. `allow_commands="admins-only"` par défaut. |
| **RCON** [S16] | Écoute sur 127.0.0.1, port aléatoire, propriétaire vérifié avant d'envoyer le mot de passe. Mot de passe aléatoire renouvelé à chaque démarrage, jamais exposé. La visibilité dans `/proc/<pid>/cmdline` est documentée (`hidepid=2`). |
| **Processus de jeu exposé sur Internet** [S7] | `env_clear()`. Landlock : aucun accès à la base ni aux clés, écriture seulement dans `saves/<id>/`. Installation en lecture seule, blobs en `0444`. Le jeu ne peut donc ni lire les secrets, ni modifier les packs, ni s'installer de façon persistante. |
| **Authentification** | Argon2id. Délai progressif par paire (IP, compte), lecture correcte de `X-Forwarded-For`. Sessions hachées, `__Host-` en https, changement de jeton à la connexion. CSRF (SameSite=Strict + Origin). En-têtes `CSP`, `X-Content-Type-Options`, `Referrer-Policy`, `frame-ancestors 'none'`. Jeton de setup à usage unique, comparé en temps constant, qui expire, et transaction `IMMEDIATE`. Le dernier owner est protégé. |
| **Exposition de l'admin** [S6, C-P0-11] | Écouteurs séparés. L'administration n'est jamais servie sur l'écouteur public. Login refusé en HTTP clair hors local ou proxy de confiance, sauf `allow_insecure_admin`. |
| **Secrets** (token portail, token matchmaking, webhook, mot de passe de jeu) [S18, S19] | Chiffrés en ChaCha20-Poly1305 avec la clé de `secret.key` (0600), ou fournis par fichier. Jamais renvoyés par l'API. Seul un owner peut les écrire. `err.without_url()` et le type `Redacted` évitent que le token du portail fuie dans les erreurs, l'audit, le SSE ou les logs. Un test vérifie qu'aucune erreur sérialisée ne contient le token. `server-settings.json` est en 0600, écrit à l'activation et supprimé après `Hosting game` : le spike confirme que le jeu ne le lit qu'au démarrage. **Limite** : la clé est sur le même volume ; on ne protège que les fuites de la base seule. |
| **Licences** | Le zip n'est servi que dans les cas de secours, avec `serve_public=1`. Licence affichée partout. Avertissement fort et case « je confirme avoir le droit » (`license_ack`) pour les licences `custom_*`, « Limited Distribution » ou « No editing », ainsi que pour tout mod patché. Seule la partie en cours est distribuée [S21]. On n'en fait pas un miroir public du portail. |
| **Mods modifiés malveillants** [S4, S31] | Classification par le client (vérifié, en conflit, invérifiable), sans lire `reason`. Réglage désactivé par défaut. Confiance attachée à la clé ed25519 du manager. SHA1 et taille imposés, `info.json` contrôlé. URLs relatives uniquement. Fichiers hors portail exclus de toute sélection automatique dans le bureau. Avertissement si le manager est en HTTP hors réseau local. Côté serveur, seuls les admins patchent, et c'est audité. |
| **Intégrité et authenticité de la distribution** [S30] | SHA1 vérifié pour chaque zip, y compris ceux du portail. Manifeste signé en ed25519, clé retenue à la première connexion. Changement de clé bloquant. Confirmation systématique de `fmm://join`. HTTPS recommandé, avec un avertissement dans le tableau de bord si `public_url` est en HTTP. |
| **Cohérence du manifeste** [S3, F6, C-P0-9] | Pour la save active, on publie ce qui tourne (`save_last_run`), avec un bloc `pending` séparé. ETag = SHA-256 du corps. Statut sur le portail revalidé chaque nuit. Pas de publication tant que la save n'est pas `ready`. |
| **CRC différent** | Mesure par le headless (`measure_crc`, activation), contexte inclus (réglages, DLC). Message « contenu Lua des étapes settings/data différent » : le spike montre que les réglages startup ne changent pas le CRC ; ils se comparent à part, via l'en-tête. Le manifeste publie le CRC. Le bureau signale « même version mais contenu différent » au lieu d'échouer au moment du join. |
| **Démarrage avec des mods incomplets** [S1] | Contrôle avant lancement à **chaque** démarrage. `mods/` construit de façon atomique. `build_profile` échoue si un mod manque. |
| **Perte de données** [C-P0-6, S2, S8, S17, S23] | SQLite transactionnel (`BEGIN IMMEDIATE`, `busy_timeout`). Démarrage sur le fichier le plus récent valide. Sauvegardes avec instantané complet, et diff qui porte sur le SHA1 et les réglages. Sauvegarde à chaud via un lien physique instantané. Contrôle de l'espace disque avant les opérations risquées. Rotation par save qui garde la dernière sauvegarde `pre_*`. Ramasse-miettes avec délai de grâce. `VACUUM INTO` chaque nuit. Arrêt propre dans le budget de l'hôte. Autosave à 5 min. `State::load` du bureau renvoie une erreur et garde `state.json.bak`. |
| **Montée de version** [S10] | Copie de la base avant migration. Refus si la base est plus récente que le binaire. `LAYOUT_VERSION`. Migrations publiées jamais modifiées. Bases témoins en CI. Étiquette Docker majeure épinglée. |
| **Concurrence** [S11, S25] | Acteur unique propriétaire de l'instance, réponses 202 ou 409. Téléchargements faits hors de la file. Compteur de génération. Jeton d'aperçu à usage unique. |
| **Crash du manager** [S9, S14] | Isolation des paniques. Reprise au démarrage (§3.9). Fichier PID vérifié par starttime et exe. |
| **Ressources** [S22] | Une seule instance jetable à la fois. Contrôle de la mémoire libre. `oom_score_adj=+1000` pour les vérifications. Plafond de jobs (4 téléchargements, 1 job d'instance). |
| **SSRF et abus** [S19, S20] | Webhook Discord analysé avec `url::Url` (liste d'hôtes exacte, pas de redirection). Requêtes vers le portail limitées aux noms validés. API publique limitée en débit. `/files` : plafond de flux simultanés par IP et de bande passante globale. |
| **Discord** [S36] | `allowed_mentions` vide, markdown échappé. |
| **Chaîne d'approvisionnement** | `cargo deny` (licences, dont Slint, et avis de sécurité), `cargo audit`, `npm audit --omit=dev`, images de base épinglées par digest en CI. |
| **Fuzzing** | `cargo-fuzz` sur `savefile::parse`, le codec RCON, `Version::parse_strict`, la lecture d'`info.json`, le parseur de `sha256sums`, `is_lua_command`, `is_achievement_breaking` et la validation de `PublicManifest`. |

---

## 10. Ordre d'implémentation

Tout est livré d'un coup, mais chaque étape se termine sur des tests au vert **et** sur un critère de fin vérifiable [C-P1-17]. Estimation relative : S = 1, M = 3, L = 5, XL = 8.

| # | Étape | Tests | Critère de fin | Est. |
|---|---|---|---|---|
| 0 | **Spike sur un vrai headless** 2.0.77 et 2.1.x, sous Linux ou WSL2 (`tools/spike/`). On y vérifie [F10, F11, C-P1-13] :<br>- format d'en-tête de `level.dat0` en 2.0 et 2.1 ; multi-flux ;<br>- `latest-releases` et `sha256sums` ; contenu de l'archive arm64 (`bin/arm64`) ;<br>- `--dump-data`, `--create`, `--sync-mods` (réglages startup) ;<br>- lignes `Checksum of` sur stdout ;<br>- formats de `/time` et `/players online` ;<br>- fragmentation RCON ; `--rcon-port 0` ;<br>- SIGINT et SIGTERM (sauvegarde ; second signal) ;<br>- relecture de `server-settings.json` ; commande à chaud pour la whitelist ; `--server-id` ;<br>- comportement de `KillMode=mixed` à la mort du processus principal. | Script reproductible | Fixtures commitées dans `tools/spike/fixtures/` ; les étapes 6a, 11 et 12 copient celles dont elles ont besoin dans `crates/*/tests/fixtures/`. Tableau « vérifié / repli choisi » pour chaque point, reporté dans ce plan (section « Résultats du spike »). **Fait** : `tools/spike/RESULTS.md`. | S |
| 1 | Workspace, `crates/fmm-desktop`, `default-members`, CI et release adaptées (`-p fmm-desktop` pour build et packager, version lue par `cargo metadata`), stub `cfg(unix)` du serveur | `cargo test` ; `cargo check --workspace` sous Windows ; release à blanc (`workflow_dispatch`) | Mêmes noms d'artefacts qu'en 0.1.9 sur les 4 cibles. CI verte sur les 3 OS. | S |
| 2 | `fmm-core` : version, changelog, savefile, util, validate | Tests existants déplacés | Le bureau compile contre `fmm-core`. Aucune régression. | S |
| 3 | store (index, origine, variantes et leur scan), modpack, sync (`build_profile` à base de liste, échec si `missing`, `mods.tmp`), transfer (borné), check | Tests existants + variantes + `missing` qui refuse + `mod-settings.dat` supprimé | `build_profile` sert les deux dispositions. Un `.fmpack` piégé est rejeté. | M |
| 4 | Façade `log`, portal et game_query dans core, trait `ModSource`, `without_url` et `Redacted` | Mock `ModSource` ; test « aucune erreur ne contient le token » ; tests réseau `#[ignore]` | Le token n'apparaît dans aucune erreur sérialisée. | S |
| 5 | Découpage de `factorio.rs` (installation / bureau) | Arborescence headless factice (x64 et arm64) | `detect_version` et `builtin_mods` marchent sur les deux archives du spike. | S |
| 6a | **Corrections du cœur, partie 1** : savefile (`level.dat0` d'abord, CRC, réglages startup de l'en-tête, lecture bornée, version minimale 2.0), `Version::parse_strict`, `State::load` qui renvoie une erreur | Fixtures du spike, cas « level-init périmé », état corrompu → erreur, `FMM_TEST_SAVE` optionnel | Les en-têtes 2.0 et 2.1 réels donnent le bon `[(name, version, crc)]`. | M |
| 6b | **Corrections du cœur, partie 2** : 404 et absents de `namelist`, `license` et `deprecated`, `VersionCatalog` et `nearest_candidate`, `GameDetails` tags et description, CRC dans game_query, lectures bornées, `download_verified` avec SHA1 obligatoire | Table de cas pour `nearest_candidate`, dont « 404 avec une seule version locale » et « 404 sans rien » | Les cas de la table passent. Plus aucun téléchargement sans SHA1. | M |
| 7 | Extraction d'`app.rs` vers `core::ops` (deps, updates, download, fetch avec classification, diff étendu), exclusion des fichiers hors portail ; le bureau est rebranché via des rappels | Unitaires avec mock du portail ; test « une 1.2.65000 n'est jamais la dernière » ; non-régression manuelle du bureau | Le bureau se comporte comme en 0.1.9 sur un scénario manuel écrit. | L |
| 8 | Erreurs et libellés structurés (codes + paramètres), table FR dans le bureau | Chaque code a une traduction | — | M |
| 9 | `fmm-api` : tous les DTO (§4.3), `AuditAction`, `SseEvent`, `PublicManifest`, génération `ts-rs` | Vérification du diff des types générés | `types.ts` est généré et à jour en CI. | S |
| 10 | Squelette de `fmm-server` : config (écouteurs admin et public, `FMM_*__`), sqlx (WAL, busy_timeout, migrations protégées, `LAYOUT_VERSION`), axum (timeouts par route, gzip hors SSE), auth, comptes, audit, setup, `rust-embed` avec `allow_missing`, SSE (`Last-Event-ID` global), `/healthz` | `tower::ServiceExt::oneshot` sur SQLite en mémoire : connexion, rôles, CSRF, délai progressif, expiration, setup concurrent, dernier owner, `/api/v1` refusé sur l'écouteur public, base plus récente refusée | Un owner se crée par le setup. Un viewer ne peut rien modifier. `/api/v1` est introuvable sur l'écouteur public. | L |
| 11 | Headless : releases, installation exacte ou de branche, SHA-256 obligatoire, tar durci, `exe_path`, `chmod a-w`, builtins, épinglage | Parsers sur fixtures ; tar piégé (lien physique, setuid, `..`) rejeté ; e2e `#[ignore]` sur le vrai headless | Installation 2.0 et 2.1 en x64 et 2.1 en arm64. Une archive piégée est refusée. | M |
| 12 | Superviseur (acteur unique, génération, 202/409), contrôle avant lancement, choix du fichier, RCON (port vérifié), parsing des logs, joueurs, arrêt propre et budget, PDEATHSIG avec `Handle::enter`, fichier PID, `env_clear`, Landlock, isolation des paniques, reprise au démarrage (§3.9) | **`fake-factorio`**, construit sur les fixtures du spike : démarrage, arrêt, crash → relance sur l'autosave, crash du manager → reprise, `mods/` incomplet → refus, PID réutilisé → aucun signal, Landlock qui refuse la lecture de `fmm.db` | Aucun démarrage possible avec un mod manquant. Un crash relance sur l'autosave la plus récente. Le jeu ne lit pas `secret.key`. | XL |
| 13 | Dépôt de blobs (0444), import portail et upload, `hash_mismatch` ou patch (réversion), ramasse-miettes par marquage et balayage | Réversion puis relecture (`info.json` et dossier), bornes u16, déduplication, zip bomb rejetée, blob référencé par un backup conservé | Un blob utilisé par une copie n'est jamais supprimé. | M |
| 14 | Saves : upload (déplacement avant analyse, privée par défaut), version ≥ installation, `save_resolutions`, `nearest_candidate`, `measure_crc`, DLC par save, packs figés ou partagés, révisions, impact, comparaison, `--sync-mods` ou parseur des réglages, `PUT /saves/{id}/file`, suppression | Mock du portail (mod supprimé, version supprimée, déprécié) ; save plus récente que l'installation ; scénarios de bout en bout avec `fake-factorio` | Une save avec 1 mod supprimé, 1 version supprimée et 1 hash différent arrive en `ready` après les choix de l'admin, avec les CRC en base. | L |
| 15 | Activation, construction atomique de l'instance, sauvegardes `pre_*` avec instantané, jeton d'aperçu complet, `save_last_run`, capture des CRC | `fake-factorio` : bascule A → B ; jeton expiré, réutilisé ou périmé → 409 | Une bascule A → B crée `pre_mods`. `mods/` ne contient que les liens attendus. CRC et `save_last_run` en base. Audit et Discord émis. | M |
| 16 | Mises à jour avec alertes, planificateur nocturne, revalidation du statut sur le portail, propositions, headless en attente (jamais sur un redémarrage automatique) | Horloge injectée (`tokio::time::pause`) ; mod disparu → `source=server` ; aucune application | Aucune proposition appliquée seule. Une disparition du portail change l'ETag. | M |
| 17 | Nouvelle partie, migration de branche, restauration d'une sauvegarde (§3.8), retéléchargement d'une installation retirée | Arguments vérifiés avec `fake-factorio` ; restauration après migration ; e2e réel en CI de nuit | Une migration ratée se restaure en un clic (pack, branche, réglages, DLC rétablis). | L |
| 18 | Joueurs (fusion à trois sources, liste d'autorisations, noms validés), server-settings globaux + surcharge, Discord (URL analysée, sans redirection, sans mentions, locale), métriques, autosaves et sauvegardes planifiées par save (lien physique instantané), rotation par save, contrôle de l'espace disque | Faux webhook (axum local) ; rotation ; réconciliation avec ban en jeu puis crash ; `/c` refusé à un operator sous toutes ses formes | Un operator ne peut exécuter aucune commande Lua. La dernière sauvegarde `pre_*` survit à la rotation. | M |
| 19 | API publique : écouteur public, `/.well-known`, manifeste de la partie en cours (`save_last_run` + `pending`, ETag hash, signature ed25519), `/files` (cas de secours et `serve_public`), page `/join` (FR/EN), export `.fmpack` sans zips | Seuls les fichiers référencés et publics sont servis ; ETag/304 ; signature valide ; aucune partie en cours → 503 ; limitation de débit | Un manifeste annonce toujours ce qui tourne. | M |
| 20 | Interface Svelte : tous les écrans, i18n, thème (parallélisable dès l'étape 10) | `svelte-check`, Vitest, Playwright contre `fmm-server` + `fake-factorio` (artefacts CI) | Parcours Playwright : setup, upload, résolution, activation, console, copie, restauration. | XL |
| 21 | HTTPS (acme, fichiers), proxys de confiance (`X-Forwarded-For` lu de droite à gauche), `__Host-` | Certificats auto-signés (`rcgen`) ; job CI facultatif avec Pebble | Login refusé en HTTP clair hors local ou proxy de confiance. | S |
| 22a | Bureau : client manager (validation, signature, confiance par clé), variantes du dépôt, classification et secours, abonnement et `ManagerDiffDialog`, garde-fou pour les mods modifiés | Unitaires `fetch::prepare` (vérifié, en conflit, invérifiable ; refusé ou accepté ; version voisine) ; manifestes hostiles (`../`, URL absolue, taille dépassée, clé changée) ; serveur axum de test | Un manifeste hostile ne déclenche aucune écriture hors du dépôt et aucun téléchargement non approuvé. | L |
| 22b | Bureau : handler `fmm://` (un seul argument), IPC par OS (pipe ou socket 0700), confirmation, contrôle de la version du jeu, rejoindre avec le pack abonné seul, enregistrement du protocole (NSIS, deb, AppImage, macOS `objc2`) | Unitaires `parse_join_url` ; test manuel sur les 3 OS | `fmm://join/<host>` ouvre une confirmation sur les 3 OS, puis rejoint la partie. | L |
| 23 | Empaquetage : Dockerfile, `.dockerignore`, images natives par architecture + `imagetools`, compose (étiquette `:0.2`, admin sur 127.0.0.1), systemd, `.deb`, tar.gz musl, docs (dont Windows / Docker Desktop) | Smoke test CI : `docker run`, healthcheck, `docker stop -t 150` avec sauvegarde vérifiée ; `systemd-analyze verify` | Images x86_64 et arm64 publiées sans QEMU. La doc Windows est validée sur une machine Docker Desktop. | M |
| 24 | Durcissement : fuzzing, revue de sécurité, `cargo deny` (Slint autorisée) | Campagnes de fuzzing courtes en CI | Aucun crash de fuzzing ouvert. Revue des points du §9 cochée. | M |

**Total ≈ 89 points**, contre 60 dans la première version. La hausse vient du spike, du découpage des étapes 6 et 22 [F23], et des mécanismes de reprise, d'isolation et de restauration.

**Dépendances**
- 0 → 6a, 11, 12 (fixtures).
- 1 → 2 → 3 → 4 → 5 → 6a → 6b → 7 → 8.
- 9 dépend de 6b.
- 10 dépend de 9.
- 11 dépend de 5 et 10.
- 12 dépend de 0, 10 et 11.
- 13 dépend de 6b et 10.
- 14 dépend de 12 et 13.
- 15 dépend de 14.
- 16 et 17 dépendent de 15.
- 18 dépend de 12.
- 19 dépend de 15.
- 20 dépend de 10, en parallèle de la suite.
- 21 dépend de 10.
- 22a dépend de 7, 9 et 19.
- 22b dépend de 22a.
- 23 dépend de 19 et 20.
- 24 vient en dernier.

**Chemin critique** : 0 → 1 → … → 6b → 7 → 10 → 12 → 14 → 15 → 19 → 22a → 22b → 23.

---

## Résultats du spike (étape 0)

Le spike a tourné sur les headless x64 2.1.25 et 2.0.77 (Debian 12 sous Docker), et sur l'arm64 2.1.25 (Debian 12 et 13). Le détail, les preuves et la façon de relancer les scripts sont dans [`tools/spike/RESULTS.md`](../../tools/spike/RESULTS.md). Les fixtures sont dans `tools/spike/fixtures/`.

| Point | Statut | Constat | Effet sur le plan |
|---|---|---|---|
| API `latest-releases` | vérifié | Clés `stable`/`experimental` → `headless`. `/api/releases` : 404. | §5.9 précisé. |
| `sha256sums` | vérifié | 91 versions x64, 9 arm64 ; sha256 des archives conformes. | Motif figé (§5.9). |
| URL `get-download` | vérifié | `linux64` et `linux-arm64` sans compte ; `linuxarm64` : 404. | Inchangé. |
| Dernière 2.0, arm64 en 2.0 | vérifié | 2.0.77 ; aucune 2.0 arm64. | `headless.arm64_unavailable` confirmé. |
| Archives x64 et arm64 | vérifié | Racine `factorio/`, `bin/x64` ou `bin/arm64`, `config-path.cfg` sans fin de ligne. | Inchangé. |
| Mods intégrés | vérifié | `recycler` dès 2.1 ; sans `mod-list.json`, tout est actif. | Toujours écrire `mod-list.json` (§5.9). |
| glibc, image bookworm | réfuté | arm64 2.1 exige GLIBC_2.38 : échoue sur bookworm, marche sur trixie. | Image `debian:trixie-slim` (§8.1) ; glibc ≥ 2.38 sur hôte arm64 (§8.2). |
| `--version` | vérifié | `Version: X (build N, linux64\|linux-arm64, headless)`. | Inchangé. |
| `--create` et montage Windows | vérifié | ~42 s via 9p, ~1 s sur volume nommé. | Doc Docker Desktop chiffrée (§8.1). |
| `factorio_version` entre branches | réfuté | 2.1 refuse un mod « 2.0 », et l'inverse. | Filtre par branche (§3.3, déjà prévu). |
| `--create` avec mods et `mod-list.json` | vérifié | Code 0 dans tous les cas. | Inchangé. |
| En-tête et `level.datN` | vérifié | En-tête dans `level.dat0` ; un flux zlib par entrée, 1 Mio max ; ordre du zip non fiable. | §1.3, §9, étape 6a précisés. |
| `savefile.rs` actuel | vérifié | Lit nom et version, saute le CRC. | Étape 6a inchangée. |
| `level-init.dat` périmé | vérifié | Garde l'état de la création. | `level.dat0` d'abord (§3.1). |
| Lignes `Checksum of` | vérifié | stdout seulement ; égales à l'en-tête. | Inchangé. |
| Ce qui change le CRC | réfuté | Seuls `settings*.lua` et `data*.lua` ; pas les réglages startup, ni les DLC, ni `control.lua`. | Message corrigé (§3.1, §9) ; commentaire sur `mod_crcs.context` (§2.2). |
| Réglages startup dans l'en-tête | vérifié | Property tree juste après la liste des mods. | Source principale (§3.1, étape 10). |
| `--dump-data` | vérifié | ~3 s, `data-raw-dump.json` ~30 Mo. | §3.1 et §3.4 : plus conditionnel. |
| `--sync-mods` | vérifié | Recopie les réglages startup ; code 0 même si un mod manque. | Rétrogradé en vérification croisée (§3.1). |
| `--start-server` avec mods différents | réfuté | Aucun avertissement du jeu. | Le contrôle avant lancement est la seule protection (§5.1). |
| `mod-settings.dat` | vérifié | Version + property tree ; fichier écrit par un outil accepté. | Fixtures pour l'étape 6a. |
| stdin | vérifié | EOF journalisé, sans arrêt. | Inchangé. |
| Lignes de démarrage | vérifié | `Hosting game at`, puis `Starting RCON interface at`. | Attente de RCON prêt (§3.2, §5.4). |
| `--rcon-port 0` | réfuté | Marche en 2.1.25 ; `--rcon-bind …:0` refusé en 2.0.77. | Port choisi par le manager (§5.2). |
| Sorties RCON | vérifié | `/admins` vide ; `/server-save` répond avant `Saving finished`. | §3.3, §5.7. |
| `/players` avec joueurs, JOIN/LEAVE | repli | Aucun client au spike. | À figer à l'étape 12 (§5.4). |
| Fragmentation RCON | réfuté | Aucune, même à 5 Mo ; sentinelle sans réponse. | Un paquet par requête (§5.2). |
| `/sc`, `/c` | vérifié | 1re commande Lua refusée ; à renvoyer. | §5.6 précisé. |
| Format de `/time` | vérifié | `1 hour, 1 minute and 3 seconds` ; vide sous 1 s et en pause auto. | Parsing par jetons (§5.6). |
| Listes à chaud | vérifié | Fichiers réécrits aussitôt ; sans fichier, whitelist en mémoire seulement. | §5.7 précisé. |
| `--use-server-whitelist <bool>` | réfuté | `=false` fait sortir le jeu (code 1). | Option sans valeur, jamais `false` (§5.1). |
| `server-settings.json` à chaud | réfuté | Lu au démarrage seulement. | Suppression après démarrage confirmée (§9). |
| `--server-id` | repli | Pas de fichier pour une partie privée. | À vérifier à l'étape 12 (§5.1). |
| SIGINT, SIGTERM, SIGHUP, `/quit` | vérifié | Sauvegarde dans le fichier chargé, code 0. | §5.3 confirmé. |
| Second signal | vérifié | Identique : sortie immédiate, `*.tmp.zip` tronqué ; différent : sans effet. | §5.3 précisé. |
| Blocage après SIGINT | vérifié | Vu une fois en 2.0.77 ; non reproduit en 36 essais. | SIGKILL après délai indispensable (§5.3). |
| Autosaves, `load-latest` | réfuté | `load-latest` prend un `*.tmp.zip` et échoue. | « Équivalent » retiré (§5.1). |
| PDEATHSIG | vérifié | Sauvegarde en ~0,3 s. | Inchangé. |
| Docker tini → manager → jeu | vérifié | `docker stop` sauvegarde ; `kill -9` du manager : pas de sauvegarde. | §5.1 précisé. |
| systemd `KillMode` | réfuté | `mixed` tue le jeu sans sauvegarde à la mort du manager ; `control-group` non. | `KillMode=control-group` (§8.2). |
| Protocole RCON | vérifié | Auth, id -1, connexions multiples, UTF-8. | Inchangé. |
| Reproductibilité | vérifié | Tous les scripts repassent depuis zéro. | — |
| Relance arm64 | repli | Émulation arm64 indisponible au dernier passage. | Relancer sur un hôte arm64 (étapes 11 ou 23). |

---

## 11. Questions qui bloquent vraiment

1. ~~Compte factorio.com sur le serveur~~ **Tranché** : l'admin choisit à la configuration entre (a) coller un **token** (chiffré au repos) et (b) saisir **identifiant + mot de passe**. Dans le cas (b), le serveur obtient le token via l'API de connexion de factorio.com ; le mot de passe est conservé chiffré pour renouveler le token s'il est révoqué. Les deux secrets sont modifiables par un owner seulement et n'apparaissent jamais dans les erreurs ni le journal.
2. ~~Politique de redistribution~~ **Tranché** : (b) avertir et laisser l'admin décider. Les mods dont la licence limite la redistribution (« Limited Distribution », « No editing » pour les patchs) ne sont servis en secours qu'après confirmation explicite (`license_ack`), consignée dans le journal des actions.
3. ~~Accès aux publications~~ **Tranché** : on ne peut récupérer la liste des mods que de la partie **actuellement en cours**. Pas d'interrupteur public/privé, pas de publication non listée ; quand le serveur de jeu est arrêté, l'API publique répond `503 server.not_running`.

Toutes les questions bloquantes sont tranchées.

**Points que je tranche dans ce plan**, sans les poser comme questions :
- **Plateformes** : aucun serveur Windows natif. Les utilisateurs Windows passent par Docker Desktop.
- **Réseau** :
  - port TCP du jeu (34197 par défaut) comme port connu, servi par un **écouteur public distinct** ;
  - administration sur 127.0.0.1:8080 ou derrière TLS ;
  - SSE plutôt que WebSocket ;
  - port RCON aléatoire.
- **Données** :
  - DLC **par save**, conformément au CdC ;
  - seule la partie **en cours** est distribuée ;
  - version minimale prise en charge : 2.0 ;
  - SQLite ;
  - listes de joueurs globales.
- **Headless** :
  - canal stable par défaut ;
  - installation de la version exacte quand une save est plus récente ;
  - bascule au prochain démarrage voulu par un admin, jamais lors d'un redémarrage automatique.
- **Distribution** :
  - « hash différent » servi à version égale, au choix de l'admin, avec le garde-fou côté joueur ;
  - manifeste signé en ed25519, avec la clé retenue à la première connexion.
- **Divers** : UPS estimé par `/time`, avec `/sc` seulement sur demande explicite.

---

## Critiques écartées

- **F8 (supprimer le cas « hash différent » et tout re-versionner)** : écartée. Le CdC liste explicitement ce cas de secours. Il est conservé (`reason=hash_mismatch`, choix de l'admin), et le garde-fou côté client couvre le risque.
- **C-P0-2, en partie (même version par défaut « quand le zip correspond au CRC »)** : retenue comme recommandation affichée, pas comme choix automatique. L'admin choisit entre servir tel quel et patcher.
- **C-P0-7, affirmation qu'un écart de CRC entre l'en-tête et le serveur empêche les joueurs de rejoindre** : inexacte. Le join compare le client au serveur, et le SHA1 distribué le garantit. L'écart reste un état à acquitter dans l'analyse, pas un blocage.
- **C-P0-3, alternative « les DLC font partie du pack »** : écartée, car contraire au CdC (DLC par save). C'est `save_builtins` qui est retenu.
- **C-P0-11, en partie (l'écouteur public ne sert que `/.well-known` et des 308)** : trop restrictive pour une installation en HTTP sans proxy. L'écouteur public sert aussi `/api/public` et `/join` quand `public_url` le désigne, et jamais `/api/v1`.
- **S7, en partie (UID distinct pour le jeu sous systemd)** : écartée. Il faudrait que le manager ait CAP_SETUID ou tourne en root, ce qui est incompatible avec `NoNewPrivileges`. Landlock, `env_clear()` et les permissions en lecture seule couvrent le même besoin.
- **S22, en partie (`oom_score_adj` négatif pour le jeu)** : écartée. Il faudrait CAP_SYS_RESOURCE. On se limite à `+1000` pour les instances de vérification.
- **S16, en partie (« `--rcon-port 0` à partir de 2.1.25 » présenté comme acquis)** : écartée. Le spike confirme le port 0 en 2.1.25, mais 2.0.77 refuse `--rcon-bind 127.0.0.1:0`. Par défaut : port aléatoire libre choisi par le manager, dont on vérifie le propriétaire.
- **F17, en partie (lecture RCON systématique jusqu'à un délai d'inactivité)** : écartée. Le spike n'observe aucune fragmentation, même à 5 Mo.
