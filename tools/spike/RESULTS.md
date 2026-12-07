# Résultats du spike headless (étape 0)

Ce fichier résume ce que le spike a vérifié sur un vrai serveur headless Factorio, point par point,
avec la preuve et l'effet sur `docs/server-manager/PLAN.md`. Les chemins de preuve sont relatifs à
`tools/spike/`. Le mode d'emploi détaillé des scripts est dans `README.md`.

Statuts :
- **vérifié** : l'hypothèse du plan est observée, avec une preuve ;
- **réfuté** : l'hypothèse du plan est fausse ; le constat dit ce qui est vrai ;
- **repli** : impossible à vérifier ici ; un repli est proposé.

## Relancer le spike

Prérequis : Docker (Docker Desktop sous Windows, backend WSL2), ou un Linux avec `curl`, `xz` et
`python3`. Aucun compte factorio.com : le headless se télécharge sans authentification, et aucun
identifiant de joueur n'est lu. Les mods de test sont fabriqués dans `fixtures/mods/`.

```sh
# Dans un conteneur debian:12-slim, dépôt monté sur /repo (sous Git Bash : MSYS_NO_PATHCONV=1, géré par le lanceur)
tools/spike/in-docker.sh tools/spike/00-prepare.sh        # latest-releases, sha256sums, archives, --version, --create (~1 min)
tools/spike/in-docker.sh tools/spike/01-create-timing.sh  # temps de --create selon l'emplacement de l'installation
tools/spike/in-docker.sh tools/spike/saves.sh             # en-tête, CRC, --dump-data, --sync-mods, --start-server (~3,5 min)
tools/spike/savefile-rs-check.sh                          # sur l'hôte : passe les saves au savefile.rs actuel
tools/spike/in-docker.sh tools/spike/process.sh 2.1.25    # RCON, signaux, listes, autosaves (~9 min ; code 1 si un scénario échoue)
tools/spike/in-docker.sh tools/spike/process.sh 2.0.77    # idem en 2.0 (~14 min)
tools/spike/process-docker.sh 2.1.25                      # sur l'hôte : tini -> manager -> jeu, docker stop / kill -9
tools/spike/process-systemd.sh 2.1.25                     # sur l'hôte : KillMode=mixed et control-group (systemd en PID 1)
tools/spike/in-docker.sh tools/spike/sigint2-repro.sh     # répétition du double SIGINT (~2 min)
FMM_SPIKE_PLATFORM=linux/arm64 FMM_SPIKE_BASE=debian:13-slim \
  tools/spike/in-docker.sh tools/spike/02-arm64-smoke.sh  # headless arm64 (émulation qemu, ou hôte arm64)
```

- Les archives et installations vont dans `.cache/` (ou le volume Docker `fmm-spike-cache`), les
  dossiers d'essai dans `.work/`. Les deux sont ignorés par git.
- Chaque archive est vérifiée contre le `sha256sums` officiel avant extraction.
- Toujours ajouter les scripts avec `git add --chmod=+x tools/spike/*.sh`.
- Les conteneurs sont lancés avec `--rm` ; vérifier à la fin qu'il ne reste aucun conteneur `fmm-spike`.

## Versions testées

| Élément | Valeur |
|---|---|
| Headless x64 stable | 2.1.25 (build 88022, carte 2.1.25-10) |
| Headless x64 dernière 2.0 | 2.0.77 (build 84539, carte 2.0.77-0) |
| Headless arm64 | 2.1.25 (lecture de l'archive et du binaire ; exécution lors d'un passage précédent) |
| Expérimental au moment du spike | 2.1.26 (non testé) |
| Conteneurs | debian:12-slim (glibc 2.36), debian:13-slim pour l'arm64 |
| systemd | 252 (Debian 12, systemd en PID 1 dans un conteneur) |
| Hôte | Windows 11, Docker Desktop (WSL2), décembre 2026 |

## Tableau des résultats

| Point | Statut | Constat | Preuve (fixture) | Impact sur le plan |
|---|---|---|---|---|
| API `latest-releases` | vérifié | JSON `{stable, experimental}` avec les clés `alpha`, `demo`, `expansion`, `headless` (stable 2.1.25, expérimental 2.1.26). `/api/releases` renvoie 404. | `fixtures/prepare/latest-releases.json`, `get-download-redirects.txt` | Lire `.stable.headless` et `.experimental.headless`. Ne pas utiliser `/api/releases`. |
| `sha256sums` officiel | vérifié | Une ligne `<sha256>  <fichier>`. 91 versions headless x64 (2.0.7 à 2.1.26), 9 arm64 (2.1.18 à 2.1.26). Les trois archives téléchargées correspondent. | `fixtures/prepare/sha256sums.summary.txt`, `sha256sums.headless.txt` | Motif `^factorio-headless_linux(-arm64)?_(\d+\.\d+\.\d+)\.tar\.xz$` (§5.9). |
| URL de téléchargement | vérifié | `get-download/<ver>/headless/linux64` et `.../linux-arm64` redirigent (302) vers `dl.factorio.com`, sans compte. `linuxarm64` (sans tiret) renvoie 404. `stable` et `latest` marchent aussi. | `fixtures/prepare/get-download-redirects.txt` | Inchangé (§5.9). |
| Dernière 2.0 ; pas d'arm64 en 2.0 | vérifié | Dernière 2.0 x64 : 2.0.77. Aucune 2.0 arm64 (`get-download/2.0.77/headless/linux-arm64` : 404). | `fixtures/prepare/versions.txt`, `get-download-redirects.txt` | Erreur `headless.arm64_unavailable` confirmée. |
| Contenu des archives x64 | vérifié | Racine unique `factorio/`, `bin/x64/factorio` (mode 755), `config-path.cfg`, `data/`. `recycler` n'existe qu'à partir de 2.1. `config-path.cfg` n'a pas de fin de ligne finale. | `fixtures/prepare/archive-x64-2.1.25.txt`, `archive-x64-2.0.77.txt`, `install-2.1.25.txt` | Inchangé. Le parseur de `config-path.cfg` accepte l'absence de fin de ligne. |
| Contenu de l'archive arm64 | vérifié | Même structure, `bin/arm64/factorio`, ELF aarch64 (`e_machine=183`). | `fixtures/prepare/archive-arm64-2.1.25.txt`, `archive-elf.txt` | Inchangé : chercher `bin/*/factorio`. |
| Mods intégrés (DLC) | vérifié | `data/*/info.json` : `quality` dépend de `recycler` (2.1), `space-age` déclare `+ quality >= 2.1.0`, `core` n'a pas de version. Sans `mod-list.json`, `--create` active tous les mods intégrés. | `fixtures/prepare/builtins-2.1.25/`, `builtins-2.0.77/`, `create-2.1.25.default-mod-list.json` | Lire `data/*/info.json` ; toujours écrire `mod-list.json`. |
| glibc et image Debian bookworm | réfuté | x64 : GLIBC_2.30 au plus, tourne sur Debian 12. arm64 2.1 : jusqu'à GLIBC_2.38, ne démarre pas sur Debian 12 (glibc 2.36), démarre sur Debian 13. | `fixtures/prepare/install-2.1.25.txt`, `arm64-smoke-2.1.25-debian-12.txt`, `arm64-smoke-2.1.25-debian-13.txt` | Image Docker sur `debian:trixie-slim` (§8.1). Hôte systemd arm64 : glibc ≥ 2.38 (§8.2). |
| `--version` | vérifié | `Version: 2.1.25 (build 88022, linux64, headless)`, `Map output version: 2.1.25-10` ; 2.0.77 : build 84539, carte 2.0.77-0. En arm64 : `linux-arm64` au lieu de `linux64`, mêmes CRC des mods intégrés qu'en x64. | `fixtures/prepare/version-2.1.25.txt`, `version-2.0.77.txt`, `arm64-smoke-2.1.25-debian-13.txt` | Regex de `detect_version` inchangée ; accepter `linux64` et `linux-arm64`. |
| Temps de `--create` selon l'emplacement | vérifié | Installation lue à travers le montage Windows (9p) : ~42 s. Installation sur ext4 (volume nommé) : ~1,1 s. Seul le dossier d'écriture sur le montage : ~3,8 s. Le jeu n'écrit que dans le dossier d'écriture. | `fixtures/prepare/create-timing-2.1.25-9p.txt`, `create-timing-2.1.25-ext4.txt`, `create-2.1.25.summary.txt` | Docker Desktop : `/data` sur un volume nommé (§8.1, déjà prévu). |
| `factorio_version` « 2.0 » accepté par 2.1 | réfuté | 2.1.25 refuse un mod `factorio_version: "2.0"` (code 1, « current: 2.1, required: 2.0 ») ; 2.0.77 refuse « 2.1 ». | `fixtures/saves/2.1.25/compat-factorio_version-2.0.log`, `fixtures/saves/2.0.77/report.txt` | Filtrer `factorio_version == branche` (§3.3, déjà le cas). |
| `--create` avec mods locaux et `mod-list.json` | vérifié | Code 0 dans les 4 cas (Space Age actif ou non, réglages par défaut ou non), sur les 2 versions. Ordre de l'en-tête = ordre de chargement. | `fixtures/saves/<v>/report.txt` § --create | Inchangé. |
| En-tête de save et découpage `level.datN` | vérifié | L'en-tête est au début de `level.dat0`. Chaque `level.datN` est **un seul** flux zlib, de 1 Mio décompressé au plus ; la carte continue dans `level.dat1…`. `level-init.dat` n'est pas en zlib. Offsets : version de carte (4 × u16) à 0, version du jeu et build à 32, nombre de mods à 44 ; par mod : nom, 3 × u16, CRC u32 LE. `level.dat1` a été vu rangé avant `level.dat0` dans le zip. | `fixtures/saves/2.1.25/level-split.json`, `fixtures/saves/2.0.77/level-split.json`, `report.txt` § découpage, `header-custom-sa.level.dat0.head.bin` | Lire `level.dat0` seul (un flux) ; pour aller plus loin, trier par N, pas par l'ordre du zip (§1.3, étape 6a). |
| `savefile.rs` actuel et liste des mods | vérifié | Lit nom et version (7 mods en 2.0.77, 8 en 2.1.25) mais saute le CRC. | `fixtures/saves/savefile-rs-real-save.txt` | Remplacer `r.skip(4)` par la lecture du CRC (étape 6a). |
| `level-init.dat` périmé | vérifié | `level-init.dat` garde l'état de la **création**. Après un changement de version de mod, `savefile.rs` renvoie l'ancienne version (1.0.0 au lieu de 1.1.0). | `fixtures/saves/<v>/save-stale-level-init.zip`, `header-stale-level-init.json`, `fixtures/saves/savefile-rs-real-save.txt` | Lire `level.dat0` d'abord (étape 6a). |
| Lignes `Checksum of` | vérifié | Sur stdout uniquement (8 lignes en 2.1.25, 7 en 2.0.77), aucune sur stderr. Valeurs égales à l'en-tête pour `--create`, `--start-server`, `--dump-data` et `--sync-mods`. | `fixtures/saves/<v>/report.txt`, `fixtures/saves/cross-version.txt` | Regex `Checksum of (\S+): (\d+)` confirmée. |
| Ce qui change le CRC d'un mod | réfuté | Le CRC change avec `data.lua` et `settings.lua`. Il ne change **pas** avec `control.lua`, un nouveau fichier Lua non chargé, la locale, le changelog, `info.json` (description, version), le re-zip, ni avec les **réglages startup** ni l'activation de Space Age. Les CRC des mods de test sont identiques en 2.0.77 et 2.1.25. | `fixtures/saves/2.1.25/report.txt` § sensibilité du CRC, `crc-*.log`, `fixtures/saves/cross-version.txt` | Message « Lua des étapes settings/data différent » (§3.1, §9). Les réglages startup se comparent à part, via l'en-tête. |
| Réglages startup dans l'en-tête | vérifié | Juste après la liste des mods : un u32 (empreinte), puis le property tree des réglages startup (`{nom: {"value": v}}`). Les réglages runtime-global ne sont pas dans l'en-tête (trouvés à ~120 Ko dans la carte). | `fixtures/saves/2.1.25/header-custom-sa.json` | Méthode principale pour retrouver les réglages startup (§3.1, étape 10). |
| `--dump-data` en headless | vérifié | Code 0 en ~2,6 s. Écrit `script-output/data-raw-dump.json` (~30 Mo) et `mod-settings-dump.json`. Lignes `Checksum of` identiques à `--create`. | `fixtures/saves/2.1.25/dump-data.summary.json`, `dump-data.log`, `report.txt` | Utilisable pour `measure_crc` et l'analyse des prototypes (§3.1, §3.4) ; supprimer `script-output/` ensuite. |
| `--sync-mods <save>` | vérifié | Recopie les réglages **startup** de la save dans `mod-settings.dat`. Les réglages runtime-global retombent aux valeurs par défaut. Un mod absent : le jeu interroge `mods.factorio.com`, puis met le mod à `enabled=false`, avec code 0 et « Mods synced ». Un mod d'une autre version reste actif sans message. | `fixtures/saves/2.1.25/report.txt` § --sync-mods, `sync-*.log` | Vérification croisée seulement. Ne jamais se fier au code de sortie ni à « Mods synced » (§3.1). |
| `--start-server` avec des mods différents de la save | réfuté | Aucun avertissement dans les 8 cas (mod manquant, autre version, `data.lua` modifié, réglages par défaut, DLC activés ou non). Le jeu charge, puis réécrit `level.dat0` avec la nouvelle configuration à l'arrêt. | `fixtures/saves/2.1.25/server-*.log`, `report.txt` § --start-server | Le contrôle avant lancement (§5.1) est la seule protection. |
| Format de `mod-settings.dat` | vérifié | Version (4 × u16), un octet 0, puis un property tree (dictionnaire de 3 entrées : startup, runtime-global, runtime-per-user). Le jeu accepte un fichier écrit par `savetool.py`. | `fixtures/saves/2.1.25/mod-settings.custom.dat`, `mod-settings.custom.json` | Fixtures prêtes pour un parseur et un écrivain Rust. |
| stdin du serveur | vérifié | stdin fermé : « Got EOF on stdin; closing » juste après `Hosting game`, sans arrêt du jeu. | `fixtures/saves/<v>/server-conforme.log` | Garder stdin en pipe ouvert (§5.1, déjà prévu). |
| Lignes de démarrage | vérifié | `Hosting game at IP ADDR:({0.0.0.0:34197})`, puis `Starting RCON interface at IP ADDR:({…})` (le numéro de ligne cpp change entre versions). Le mot de passe RCON est masqué `<private>` par le jeu dans « Program arguments ». | `fixtures/process/<v>/startup.stdout.log`, `startup.summary.txt` | Attendre `Starting RCON interface` (regex sans numéro de ligne) avant la 1re commande RCON (§3.2, §5.4). |
| `--rcon-port 0` / `--rcon-bind 127.0.0.1:0` | réfuté | 2.1.25 : port 0 et bind 0 marchent (port réel dans `ss`). 2.0.77 : `--rcon-bind …:0` est refusé (« --rcon-bind port must be specified », code 1), et le journal affiche le port 0 pour `--rcon-port 0`. `--rcon-port` écoute sur toutes les interfaces. | `fixtures/process/2.1.25/rcon0.summary.txt`, `fixtures/process/2.0.77/rcon0.summary.txt` | Le manager choisit lui-même un port libre et passe `--rcon-bind 127.0.0.1:<port>` (§5.2). |
| Sorties RCON des commandes courantes | vérifié | `/version` → `2.1.25` ; `/players online` → `Online players (0):` ; `/server-save` → `Saving the map` (avant `Saving finished`) ; `/admins` → corps vide même avec une liste d'admins ; `/help` ne liste que `/quit` et `/save`. | `fixtures/process/2.1.25/rcon-startup.txt`, `rcon-lists.txt` | Lire `server-adminlist.json` plutôt que `/admins` ; attendre `Saving finished` après `/server-save` (§3.3, §5.5, §5.7). |
| `/players` avec joueurs ; lignes JOIN/LEAVE | repli | Pas de client réel : seuls le format vide, les clés de locale (`player-joined-game`…) et les étiquettes du binaire (`BAN`, `LEAVE`, `PROMOTE`…) sont observés. | `fixtures/process/2.1.25/joinfmt.txt` | Figer ces formats à l'étape 12 avec un vrai client. |
| Fragmentation RCON | réfuté | Aucune : un seul paquet par commande, jusqu'à 5 000 001 octets de corps (77 segments TCP). Le paquet sentinelle (type 0 vide) ne reçoit jamais de réponse. Idem en 2.0.77. | `fixtures/process/<v>/frag.summary.txt`, `rcon-frag.jsonl` | Lire un paquet par requête, plafond relevé au-dessus de 4 Mio ; pas de sentinelle (§5.2). |
| `/sc`, `/c` et succès | vérifié | La 1re commande Lua d'une save est refusée (corps vide, WARNING « Please repeat the command ») ; la suivante s'exécute. La règle est gardée dans la save. `/c` est journalisée (`[COMMAND]`), `/sc` non. | `fixtures/process/<v>/frag.summary.txt` | Option UPS par `/sc` (§5.6) : renvoyer la commande la 1re fois. |
| Format de `/time` | vérifié | `2 seconds`, `29 minutes`, `1 hour, 1 minute and 3 seconds`. Corps vide sous 1 s, et corps vide avec `auto_pause` et 0 joueur. Les jours ne sont pas observés. | `fixtures/process/2.1.25/timefmt.summary.txt`, `timefmt-long.summary.txt`, `autopause.summary.txt` | Parser par jetons ; corps vide ou Δ = 0 : « en pause » (§5.6). |
| Whitelist, bans, admins à chaud | vérifié | `/whitelist add\|remove`, `/ban`, `/unban`, `/promote`, `/demote` réécrivent aussitôt les fichiers passés. `/whitelist enable\|disable` existe (corps vide, aucun fichier écrit). Sans `--server-whitelist`, la whitelist n'existe qu'en mémoire et est perdue au redémarrage (elle n'est pas dans la save). | `fixtures/process/<v>/lists.snapshots.txt`, `wlsave.summary.txt`, `rcon-lists.txt` | Toujours passer les fichiers. Effet de `/whitelist enable\|disable` sur un vrai client : étape 12 (§5.7). |
| `--use-server-whitelist <bool>` | réfuté | `--use-server-whitelist=false` avec `--server-whitelist` est refusé : « use-server-whitelist must be set when server-whitelist is set. », code 1. Les formes `--use-server-whitelist` (sans valeur), `… true` et `=true` marchent. `… false` (argument séparé) est accepté, mais son effet n'est pas observable sans client. | `fixtures/process/2.1.25/lists-flag.txt`, `fixtures/process/2.0.77/lists-flag.txt` | Ne jamais passer `false` (§5.1, §5.7). |
| `server-settings.json` relu à chaud | réfuté | Lu au démarrage seulement ; `/config set` change la valeur en jeu mais ne réécrit pas le fichier. | `fixtures/process/<v>/settings.summary.txt` | Changement effectif au prochain démarrage, ou par `/config set` en direct. Le fichier peut être supprimé après le démarrage (§9). |
| `--server-id` | repli | Option acceptée. Le fichier n'est pas créé pour un serveur privé ; un fichier existant est laissé intact. La création par le matchmaking public n'est pas testable sans compte. | `fixtures/process/<v>/settings.summary.txt`, `startup.summary.txt` | Vérifier à l'étape 12 avec une partie publique. |
| SIGINT, SIGTERM, SIGHUP, `/quit` | vérifié | Chacun sauvegarde dans le **fichier chargé**, puis le jeu sort avec le code 0. `/quit` ferme la connexion RCON sans réponse. | `fixtures/process/<v>/sigint.summary.txt`, `sigterm.summary.txt`, `sighup.summary.txt`, `quit.summary.txt` | §5.3 confirmé. |
| Second signal pendant la sauvegarde | vérifié | Deux signaux identiques : « Received second SIGINT/SIGTERM, terminating immediately », code 1, `main.tmp.zip` tronqué, `main.zip` intact. Deux signaux différents (SIGTERM puis SIGINT) : sauvegarde complète, code 0. | `fixtures/process/<v>/sigint2.summary.txt`, `sigmix.summary.txt`, `fixtures/process/sigint2-repro.txt` | Jamais deux fois le même signal ; nettoyer les `*.tmp.zip` au démarrage (§5.3). |
| Blocage après SIGINT (2.0.77) | vérifié | Vu **une fois** (hôte chargé) : après le 1er SIGINT, plus aucune ligne, ni sauvegarde ; processus vivant 300 s plus tard, tué par SIGKILL (code 137). Non reproduit en 36 essais. | `fixtures/process/2.0.77/sigint2-hang.summary.txt`, `fixtures/process/sigint2-repro.txt` | Le délai puis SIGKILL du §5.3 est indispensable ; reprendre ensuite sur la dernière save valide. |
| `kill -9`, autosaves, `--start-server-load-latest` | réfuté | Autosaves : en 2.1.25 à côté de la save chargée, en 2.0.77 dans `write-data/saves`. `--start-server-load-latest` prend le fichier le plus récent, **y compris un `*.tmp.zip`**, et échoue (code 1) s'il est illisible. | `fixtures/process/<v>/kill9.summary.txt`, `autosave.summary.txt` | Retirer « load-latest équivalent » ; garder le choix explicite (§5.1). |
| `PR_SET_PDEATHSIG=SIGINT` | vérifié | Manager tué par SIGKILL : le jeu reçoit SIGINT, sauvegarde et sort en ~0,3 s. | `fixtures/process/<v>/pdeathsig.summary.txt` | §5.1 confirmé. |
| Docker : tini → manager → jeu | vérifié | `docker stop` : sauvegarde complète, code 0, ~1,7 s. `kill -9` du manager : le conteneur s'arrête (137) avant la fin de la sauvegarde ; `main.zip` reste intact, `main.tmp.zip` vide. | `fixtures/process/<v>/docker-stop.txt`, `docker-kill9.txt` | Perte bornée par l'autosave si le manager meurt (§5.1, déjà prévu). |
| systemd `KillMode` à la mort du manager | réfuté | `mixed` + `kill -9` du manager : SIGKILL immédiat de tout le cgroup, aucune sauvegarde. `control-group` + `kill -9` : la sauvegarde par PDEATHSIG aboutit. Arrêt normal (`stop`) : sauvegarde complète dans les deux modes. | `fixtures/process/2.1.25/systemd-mixed-kill9.txt`, `systemd-control-group-kill9.txt`, `systemd-*-stop.txt` | `KillMode=control-group` dans l'unité (§8.2). |
| Protocole RCON | vérifié | Un seul paquet AUTH_RESPONSE ; id -1 si le mot de passe est faux ; commande avant authentification ignorée ; deux connexions simultanées servies ; UTF-8 sans perte. | `fixtures/process/<v>/rcon-auth.txt` | Codec du §5.2 confirmé. |
| Reproductibilité | vérifié | Tous les scripts repassent avec le code 0 depuis un cache et un `.work/` vides (sauf l'arm64, ligne suivante). | `README.md`, journaux des lancements | Aucun. |
| Relance de `02-arm64-smoke.sh` | repli | L'émulation arm64 de Docker Desktop n'était plus disponible au dernier passage (« exec format error »). Fixtures du passage précédent ; GLIBC_2.38 revérifié par lecture du binaire. | `fixtures/prepare/arm64-smoke-2.1.25-debian-12.txt`, `arm64-smoke-2.1.25-debian-13.txt` | Relancer sur un hôte arm64 natif (étapes 11 ou 23). |

## Limites

- Aucun client réel ne s'est connecté : `/players` avec joueurs, JOIN/LEAVE, effet de
  `/whitelist enable|disable` et `--server-id` restent à figer à l'étape 12.
- Le blocage après SIGINT n'a été vu qu'une fois ; sa cause est inconnue.
- Les fixtures restent dans `tools/spike/fixtures/`. Les étapes 6a, 11 et 12 copient celles dont
  elles ont besoin dans `crates/*/tests/fixtures/`.
