#!/usr/bin/env bash
# Spike « KillMode » : comportement de systemd quand il arrete le manager, ou quand le manager meurt.
#
#   tools/spike/process-systemd.sh [version]          (a lancer sur l'hote, pas dans in-docker.sh)
#
# Lance un conteneur Debian 12 dont le PID 1 est systemd (--privileged, cgroup v2), puis y execute
# tools/spike/systemd/killmode.sh : un service dont ExecStart est le faux manager (fakemgr.py :
# PDEATHSIG=SIGINT, SIGTERM -> SIGINT unique au jeu), avec KillMode=mixed puis control-group,
# arrete par « systemctl stop » ou par la mort brutale du manager (kill -9).
# Fixtures : tools/spike/fixtures/process/<version>/systemd-*.txt
#
# Memes conventions que in-docker.sh : volume fmm-spike-cache sous Docker Desktop, chemins C:/...
# sous Git Bash, conteneur toujours supprime a la fin.
set -euo pipefail
export MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*'

SPIKE_DIR=$(cd "$(dirname "$0")" && pwd)
REPO=$(cd "$SPIKE_DIR/../.." && pwd)
host_path() { if (cd "$1" && pwd -W) >/dev/null 2>&1; then (cd "$1" && pwd -W); else (cd "$1" && pwd); fi; }
HOST_REPO=$(host_path "$REPO")
version=${1:-2.1.25}
image=fmm-spike:systemd

want=$(sha256sum "$SPIKE_DIR/systemd/Dockerfile" | cut -c1-16)
have=$(docker image inspect -f '{{index .Config.Labels "fmm.spike.hash"}}' "$image" 2>/dev/null || true)
if [ "$want" != "$have" ]; then
    echo "process-systemd: construction de $image ..." >&2
    docker build -q --label "fmm.spike.hash=$want" -t "$image" "$(host_path "$SPIKE_DIR/systemd")" >&2
fi

docker_desktop=""
if (cd / && pwd -W) >/dev/null 2>&1 || [ "$(uname -s)" = Darwin ]; then docker_desktop=1; fi
name="fmm-spike-systemd-$$"
cleanup() { docker rm -f "$name" >/dev/null 2>&1 || true; }
trap cleanup EXIT
trap 'cleanup; exit 130' INT
trap 'cleanup; exit 143' TERM

args=(run -d --name "$name" --privileged --cgroupns=private --tmpfs /run --tmpfs /run/lock
      -v "$HOST_REPO:/repo" -e LANG=C.UTF-8)
if [ -n "$docker_desktop" ] && [ -z "${FMM_SPIKE_BIND_CACHE:-}" ]; then
    args+=(-v "fmm-spike-cache:/repo/tools/spike/.cache")
fi
docker "${args[@]}" "$image" > /dev/null

# Attente de systemd
for _ in $(seq 1 60); do
    st=$(docker exec "$name" systemctl is-system-running 2>/dev/null || true)
    case "$st" in running|degraded) break ;; esac
    sleep 0.5
done
echo "process-systemd: systemd $(docker exec "$name" systemctl --version | head -n1) ($st)" >&2

docker exec "$name" timeout 1800 bash /repo/tools/spike/systemd/killmode.sh "$version"
