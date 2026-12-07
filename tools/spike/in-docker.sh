#!/usr/bin/env bash
# Lance un script du spike dans un conteneur Debian 12 avec le depot monte sur /repo.
#
#   tools/spike/in-docker.sh <script> [args...]
#
# - Image : fmm-spike:latest, construite depuis tools/spike/Dockerfile (reconstruite
#   automatiquement si le Dockerfile change). Si la construction echoue (hors ligne...),
#   repli sur debian:12-slim avec installation a la volee des outils manquants.
# - Le conteneur tourne avec --init (signaux), --rm, un nom unique, et il est toujours
#   supprime (docker rm -f) a la sortie, y compris sur Ctrl-C.
# - Le script doit se trouver dans le depot ; il est execute avec bash, workdir /repo.
#
# Variables optionnelles :
#   FMM_SPIKE_TIMEOUT=<s>        duree max du script (defaut 3600, 0 = illimite)
#   FMM_SPIKE_PLATFORM=<p>       ex. linux/arm64 (emulation qemu de Docker Desktop)
#   FMM_SPIKE_BASE=<image>       base de l'image derivee (defaut debian:12-slim ; debian:13-slim pour arm64)
#   FMM_SPIKE_IMAGE=<image>      image a utiliser telle quelle (pas de construction)
#   FMM_SPIKE_BIND_CACHE=1       Windows/macOS : utiliser tools/spike/.cache du depot au lieu du volume
#   FMM_SPIKE_DOCKER_ARGS="..."  arguments supplementaires pour docker run (ex. -p 34197:34197/udp)
#   SPIKE_*                      toutes les variables SPIKE_* sont transmises au conteneur
#
# Sous Git Bash (Windows) : MSYS_NO_PATHCONV=1 est force et le montage utilise un
# chemin Windows (C:/...).
#
# Cache : sous Windows/macOS (Docker Desktop), tools/spike/.cache est masque par le volume
# Docker « fmm-spike-cache » : lire les ~5500 fichiers de data/ a travers le montage du depot
# fait passer un --create de ~1 s a ~45 s. Sous Linux, le dossier du depot est utilise.
set -euo pipefail

usage() { echo "usage: $0 <script> [args...]" >&2; exit 2; }
[ $# -ge 1 ] || usage

export MSYS_NO_PATHCONV=1
export MSYS2_ARG_CONV_EXCL='*'

SPIKE_DIR=$(cd "$(dirname "$0")" && pwd)
REPO=$(cd "$SPIKE_DIR/../.." && pwd)

# Chemin hote utilisable par Docker (Windows : C:/...).
host_path() {
    if (cd "$1" && pwd -W) >/dev/null 2>&1; then (cd "$1" && pwd -W); else (cd "$1" && pwd); fi
}
HOST_REPO=$(host_path "$REPO")
HOST_SPIKE_DIR=$(host_path "$SPIKE_DIR")

# Chemin du script relatif au depot.
script=$1; shift
[ -f "$script" ] || { echo "in-docker: script introuvable : $script" >&2; exit 2; }
script_abs="$(cd "$(dirname "$script")" && pwd)/$(basename "$script")"
case "$script_abs" in
    "$REPO"/*) rel=${script_abs#"$REPO"/} ;;
    *) echo "in-docker: le script doit etre dans le depot ($REPO)" >&2; exit 2 ;;
esac

platform=${FMM_SPIKE_PLATFORM:-}
base=${FMM_SPIKE_BASE:-debian:12-slim}
tag=latest
[ "$base" = debian:12-slim ] || tag=$(echo "$base" | tr ':/' '--')
[ -n "$platform" ] && tag="$tag-${platform##*/}"
image=${FMM_SPIKE_IMAGE:-fmm-spike:$tag}
fallback_image=$base

# Construction (ou reconstruction) de l'image derivee.
if [ -z "${FMM_SPIKE_IMAGE:-}" ]; then
    want=$( { cat "$SPIKE_DIR/Dockerfile"; echo "$base"; } | sha256sum | cut -c1-16)
    have=$(docker image inspect -f '{{index .Config.Labels "fmm.spike.hash"}}' "$image" 2>/dev/null || true)
    if [ "$want" != "$have" ]; then
        echo "in-docker: construction de $image ..." >&2
        build_args=(build -q --label "fmm.spike.hash=$want" --build-arg "BASE=$base" -t "$image")
        [ -n "$platform" ] && build_args+=(--platform "$platform")
        if ! docker "${build_args[@]}" "$HOST_SPIKE_DIR" >&2; then
            echo "in-docker: echec de la construction, repli sur $fallback_image" >&2
            image=$fallback_image
        fi
    fi
fi

name="fmm-spike-$$-$RANDOM"
cleanup() { docker rm -f "$name" >/dev/null 2>&1 || true; }
trap cleanup EXIT
trap 'cleanup; exit 130' INT
trap 'cleanup; exit 143' TERM

docker_desktop=""
if (cd / && pwd -W) >/dev/null 2>&1 || [ "$(uname -s)" = Darwin ]; then docker_desktop=1; fi

run_args=(run --rm --init --name "$name" -v "$HOST_REPO:/repo" -w /repo -e LANG=C.UTF-8 -e TZ=UTC)
# Volume de cache (voir en-tete). Partage par tous les conteneurs du spike, x64 et arm64.
if [ -n "$docker_desktop" ] && [ -z "${FMM_SPIKE_BIND_CACHE:-}" ]; then
    run_args+=(-v "fmm-spike-cache:/repo/tools/spike/.cache")
fi
[ -n "$platform" ] && run_args+=(--platform "$platform")
if [ -t 0 ] && [ -t 1 ]; then run_args+=(-it); fi
# Sous Linux, on garde l'utilisateur courant pour ne pas laisser de fichiers root dans le depot
# (sauf avec l'image de repli, qui doit pouvoir installer des paquets).
if [ -z "$docker_desktop" ] && [ "$(id -u)" != 0 ] && [ "$image" != "$fallback_image" ] \
   && [ -z "${FMM_SPIKE_AS_ROOT:-}" ]; then
    run_args+=(--user "$(id -u):$(id -g)" -e HOME=/tmp)
fi
while IFS='=' read -r var _; do
    case "$var" in SPIKE_*) run_args+=(-e "$var") ;; esac
done < <(env)
# shellcheck disable=SC2206
[ -n "${FMM_SPIKE_DOCKER_ARGS:-}" ] && run_args+=($FMM_SPIKE_DOCKER_ARGS)

timeout_s=${FMM_SPIKE_TIMEOUT:-3600}

# Amorce : installe les outils manquants (utile seulement avec l'image de repli), puis lance
# le script sous timeout.
bootstrap='
set -e
missing=""
for t in xz:xz-utils curl:curl python3:python3 ps:procps ss:iproute2; do
    command -v "${t%%:*}" >/dev/null 2>&1 || missing="$missing ${t#*:}"
done
[ -e /etc/ssl/certs/ca-certificates.crt ] || missing="$missing ca-certificates"
if [ -n "$missing" ]; then
    echo "in-docker: installation de :$missing" >&2
    apt-get update -qq >&2 && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends $missing >&2
fi
t=$1; shift
if [ "$t" != 0 ]; then exec timeout --kill-after=30 "$t" bash "$@"; else exec bash "$@"; fi
'

docker "${run_args[@]}" "$image" bash -c "$bootstrap" bootstrap "$timeout_s" "/repo/$rel" "$@"
