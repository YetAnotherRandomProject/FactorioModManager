# Spike headless (étape 0 du plan serveur manager)

Scripts qui vérifient sur un vrai serveur headless Factorio les hypothèses de
`docs/server-manager/PLAN.md`, et qui figent des fixtures dans `fixtures/<sujet>/`.

## Lancer

Tout tourne dans un conteneur Debian 12 (glibc 2.36), dépôt monté sur `/repo` :

```sh
tools/spike/in-docker.sh tools/spike/00-prepare.sh        # versions, sha256sums, archives, --version, --create
tools/spike/in-docker.sh tools/spike/01-create-timing.sh  # temps de --create selon l'emplacement
FMM_SPIKE_PLATFORM=linux/arm64 FMM_SPIKE_BASE=debian:13-slim \
  tools/spike/in-docker.sh tools/spike/02-arm64-smoke.sh  # headless arm64 sous qemu
```

- `in-docker.sh` construit l'image `fmm-spike:<tag>` depuis `Dockerfile` (reconstruite si le
  Dockerfile ou la base change ; repli sur l'image de base + installation à la volée sinon).
  Conteneur `--init --rm`, toujours supprimé à la sortie. Variables :
  `FMM_SPIKE_TIMEOUT` (s, défaut 3600), `FMM_SPIKE_PLATFORM` (ex. `linux/arm64`),
  `FMM_SPIKE_BASE` (défaut `debian:12-slim`), `FMM_SPIKE_DOCKER_ARGS`, `FMM_SPIKE_BIND_CACHE=1` ;
  toute variable `SPIKE_*` est transmise.
- Sous Git Bash (Windows), le lanceur force `MSYS_NO_PATHCONV=1` et monte un chemin `C:/...`.
- **Cache sous Docker Desktop** : `tools/spike/.cache` est masqué dans le conteneur par le volume
  nommé `fmm-spike-cache` (partagé entre conteneurs, x64 et arm64). Lire les ~5 500 fichiers de
  `data/` à travers le montage Windows fait passer un `--create` de ~1 s à ~45 s.
  `FMM_SPIKE_BIND_CACHE=1` revient au dossier du dépôt. Sous Linux, le dossier du dépôt est utilisé.
- Le headless **arm64 2.1 exige GLIBC_2.38** : il ne démarre pas sur Debian 12, utiliser
  `FMM_SPIKE_BASE=debian:13-slim`. Le x64 (2.0 et 2.1) n'exige que GLIBC_2.30.
- Les scripts marchent aussi directement sous Linux (`bash tools/spike/00-prepare.sh`), s'il y a
  `curl`, `xz`, `python3`.

## Bibliothèque (`lib.sh`)

```sh
. tools/spike/lib.sh
dir=$(fetch_headless stable)        # ou 2.1.25, experimental, latest-2.0 ; 2e arg x64|arm64
exe=$(headless_exe "$dir")          # bin/*/factorio, jamais bin/x64 supposé
wd=$(spike_workdir mon-test)        # .work/mon-test/ vide (montage du dépôt, visible de l'hôte)
cfg=$(write_config "$dir" "$wd")    # config.ini : write-data=$wd, l'installation reste intacte
"$exe" --config "$cfg" --create "$wd/saves/test.zip"
```

Chaque archive est vérifiée contre le `sha256sums` officiel avant extraction ; le cache est
protégé par un verrou (`flock`) pour les conteneurs concurrents.

## Saves, CRC, réglages startup (`saves.sh`, `savetool.py`)

```sh
tools/spike/in-docker.sh tools/spike/saves.sh            # 2.0.77 et stable (~3 min) ; ou : saves.sh 2.1.25
tools/spike/savefile-rs-check.sh                         # sur l'hôte : passe les saves au vrai savefile.rs
```

Mods locaux de `fixtures/mods/` ; résultats dans `fixtures/saves/<version>/report.txt` (tous les
cas : `--create`, sensibilité du CRC, `--dump-data`, `--sync-mods`, `--start-server` avec une
configuration différente de la save). `savetool.py` (Python standard) : zips de mods,
`mod-list.json`, lecture/écriture de `mod-settings.dat` (property tree), analyse d'en-tête
(`save-info`, `brief`). En-tête observé, identique en 2.0.77 et 2.1.25 (`level.dat0` inflaté) :

| Offset | Contenu |
|---|---|
| 0 | version de carte, 4 × u16 (2.0.77-0, 2.1.25-10) |
| 8 | u8, chaîne campagne (vide), nom du niveau `freeplay`, mod du scénario `base`, ... |
| 32 | version du jeu, 3 × opt_u16 + build u32 (84539, 88022), puis 5 octets (`01 00 00 a0 00`) |
| 44 | liste des mods : opt_u32 nombre ; par mod : chaîne (opt_u32 + octets), 3 × opt_u16, **CRC u32 LE** |
| fin + 0 | u32 : empreinte des réglages startup (égale pour des réglages égaux ; pas un CRC32 du tree) |
| fin + 4 | property tree (dict) des **réglages startup** : `{nom: {"value": v}}` |

`level.datN` : un flux zlib par entrée, 1 Mio inflaté par entrée ; `level-init.dat` n'est pas en
zlib (deflate du zip) et garde l'état **de la création** de la partie.

## Processus, RCON, signaux (`process.sh`, `rcon.py`, `fakemgr.py`)

```sh
tools/spike/in-docker.sh tools/spike/process.sh 2.1.25          # tous les scénarios (~9 min ; code 1 si un scénario échoue)
tools/spike/in-docker.sh tools/spike/process.sh 2.0.77 frag lists  # ou une sélection
tools/spike/process-systemd.sh 2.1.25    # sur l'hôte : KillMode=mixed|control-group (systemd en PID 1)
tools/spike/process-docker.sh 2.1.25     # sur l'hôte : tini -> manager -> jeu, docker stop / kill -9
tools/spike/in-docker.sh tools/spike/sigint2-repro.sh   # répétition du double SIGINT (2.0.77 et stable, ~2 min)
```

Scénarios de `process.sh` : `startup rcon0 frag lists settings sigint sigterm sighup quit sigint2
sigmix timefmt kill9 autosave pdeathsig joinfmt wlsave autopause auth`. Résultats dans `fixtures/process/<version>/`
(chemins remplacés par `<install>` et `<wd>`, mot de passe RCON par `<rcon-password>`).

Second SIGINT : normalement « Received second SIGINT, terminating immediately » (code 1, `main.tmp.zip`
tronqué). Une fois (2.0.77, machine chargée), le jeu s'est **bloqué** après le 1er SIGINT, sans rien
journaliser, jusqu'au SIGKILL de 300 s (`fixtures/process/2.0.77/sigint2-hang.summary.txt`) ; non
reproduit sur 36 essais de `sigint2-repro.sh` (`fixtures/process/sigint2-repro.txt`).

- `rcon.py` : client Source RCON en Python standard (CLI et bibliothèque) ; `--json`/`--raw-out`
  donnent les paquets reçus (id, taille, instant) et les segments TCP ; `--sentinel` essaie
  l'astuce du paquet vide de type 0.
- `fakemgr.py` : faux manager conforme au plan (§5.1/§5.3) : pas de shell, `process_group(0)`,
  stdin en pipe, `PR_SET_PDEATHSIG=SIGINT` + contrôle de `getppid()`, SIGTERM/SIGINT → un seul
  SIGINT au jeu, budget puis SIGKILL.

## Dossiers

| Dossier | Contenu | Git |
|---|---|---|
| `.cache/` | archives `.tar.xz`, installations `factorio-<version>[-arm64]/`, `sha256sums.txt` | ignoré |
| `.work/` | dossiers d'écriture des essais (saves, logs) | ignoré |
| `fixtures/<sujet>/` | petites fixtures (logs, sorties RCON, listings, petits fichiers) | commité |
| `fixtures/mods/` | petits mods locaux fabriqués pour les essais | commité |

Aucun identifiant factorio.com n'est utilisé (le headless se télécharge sans authentification).
