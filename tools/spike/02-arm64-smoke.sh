#!/usr/bin/env bash
# Essai du headless linux-arm64 (emulation qemu de Docker Desktop).
#
#   FMM_SPIKE_PLATFORM=linux/arm64 [FMM_SPIKE_BASE=debian:13-slim] tools/spike/in-docker.sh tools/spike/02-arm64-smoke.sh [version]
#
# Extrait l'archive arm64 dans .cache/factorio-<version>-arm64/ et lance --version.
# Fixture : fixtures/prepare/arm64-smoke-<version>-<distro>-<version distro>.txt
set -euo pipefail
. "$(dirname "$0")/lib.sh"

v=$(resolve_version "${1:-stable}" arm64)
dir=$(fetch_headless "$v" arm64)
exe=$(headless_exe "$dir")
. /etc/os-release
f=$SPIKE_FIXTURES/prepare/arm64-smoke-$v-$ID-$VERSION_ID.txt
{
    echo "systeme: $PRETTY_NAME"
    echo "uname -m: $(uname -m)"
    echo "exe: ${exe#"$dir"/}"
    echo "glibc_requise: $(glibc_required "$exe")"
    echo "glibc_conteneur: $(ldd --version | head -n1)"
    echo "--version:"
    set +e; timeout 300 "$exe" --version 2>&1 | sed 's/^/  /'; echo "  rc=${PIPESTATUS[0]}"; set -e
} | tee "$f" >&2

# --create (emulation : lent), seulement si l'executable demarre.
if "$exe" --version >/dev/null 2>&1; then
    wd=/tmp/wd-arm64; rm -rf "$wd"; mkdir -p "$wd"
    cfg=$(write_config "$dir" "$wd")
    t0=$(date +%s.%N)
    set +e; timeout 900 "$exe" --config "$cfg" --create "$wd/saves/t.zip" > "$wd/out.log" 2>&1; rc=$?; set -e
    t1=$(date +%s.%N)
    {
        echo "--create: rc=$rc duree_s=$(python3 -c "print('%.1f' % ($t1 - $t0))") save_octets=$(stat -c %s "$wd/saves/t.zip" 2>/dev/null || echo 0)"
        grep -E 'Factorio [0-9]|Checksum of|Goodbye|Error' "$wd/out.log" | sed 's/^/  /'
    } | tee -a "$f" >&2
fi
