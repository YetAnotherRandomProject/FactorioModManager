#!/usr/bin/env bash
# Etape 0, partie « Preparer » : API de versions, sha256sums, archives x64/arm64,
# DLC du headless, --version, glibc et --create vanilla pour la stable et la derniere 2.0.x.
#
#   tools/spike/in-docker.sh tools/spike/00-prepare.sh
#
# Fixtures produites : tools/spike/fixtures/prepare/
set -euo pipefail
. "$(dirname "$0")/lib.sh"

OUT=$SPIKE_FIXTURES/prepare
mkdir -p "$OUT"

# Les fixtures ne doivent pas dependre de l'emplacement du depot.
scrub() { sed -e "s#$SPIKE_DIR#<spike>#g"; }

# ---------------------------------------------------------------- 1. API et sommes
log "API latest-releases"
latest_releases_json > "$OUT/latest-releases.json"
python3 -m json.tool "$OUT/latest-releases.json" > "$OUT/latest-releases.pretty.json"

sums=$(sha256sums_file)
{
    echo "# Extrait de $FACTORIO_SHA256SUMS (lignes headless uniquement), recupere le $(date -u +%F)"
    echo "# Format : <sha256 hex>  <nom de fichier>   (sortie standard de sha256sum, deux espaces)"
    grep -E '  (factorio-headless_|core_expansion-linux_headless)' "$sums" | sort -k2 -V
} > "$OUT/sha256sums.headless.txt"
{
    echo "lignes totales: $(wc -l < "$sums")"
    echo "format d'une ligne: $(head -n1 "$sums")"
    for a in x64 arm64; do
        p=$(archive_name X "$a"); p=${p%X.tar.xz}
        vs=$(awk -v p="$p" 'index($2,p)==1 {s=substr($2,length(p)+1); sub(/\.tar\.xz$/,"",s); print s}' "$sums" | sort -V)
        echo "headless $a: $(echo "$vs" | wc -l) versions, de $(echo "$vs" | head -n1) a $(echo "$vs" | tail -n1)"
        echo "  branches: $(echo "$vs" | cut -d. -f1,2 | uniq -c | awk '{printf "%s(%s) ", $2, $1}')"
    done
    echo "familles de fichiers (prefixe avant la version):"
    awk '{n=$2; sub(/[-_][0-9]+\.[0-9]+\.[0-9]+.*/, "", n); print n}' "$sums" | sort | uniq -c | sort -rn
} > "$OUT/sha256sums.summary.txt"

# ---------------------------------------------------------------- 2. Versions
v_stable=$(resolve_version stable)
v_exp=$(resolve_version experimental)
v_20=$(resolve_version latest-2.0)
v_20_arm=$( (resolve_version latest-2.0 arm64) 2>/dev/null || echo "aucune")
v_br_arm=$(resolve_version "latest-${v_stable%.*}" arm64)
# arm64 de la stable : meme numero que x64 si l'archive existe.
if [ -n "$(official_sha256 "$(archive_name "$v_stable" arm64)")" ]; then v_stable_arm=$v_stable; else v_stable_arm=$v_br_arm; fi
{
    echo "stable_headless=$v_stable"
    echo "experimental_headless=$v_exp"
    echo "latest_2.0_x64=$v_20"
    echo "latest_2.0_arm64=$v_20_arm"
    echo "latest_${v_stable%.*}_arm64=$v_br_arm"
    echo "stable_arm64=$v_stable_arm"
} | tee "$OUT/versions.txt" >&2

# Redirections get-download (sans suivre) : nom de fichier reel derriere chaque URL.
{
    for spec in "$v_stable x64" "$v_stable arm64" "$v_20 x64" "$v_20 arm64" "stable x64" "latest x64"; do
        set -- $spec
        url=$FACTORIO_GET_DOWNLOAD/$1/headless/$([ "$2" = x64 ] && echo linux64 || echo linux-arm64)
        res=$(curl -sS -m 30 -o /dev/null -w '%{http_code} %{redirect_url}' "$url" || true)
        # On retire le jeton ?secure=... (temporaire) de la redirection.
        echo "$url -> ${res%%\?*}"
    done
    # Variantes qui n'existent pas (preuve des 404 cites dans le rapport).
    for url in "$FACTORIO_GET_DOWNLOAD/$v_stable/headless/linuxarm64" "https://factorio.com/api/releases"; do
        res=$(curl -sS -m 30 -o /dev/null -w '%{http_code} %{redirect_url}' "$url" || true)
        echo "$url -> ${res%%\?*}"
    done
} > "$OUT/get-download-redirects.txt"

# ---------------------------------------------------------------- 3. Archives
describe_archive() { # <archive> <out>
    local listing
    listing=$(tar -tJf "$1")
    {
        echo "# $(basename "$1")  ($(stat -c %s "$1") octets)"
        echo "# entrees: $(echo "$listing" | wc -l)"
        echo "# racines: $(echo "$listing" | cut -d/ -f1 | sort -u | tr '\n' ' ')"
        echo "# arborescence (chemins tronques a 3 composants ; l'archive n'a pas d'entrees de dossier) :"
        echo "$listing" | awk -F/ '{ d=$1; for (i=2; i<=NF && i<=3; i++) if ($i!="") d=d"/"$i; print d }' | sort -u
        echo "# hors data/ :"
        echo "$listing" | grep -v '^factorio/data/'
        echo "# fichiers par dossier data/<x>/ :"
        echo "$listing" | awk -F/ '$2=="data" && NF>3 {print $3}' | sort | uniq -c
    } > "$2"
}

arch_x64_stable=$(fetch_archive "$v_stable" x64)
arch_x64_20=$(fetch_archive "$v_20" x64)
arch_arm_stable=$(fetch_archive "$v_stable_arm" arm64)
describe_archive "$arch_x64_stable" "$OUT/archive-x64-$v_stable.txt"
describe_archive "$arch_x64_20" "$OUT/archive-x64-$v_20.txt"
describe_archive "$arch_arm_stable" "$OUT/archive-arm64-$v_stable_arm.txt"
# Executables : en-tete ELF lu sans extraire toute l'archive.
elf_probe() { # <archive>
    python3 -I - "$1" <<'PY'
import sys, tarfile
with tarfile.open(sys.argv[1], "r:xz") as t:
    for m in t:
        if m.isfile() and m.name.startswith("factorio/bin/") and m.name.endswith("/factorio"):
            h = t.extractfile(m).read(64)
            mach = int.from_bytes(h[18:20], "little")
            print("%s: %s, %d octets, mode %o, e_machine=%d (%s)" % (
                m.name, "ELF64" if h[:5] == b"\x7fELF\x02" else "?", m.size, m.mode, mach,
                {62: "x86-64", 183: "aarch64"}.get(mach, "?")))
            break
    else:
        print("aucun factorio/bin/*/factorio")
PY
}
{
    echo "$(basename "$arch_arm_stable"): $(elf_probe "$arch_arm_stable")"
    echo "$(basename "$arch_x64_stable"): $(elf_probe "$arch_x64_stable")"
} > "$OUT/archive-elf.txt"

# ---------------------------------------------------------------- 4. Installations
probe_install() { # <version>
    local v=$1 dir exe wd cfg t0 t1 rc f
    dir=$(fetch_headless "$v" x64)
    exe=$(headless_exe "$dir")
    f=$OUT/install-$v.txt
    {
        echo "install: ${dir#"$SPIKE_DIR"/}"
        echo "exe: ${exe#"$dir"/}"
        echo "exe_size: $(stat -c %s "$exe")"
        # (le fichier officiel n'a pas de fin de ligne finale : awk la rajoute)
        echo "config-path.cfg:"; awk '{ print "  " $0 }' "$dir/config-path.cfg" 2>/dev/null || echo "  (absent)"
        echo "racine: $(ls -A "$dir" | tr '\n' ' ')"
        echo "data/: $(ls "$dir/data" | tr '\n' ' ')"
        echo "glibc_requise: $(glibc_required "$exe")"
        echo "glibc_conteneur: $(ldd --version | head -n1)"
        echo "ldd:"; ldd "$exe" | sed 's/ (0x[0-9a-f]*)//; s/^/  /'
        echo "mods_integres (data/*/info.json) :"
        for i in "$dir"/data/*/info.json; do
            python3 -c '
import json,sys
d=json.load(open(sys.argv[1]))
print("  %-16s %-8s deps=%s" % (d.get("name"), d.get("version"), d.get("dependencies", [])))' "$i"
        done
    } > "$f"
    mkdir -p "$OUT/builtins-$v"
    for i in "$dir"/data/*/info.json; do cp "$i" "$OUT/builtins-$v/$(basename "$(dirname "$i")").info.json"; done

    "$exe" --version > "$OUT/version-$v.txt" 2>&1 || echo "rc=$?" >> "$OUT/version-$v.txt"

    # Empreinte de l'installation avant lancement, pour verifier qu'on n'y ecrit rien.
    local before; before=$(find "$dir" | sort | sha256sum)

    wd=$(spike_workdir "prepare-create-$v")
    cfg=$(write_config "$dir" "$wd")
    t0=$(date +%s.%N)
    set +e
    timeout 600 "$exe" --config "$cfg" --create "$wd/saves/vanilla.zip" > "$wd/create.stdout" 2>&1
    rc=$?
    set -e
    t1=$(date +%s.%N)
    scrub < "$wd/create.stdout" > "$OUT/create-$v.log"
    cp "$wd/mods/mod-list.json" "$OUT/create-$v.default-mod-list.json" 2>/dev/null || true
    {
        echo "commande: <exe> --config <wd>/config/config.ini --create <wd>/saves/vanilla.zip"
        echo "code_retour: $rc"
        printf 'duree_s: %.2f\n' "$(echo "$t1 - $t0" | python3 -c 'import sys; print(eval(sys.stdin.read()))')"
        echo "save: $(stat -c %s "$wd/saves/vanilla.zip" 2>/dev/null || echo absente) octets"
        echo "contenu write-data apres --create : $(cd "$wd" && find . -mindepth 1 | sort | tr '\n' ' ')"
        if [ "$before" = "$(find "$dir" | sort | sha256sum)" ]; then
            echo "installation_modifiee: non"
        else
            echo "installation_modifiee: OUI"
        fi
        echo "mods_charges:"; grep -E 'Loading mod|Checksum of' "$wd/create.stdout" | sed -E 's/^ *[0-9.]+ //; s/^/  /'
    } > "$OUT/create-$v.summary.txt"
    if [ -f "$wd/saves/vanilla.zip" ]; then
        python3 -c '
import sys, zipfile
z = zipfile.ZipFile(sys.argv[1])
for i in z.infolist(): print("%10d %10d %s" % (i.file_size, i.compress_size, i.filename))' "$wd/saves/vanilla.zip" > "$OUT/create-$v.save-listing.txt"
    fi
    log "$v : --create rc=$rc"
}

probe_install "$v_stable"
probe_install "$v_20"

log "fixtures dans ${OUT#"$SPIKE_DIR"/}"
ls -la "$OUT" >&2
