#!/usr/bin/env bash
# Temps de --create selon l'emplacement de l'installation et les DLC actives.
#
#   tools/spike/in-docker.sh tools/spike/01-create-timing.sh [version]                     (cache = volume)
#   FMM_SPIKE_BIND_CACHE=1 tools/spike/in-docker.sh tools/spike/01-create-timing.sh [version] (cache = depot)
#
# Cas mesures :
#   cache-all   installation dans .cache, tous les mods integres actifs (mod-list.json par defaut)
#   tmp-all     installation copiee dans /tmp du conteneur, tous les mods integres actifs
#   tmp-base    installation copiee, mod-list.json avec base seul (DLC desactives)
# Fixture : fixtures/prepare/create-timing-<version>-<type de montage de .cache>.txt
set -euo pipefail
. "$(dirname "$0")/lib.sh"

v=$(resolve_version "${1:-stable}")
src=$(fetch_headless "$v")
# Type de systeme de fichiers sous .cache (volume ext4, ou montage du depot : fakeowner/9p/virtiofs...).
fstype=$(python3 -I - "$SPIKE_CACHE" <<'PY'
import os, sys
p = os.path.realpath(sys.argv[1]); best = ("", "?")
for line in open("/proc/mounts"):
    dev, mnt, fs = line.split()[:3]
    if (p == mnt or p.startswith(mnt.rstrip("/") + "/")) and len(mnt) >= len(best[0]):
        best = (mnt, fs)
print(best[1])
PY
)
f=$SPIKE_FIXTURES/prepare/create-timing-$v-$fstype.txt

local_dir=/tmp/factorio-$v
log "copie de l'installation vers $local_dir"
t0=$(date +%s.%N); cp -a "$src" "$local_dir"; t1=$(date +%s.%N)
copy_s=$(python3 -c "print('%.1f' % ($t1 - $t0))")

run_case() { # <nom> <install> <mods: all|base>
    local name=$1 dir=$2 wd cfg exe t0 t1 rc
    exe=$(headless_exe "$dir")
    wd=/tmp/wd-$name; rm -rf "$wd"; mkdir -p "$wd"
    cfg=$(write_config "$dir" "$wd")
    if [ "$3" = base ]; then
        mkdir -p "$wd/mods"
        python3 -c '
import json, os, sys
names = sorted(n for n in os.listdir(sys.argv[1]) if os.path.isfile(os.path.join(sys.argv[1], n, "info.json")) and n != "core")
print(json.dumps({"mods": [{"name": n, "enabled": n == "base"} for n in names]}, indent=2))' "$dir/data" > "$wd/mods/mod-list.json"
    fi
    t0=$(date +%s.%N)
    set +e; timeout 600 "$exe" --config "$cfg" --create "$wd/saves/t.zip" > "$wd/out.log" 2>&1; rc=$?; set -e
    t1=$(date +%s.%N)
    printf '%-10s rc=%s total_s=%s  initialise_a_s=%s  save_octets=%s  mods=%s\n' "$name" "$rc" \
        "$(python3 -c "print('%.1f' % ($t1 - $t0))")" \
        "$(grep -m1 -E 'Factorio initialised' "$wd/out.log" | awk '{print $1}')" \
        "$(stat -c %s "$wd/saves/t.zip" 2>/dev/null || echo 0)" \
        "$(grep -oE 'Checksum of [^:]+' "$wd/out.log" | sed 's/Checksum of //' | tr '\n' ',' | sed 's/,$//')"
}

{
    echo "version: $v"
    echo "systeme de fichiers de .cache: $fstype"
    echo "copie de l'installation vers /tmp du conteneur: ${copy_s}s"
    echo "nproc: $(nproc)"
    run_case cache-all "$src" all
    run_case tmp-all "$local_dir" all
    run_case tmp-base "$local_dir" base
} | tee "$f" >&2
