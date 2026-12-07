#!/usr/bin/env bash
# Spike « arret sous Docker » : tini (docker run --init) -> faux manager -> jeu, comme le plan (§8.1 :
# ENTRYPOINT tini, STOPSIGNAL SIGTERM, stop_grace_period).
#
#   tools/spike/process-docker.sh [version]          (a lancer sur l'hote, pas dans in-docker.sh)
#
# Cas :
#   stop   docker stop -t 60 : SIGTERM a tini, relaye au manager, qui envoie SIGINT au jeu
#   kill9  kill -9 du manager depuis le conteneur : tini sort, le noyau tue le reste du conteneur
# Fixtures : tools/spike/fixtures/process/<version>/docker-<cas>.txt
set -euo pipefail
export MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*'

SPIKE_DIR=$(cd "$(dirname "$0")" && pwd)
REPO=$(cd "$SPIKE_DIR/../.." && pwd)
host_path() { if (cd "$1" && pwd -W) >/dev/null 2>&1; then (cd "$1" && pwd -W); else (cd "$1" && pwd); fi; }
HOST_REPO=$(host_path "$REPO")
version=${1:-2.1.25}
image=${FMM_SPIKE_IMAGE:-fmm-spike:latest}
FIX=$SPIKE_DIR/fixtures/process/$version
mkdir -p "$FIX"
docker image inspect "$image" > /dev/null 2>&1 || { echo "image $image absente : lancer d'abord tools/spike/in-docker.sh" >&2; exit 2; }

docker_desktop=""
if (cd / && pwd -W) >/dev/null 2>&1 || [ "$(uname -s)" = Darwin ]; then docker_desktop=1; fi
name="fmm-spike-docker-$$"
cleanup() { docker rm -f "$name" >/dev/null 2>&1 || true; }
trap cleanup EXIT
trap 'cleanup; exit 130' INT
trap 'cleanup; exit 143' TERM

now() { date +%s.%N; }
PY=python3; "$PY" -c 1 > /dev/null 2>&1 || PY=python
dt() { awk -v a="$1" -v b="$2" 'BEGIN { printf "%.2f", b - a }'; }

run_case() { # <stop|kill9>
    local how=$1 out="$FIX/docker-$1.txt" t0 t1 st rc
    cleanup
    local args=(run -d --init --name "$name" -v "$HOST_REPO:/repo:ro" -e LANG=C.UTF-8 -e TZ=UTC)
    if [ -n "$docker_desktop" ] && [ -z "${FMM_SPIKE_BIND_CACHE:-}" ]; then
        args+=(-v "fmm-spike-cache:/repo/tools/spike/.cache")
    fi
    docker "${args[@]}" "$image" bash /repo/tools/spike/docker/entry.sh "$version" > /dev/null
    for _ in $(seq 1 600); do
        docker logs "$name" 2>&1 | grep -q 'Hosting game at' && break
        [ "$(docker inspect -f '{{.State.Running}}' "$name")" = true ] || break
        sleep 0.2
    done
    sleep 2
    local before; before=$(docker logs "$name" 2>&1 | wc -l)
    t0=$(now)
    case $how in
        stop) docker stop -t 60 "$name" > /dev/null ;;
        kill9) docker exec "$name" sh -c 'kill -9 $(pgrep -f fakemgr.py | head -n1)' ;;
    esac
    for _ in $(seq 1 1200); do
        [ "$(docker inspect -f '{{.State.Running}}' "$name")" = true ] || break
        sleep 0.05
    done
    t1=$(now)
    rc=$(docker inspect -f '{{.State.ExitCode}}' "$name")
    {
        echo "=== docker run --init (tini) -> fakemgr.py -> factorio ; arret par $how (Factorio $version)"
        echo "conteneur arrete $(dt "$t0" "$t1") s apres l'action ; code de sortie du conteneur $rc"
        echo "--- processus du conteneur avant l'action : tini (PID 1) -> python3 fakemgr.py -> factorio"
        echo "--- sortie du conteneur apres l'action"
        docker logs "$name" 2>&1 | tail -n "+$((before + 1))" | grep -vE 'changing state|UDPSocket|multiplayer connection|active scenario' \
            | sed -E 's#/repo/tools/spike/.cache/factorio-[^/ ]+#<install>#g; s#/data/game#<wd>#g'
        echo "--- avant l'action : $(docker logs "$name" 2>&1 | grep -m1 PREP_DONE) (carte preparee) ; action a $(date -d "@${t0%.*}" +%T)"
        echo "--- saves apres l'arret (docker cp)"
        rm -rf "$SPIKE_DIR/.work/docker-$how"; mkdir -p "$SPIKE_DIR/.work/docker-$how"
        docker cp "$name:/data/game/saves" "$(host_path "$SPIKE_DIR/.work/docker-$how")" > /dev/null 2>&1 || true
        docker cp "$name:/data/game/mgr.log" "$(host_path "$SPIKE_DIR/.work/docker-$how")" > /dev/null 2>&1 || true
        (cd "$SPIKE_DIR/.work/docker-$how/saves" 2>/dev/null && for f in *; do
            echo "$f size=$(wc -c < "$f") mtime=$(date -r "$f" +%T) zip=$("$PY" -I -c 'import sys, zipfile
try:
    z = zipfile.ZipFile(sys.argv[1]); print("ok" if z.testzip() is None else "corrompu")
except Exception as e:
    print("illisible:" + type(e).__name__)' "$f" 2>/dev/null || echo '?')"; done)
        echo "--- journal du faux manager"; cat "$SPIKE_DIR/.work/docker-$how/mgr.log" 2>/dev/null || true
    } > "$out"
    echo "process-docker: $how : $(sed -n 2p "$out")" >&2
}

run_case stop
run_case kill9
