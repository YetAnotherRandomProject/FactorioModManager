# shellcheck shell=bash
# Fonctions communes du spike. A sourcer :  . "$(dirname "$0")/lib.sh"
#
# Principales fonctions (sorties utiles sur stdout, journal sur stderr) :
#   resolve_version <spec>          spec = X.Y.Z | stable | experimental | latest | latest-X.Y
#   fetch_archive <spec> [x64|arm64]   telecharge + verifie sha256 -> chemin de l'archive .tar.xz
#   fetch_headless <spec> [x64|arm64]  idem + extrait dans .cache/factorio-<version>[-arm64]/ -> chemin
#   headless_exe <install_dir>      chemin de l'executable (bin/*/factorio, jamais suppose bin/x64)
#   spike_workdir <nom>             (re)cree .work/<nom>/ vide -> chemin
#   write_config <install> <workdir>   ecrit <workdir>/config/config.ini (write-data=<workdir>) -> chemin
#   glibc_required <exe>            plus haute version GLIBC_x.y referencee par l'executable
#
# Aucune authentification : seules les URLs publiques de factorio.com sont utilisees.

SPIKE_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
SPIKE_CACHE=${SPIKE_CACHE:-$SPIKE_DIR/.cache}
SPIKE_WORK=${SPIKE_WORK:-$SPIKE_DIR/.work}
SPIKE_FIXTURES=$SPIKE_DIR/fixtures

FACTORIO_API_LATEST=https://factorio.com/api/latest-releases
FACTORIO_SHA256SUMS=https://factorio.com/download/sha256sums/
FACTORIO_GET_DOWNLOAD=https://factorio.com/get-download

log() { printf '[spike %s] %s\n' "$(date +%H:%M:%S)" "$*" >&2; }
die() { log "ERREUR: $*"; exit 1; }

_curl() { curl -fsSL --retry 3 --retry-delay 2 --connect-timeout 20 "$@"; }

# Fichier en cache plus recent que <max_age> secondes ?
_fresh() { [ -s "$1" ] && [ $(( $(date +%s) - $(stat -c %Y "$1") )) -lt "$2" ]; }

# JSON de https://factorio.com/api/latest-releases (cache 10 min).
latest_releases_json() {
    local f=$SPIKE_CACHE/latest-releases.json
    mkdir -p "$SPIKE_CACHE"
    if ! _fresh "$f" 600; then
        _curl -m 60 "$FACTORIO_API_LATEST" -o "$f.part" && mv "$f.part" "$f" || die "latest-releases inaccessible"
    fi
    cat "$f"
}

# Fichier sha256sums officiel (cache 1 h). Echo le chemin local.
sha256sums_file() {
    local f=$SPIKE_CACHE/sha256sums.txt
    mkdir -p "$SPIKE_CACHE"
    if ! _fresh "$f" 3600; then
        _curl -m 120 "$FACTORIO_SHA256SUMS" -o "$f.part" && mv "$f.part" "$f" || die "sha256sums inaccessible"
    fi
    echo "$f"
}

# Nom officiel de l'archive headless.
archive_name() { # <version> <arch>
    case "$2" in
        x64) echo "factorio-headless_linux_$1.tar.xz" ;;
        arm64) echo "factorio-headless_linux-arm64_$1.tar.xz" ;;
        *) die "architecture inconnue : $2" ;;
    esac
}

download_url() { # <version> <arch>
    case "$2" in
        x64) echo "$FACTORIO_GET_DOWNLOAD/$1/headless/linux64" ;;
        arm64) echo "$FACTORIO_GET_DOWNLOAD/$1/headless/linux-arm64" ;;
        *) die "architecture inconnue : $2" ;;
    esac
}

resolve_version() { # <spec> [arch]
    local spec=$1 arch=${2:-x64} sums branch v
    case "$spec" in
        [0-9]*.[0-9]*.[0-9]*) echo "$spec" ;;
        stable|experimental)
            latest_releases_json | python3 -c 'import json,sys; print(json.load(sys.stdin)[sys.argv[1]]["headless"])' "$spec" ;;
        latest) resolve_version experimental "$arch" ;;
        latest-[0-9]*.[0-9]*)
            branch=${spec#latest-}
            sums=$(sha256sums_file)
            local prefix
            prefix=$(archive_name X "$arch"); prefix=${prefix%X.tar.xz}
            v=$(awk -v p="$prefix" -v b="$branch" '
                    index($2, p b ".") == 1 && $2 ~ /\.tar\.xz$/ {
                        s = substr($2, length(p) + 1); sub(/\.tar\.xz$/, "", s)
                        if (s ~ /^[0-9]+\.[0-9]+\.[0-9]+$/) print s
                    }' "$sums" | sort -V | tail -n1)
            [ -n "$v" ] || die "aucune version $branch.x ($arch) dans sha256sums"
            echo "$v" ;;
        *) die "spec de version inconnue : $spec" ;;
    esac
}

# sha256 officiel d'une archive (vide si absente du fichier).
official_sha256() { # <archive_name>
    awk -v n="$1" '$2 == n { print $1; exit }' "$(sha256sums_file)"
}

_fetch_archive() { # <spec> [arch]
    local arch=${2:-x64} v name dst want got
    v=$(resolve_version "$1" "$arch")
    name=$(archive_name "$v" "$arch")
    dst=$SPIKE_CACHE/archives/$name
    want=$(official_sha256 "$name")
    mkdir -p "$SPIKE_CACHE/archives"
    if [ -z "$want" ]; then
        [ -n "${SPIKE_ALLOW_UNVERIFIED:-}" ] || die "$name absent de sha256sums (SPIKE_ALLOW_UNVERIFIED=1 pour forcer)"
        log "ATTENTION: $name absent de sha256sums, non verifie"
    fi
    if [ -s "$dst" ] && { [ -z "$want" ] || [ -e "$dst.ok" ]; }; then
        echo "$dst"; return 0
    fi
    log "telechargement $name ($(download_url "$v" "$arch"))"
    _curl -m 1800 "$(download_url "$v" "$arch")" -o "$dst.part" || die "telechargement de $name"
    if [ -n "$want" ]; then
        got=$(sha256sum "$dst.part" | cut -d' ' -f1)
        [ "$got" = "$want" ] || { rm -f "$dst.part"; die "sha256 de $name : $got != $want"; }
        log "sha256 OK $name ($got)"
    fi
    mv "$dst.part" "$dst"
    [ -n "$want" ] && echo "$want" > "$dst.ok"
    echo "$dst"
}

_fetch_headless() { # <spec> [arch]
    local arch=${2:-x64} v archive dir tmp sfx=""
    v=$(resolve_version "$1" "$arch")
    [ "$arch" = x64 ] || sfx="-$arch"
    dir=$SPIKE_CACHE/factorio-$v$sfx
    if [ -e "$dir/.fmm-spike-extracted" ]; then echo "$dir"; return 0; fi
    archive=$(_fetch_archive "$v" "$arch")
    tmp=$dir.tmp
    rm -rf "$tmp" "$dir"; mkdir -p "$tmp"
    log "extraction $(basename "$archive") -> $dir"
    # L'archive contient un unique dossier racine factorio/ ; on le retire.
    tar -xJf "$archive" -C "$tmp" --strip-components=1 --no-same-owner || die "extraction de $archive"
    basename "$archive" > "$tmp/.fmm-spike-extracted"
    mv "$tmp" "$dir"
    echo "$dir"
}

headless_exe() { # <install_dir>
    local e
    for e in "$1"/bin/*/factorio; do
        [ -f "$e" ] && { echo "$e"; return 0; }
    done
    die "aucun bin/*/factorio dans $1"
}

spike_workdir() { # <nom>
    local d=$SPIKE_WORK/$1
    rm -rf "$d"; mkdir -p "$d"
    echo "$d"
}

# Config isolee : le jeu n'ecrit jamais dans l'installation (cache partage) mais dans <workdir>.
write_config() { # <install_dir> <workdir>
    mkdir -p "$2/config"
    cat > "$2/config/config.ini" <<EOF
[path]
read-data=$1/data
write-data=$2
EOF
    echo "$2/config/config.ini"
}

glibc_required() { # <exe>
    grep -aoE 'GLIBC_[0-9]+(\.[0-9]+)+' "$1" | sort -uV | tail -n1
}

# Verrou du cache : plusieurs conteneurs du spike peuvent partager .cache (volume Docker).
_with_cache_lock() {
    mkdir -p "$SPIKE_CACHE"
    if command -v flock >/dev/null 2>&1; then
        ( flock 9; "$@" ) 9>"$SPIKE_CACHE/.lock"
    else
        "$@"
    fi
}
fetch_archive() { _with_cache_lock _fetch_archive "$@"; }
fetch_headless() { _with_cache_lock _fetch_headless "$@"; }
