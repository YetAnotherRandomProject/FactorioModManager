#!/usr/bin/env bash
# Spike « saves, CRC, reglages startup » (plan §3.1.2, §3.1.9, §3.1.10, §3.2.6, etape 0).
#
#   tools/spike/in-docker.sh tools/spike/saves.sh [version...]     (defaut : latest-2.0 stable)
#
# Pour chaque version, avec les petits mods de fixtures/mods/ (zips fabriques par savetool.py) :
#   compat      factorio_version de l'autre branche dans info.json
#   create-*    --create avec les mods, Space Age actif/inactif, reglages startup par defaut/modifies
#   crc-*       sensibilite du CRC (« Checksum of ») a chaque type de modification d'un mod
#   dump-data   --dump-data (script-output/data-raw-dump.json)
#   sync-*      --sync-mods <save> : mod-list.json et mod-settings.dat obtenus
#   server-*    --start-server avec une configuration conforme ou differente de la save, puis SIGINT
# Fixtures : fixtures/saves/<version>/ (logs nettoyes, en-tetes decompresses, mod-settings.dat,
# report.txt), fixtures/saves/cross-version.txt. Dossiers de travail : .work/saves-<version>/.
set -euo pipefail
. "$(dirname "$0")/lib.sh"

T() { python3 -I "$SPIKE_DIR/savetool.py" "$@"; }
MODSRC=$SPIKE_FIXTURES/mods
SPIKE_MODS=(fmm-spike-settings fmm-spike-dep fmm-spike-plain)
CUSTOM_SETTINGS=(startup.fmm-spike-mult=3 startup.fmm-spike-mode=fast startup.fmm-spike-flag=true
                 runtime-global.fmm-spike-rt=42)

sanitize() { sed -e "s#$SPIKE_DIR#<spike>#g" "$@"; }
rep() { printf '%s\n' "$*" >> "$FX/report.txt"; }
section() { rep ""; rep "## $*"; log "$V : $*"; }

# Nouveau dossier d'ecriture (config.ini isolee) -> chemin.
newcase() { # <nom>
    local c=$ROOT/$1
    rm -rf "$c"; mkdir -p "$c/mods" "$c/saves"
    write_config "$INSTALL" "$c" >/dev/null
    echo "$c"
}

# mods/ d'un cas : zips donnes + mod-list.json (base toujours actif, DLC selon <sa>).
mkmods() { # <case> <on|off> <zip|dossier>...
    local c=$1 sa=$2 z n; shift 2
    local specs=(base=true)
    for n in $BUILTINS; do specs+=("$n=$([ "$sa" = on ] && echo true || echo false)"); done
    for z in "$@"; do
        cp -r "$z" "$c/mods/"
        n=$(basename "$z"); n=${n%.zip}; specs+=("${n%_*}=true")
    done
    T modlist "$c/mods/mod-list.json" "${specs[@]}"
}

# Lance le jeu au premier plan -> RC.
run_game() { # <case> <nom du log> <timeout s> args...
    local c=$1 logn=$2 t=$3; shift 3
    set +e
    timeout --kill-after=10 "$t" "$EXE" --config "$c/config/config.ini" --mod-directory "$c/mods" "$@" \
        > "$c/$logn.log" 2>&1
    RC=$?
    set -e
}

# --create <case>/saves/s.zip -> RC ; copie log nettoye, CRC et resume dans les fixtures.
create_case() { # <case> <label>
    local c=$1 label=$2
    run_game "$c" create 300 --map-gen-settings "$ROOT/map-gen-settings.json" --create "$c/saves/s.zip"
    sanitize "$c/create.log" > "$FX/$label.log"
    T checksums "$c/create.log" > "$c/checksums.json"
    rep "$label: rc=$RC"
    [ -f "$c/saves/s.zip" ] && rep "  $(T brief "$c/saves/s.zip" | sed -n 1p)"
    rep "  checksums stdout: $(tr -d ' \n' < "$c/checksums.json")"
}

crc_of() { python3 -I -c 'import json,sys; print(json.load(open(sys.argv[1])).get(sys.argv[2], "absent"))' "$1" "$2"; }

# --start-server <save> en arriere-plan ; attend InGame (ou la fin), SIGINT, attend la sortie.
server_case() { # <case> <label> <save source>
    local c=$1 label=$2 src=$3 pid i state=timeout rc
    cp "$src" "$c/saves/s.zip"
    cat > "$c/server-settings.json" <<'EOF'
{ "name": "fmm-spike", "description": "spike", "visibility": { "public": false, "lan": false },
  "require_user_verification": false, "max_players": 0, "autosave_interval": 10, "autosave_slots": 2,
  "auto_pause": true, "only_admins_can_pause_the_game": true }
EOF
    # set -m : sans controle de taches, bash ignore SIGINT pour les processus en arriere-plan.
    : > "$c/server.log"
    set -m
    "$EXE" --config "$c/config/config.ini" --mod-directory "$c/mods" --start-server "$c/saves/s.zip" \
        --server-settings "$c/server-settings.json" > "$c/server.log" 2>&1 &
    pid=$!
    set +m
    for i in $(seq 1 600); do
        if grep -qE 'changing state from\(CreatingGame\) to\(InGame\)' "$c/server.log"; then state=ingame; break; fi
        if ! kill -0 "$pid" 2>/dev/null; then state=exited; break; fi
        sleep 0.2
    done
    if [ "$state" != exited ]; then
        sleep 1
        kill -INT "$pid" 2>/dev/null || true
        for i in $(seq 1 450); do kill -0 "$pid" 2>/dev/null || break; sleep 0.2; done
        kill -0 "$pid" 2>/dev/null && { kill -KILL "$pid"; state="$state+sigkill"; }
    fi
    set +e; wait "$pid"; rc=$?; set -e
    sanitize "$c/server.log" > "$FX/$label.log"
    T checksums "$c/server.log" > "$c/checksums.json"
    rep "$label: etat=$state rc=$rc"
    rep "  checksums stdout: $(tr -d ' \n' < "$c/checksums.json")"
    grep -E 'Error|rror|ismatch|Mod |mod |Mods |Loading map|Hosting game|Saving|Quitting|Goodbye|[Ss]ettings' \
        "$c/server.log" | grep -vE 'Loading mod (core|base|quality|space-age|elevated-rails|recycler) |Checksum' \
        | sanitize | sed 's/^/  | /' >> "$FX/report.txt" || true
    [ -f "$c/saves/s.zip" ] && T brief "$c/saves/s.zip" | sed 's/^/  apres arret: /' >> "$FX/report.txt"
    [ -f "$c/mods/mod-settings.dat" ] && rep "  mod-settings.dat apres: $(T settings "$c/mods/mod-settings.dat")"
    return 0
}

sync_case() { # <case> <label> <save>
    local c=$1 label=$2 save=$3
    rep "$label: avant: mod-list=$(python3 -I -c 'import json,sys; print({m["name"]: m["enabled"] for m in json.load(open(sys.argv[1]))["mods"]})' "$c/mods/mod-list.json")"
    [ -f "$c/mods/mod-settings.dat" ] && rep "  avant: mod-settings=$(T settings "$c/mods/mod-settings.dat")" \
        || rep "  avant: pas de mod-settings.dat"
    run_game "$c" sync 120 --sync-mods "$save"
    sanitize "$c/sync.log" > "$FX/$label.log"
    rep "  rc=$RC"
    grep -vE '^ +[0-9.]+ (Operating system|Program arguments|Config path|Read data path|Write data path|Binaries path|System info|Environment|Running in headless|Audio is disabled)' \
        "$c/sync.log" | grep -vE 'Loading mod (core|base|quality|space-age|elevated-rails|recycler) ' \
        | sanitize | sed 's/^/  | /' >> "$FX/report.txt" || true
    rep "  apres: mod-list=$(python3 -I -c 'import json,sys; print({m["name"]: m["enabled"] for m in json.load(open(sys.argv[1]))["mods"]})' "$c/mods/mod-list.json")"
    [ -f "$c/mods/mod-settings.dat" ] && rep "  apres: mod-settings=$(T settings "$c/mods/mod-settings.dat")" \
        || rep "  apres: pas de mod-settings.dat"
    rep "  fichiers mods/ apres: $(ls "$c/mods" | tr '\n' ' ')"
}

run_version() {
    V=$(resolve_version "$1")
    INSTALL=$(fetch_headless "$V")
    EXE=$(headless_exe "$INSTALL")
    BR=${V%.*}
    ROOT=$SPIKE_WORK/saves-$V
    FX=$SPIKE_FIXTURES/saves/$V
    rm -rf "$ROOT" "$FX"; mkdir -p "$ROOT" "$FX"
    BUILTINS=$(for f in "$INSTALL"/data/*/info.json; do n=$(basename "$(dirname "$f")"); \
               case $n in core|base) ;; *) echo "$n" ;; esac; done | tr '\n' ' ')
    : > "$FX/report.txt"
    rep "# saves.sh : Factorio $V ($("$EXE" --version | sed -n 1p))"
    rep "mods integres (hors core/base) : $BUILTINS"
    "$EXE" --help > "$FX/help.txt" 2>&1 || true
    # Carte 32x32 : l'en-tete ne depend pas de la taille ; saves de ~170 Kio, commitables.
    echo '{ "width": 32, "height": 32 }' > "$ROOT/map-gen-settings.json"

    # Zips de reference (factorio_version = branche de la version testee).
    local Z=$ROOT/zips m
    mkdir -p "$Z/base"
    for m in "${SPIKE_MODS[@]}"; do T modzip "$MODSRC/$m" "$Z/base" --factorio-version "$BR" >/dev/null; done
    ZS=$Z/base/fmm-spike-settings_1.0.0.zip ZD=$Z/base/fmm-spike-dep_1.0.0.zip ZP=$Z/base/fmm-spike-plain_1.0.0.zip

    # ---------------------------------------------------------------- compat factorio_version
    section "compat factorio_version"
    local other c
    for other in 2.0 2.1; do
        [ "$other" = "$BR" ] && continue
        T modzip "$MODSRC/fmm-spike-plain" "$Z/compat-$other" --factorio-version "$other" >/dev/null
        c=$(newcase compat-$other); mkmods "$c" off "$Z/compat-$other/fmm-spike-plain_1.0.0.zip"
        run_game "$c" create 120 --map-gen-settings "$ROOT/map-gen-settings.json" --create "$c/saves/s.zip"
        sanitize "$c/create.log" > "$FX/compat-factorio_version-$other.log"
        rep "factorio_version \"$other\" sur $V : rc=$RC ; $(grep -A3 -E 'Failed to load mod' "$c/create.log" | tr -s ' \n' ' ')"
    done

    # ---------------------------------------------------------------- --create
    section "--create (en-tete, CRC, reglages)"
    c=$(newcase create-default-sa); mkmods "$c" on "$ZS" "$ZD" "$ZP"
    create_case "$c" create-default-sa
    SAVE_DEFAULT_SA=$c/saves/s.zip
    cp "$c/mods/mod-settings.dat" "$FX/mod-settings.default.dat"
    T ptree-read "$c/mods/mod-settings.dat" > "$FX/mod-settings.default.json"
    rep "  mod-settings.dat ecrit par le jeu: $(T settings "$c/mods/mod-settings.dat")"
    T save-info "$SAVE_DEFAULT_SA" --dump-prefix "$FX/header-default-sa" \
        --search fmm-spike-mult --search fmm-spike-rt > "$FX/header-default-sa.json"
    cp "$c/checksums.json" "$FX/checksums-default-sa.json"
    CRC_DEFAULT_SA=$c/checksums.json

    T ptree-set "$FX/mod-settings.default.dat" "$ROOT/mod-settings.custom.dat" "${CUSTOM_SETTINGS[@]}"
    cp "$ROOT/mod-settings.custom.dat" "$FX/mod-settings.custom.dat"
    T ptree-read "$FX/mod-settings.custom.dat" > "$FX/mod-settings.custom.json"
    c=$(newcase create-custom-sa); mkmods "$c" on "$ZS" "$ZD" "$ZP"
    cp "$ROOT/mod-settings.custom.dat" "$c/mods/mod-settings.dat"
    create_case "$c" create-custom-sa
    SAVE_CUSTOM_SA=$c/saves/s.zip
    cp "$SAVE_CUSTOM_SA" "$FX/save-custom-sa.zip"
    T save-info "$SAVE_CUSTOM_SA" --dump-prefix "$FX/header-custom-sa" \
        --search fmm-spike-mult --search fmm-spike-rt > "$FX/header-custom-sa.json"
    cp "$c/checksums.json" "$FX/checksums-custom-sa.json"
    rep "  CRC fmm-spike-settings defaut=$(crc_of "$CRC_DEFAULT_SA" fmm-spike-settings) modifie=$(crc_of "$c/checksums.json" fmm-spike-settings)"
    rep "  CRC fmm-spike-dep      defaut=$(crc_of "$CRC_DEFAULT_SA" fmm-spike-dep) modifie=$(crc_of "$c/checksums.json" fmm-spike-dep)"
    rep "  CRC base               defaut=$(crc_of "$CRC_DEFAULT_SA" base) modifie=$(crc_of "$c/checksums.json" base)"

    c=$(newcase create-default-nosa); mkmods "$c" off "$ZS" "$ZD" "$ZP"
    create_case "$c" create-default-nosa
    SAVE_DEFAULT_NOSA=$c/saves/s.zip
    CRC_NOSA=$c/checksums.json
    T save-info "$SAVE_DEFAULT_NOSA" --dump-prefix "$FX/header-default-nosa" > "$FX/header-default-nosa.json"
    cp "$c/checksums.json" "$FX/checksums-default-nosa.json"

    c=$(newcase create-custom-nosa); mkmods "$c" off "$ZS" "$ZD" "$ZP"
    cp "$ROOT/mod-settings.custom.dat" "$c/mods/mod-settings.dat"
    create_case "$c" create-custom-nosa
    SAVE_CUSTOM_NOSA=$c/saves/s.zip

    # ---------------------------------------------------------------- decoupage level.datN
    section "decoupage de level.dat (grande carte, sans mods)"
    c=$(newcase split); mkmods "$c" on
    # Graine fixe et ressources/arbres/ennemis au maximum : level.dat inflate ~1,5 Mio, donc toujours
    # decoupe en level.dat0 (1 Mio) + level.dat1, en 2.0 comme en 2.1 (sans graine, le decoupage
    # dependait du tirage de la carte).
    ac='"frequency": 6, "size": 6'
    echo '{ "seed": 12345, "starting_area": 6, "autoplace_controls": { "trees": { '"$ac"' },
      "iron-ore": { '"$ac"', "richness": 6 }, "copper-ore": { '"$ac"', "richness": 6 },
      "stone": { '"$ac"', "richness": 6 }, "coal": { '"$ac"', "richness": 6 }, "enemy-base": { '"$ac"' } } }' > "$c/mgs.json"
    run_game "$c" create 300 --map-gen-settings "$c/mgs.json" --create "$c/saves/s.zip"
    T save-info "$c/saves/s.zip" > "$FX/level-split.json"
    rep "split: rc=$RC $(python3 -I -c '
import json, sys
r = json.load(open(sys.argv[1]))
print("entrees:", ", ".join("%s %s %d->%d zlib=%s inflate=%s" % (e["name"].split("/")[-1], e["zip_method"], e["size"],
      e["zip_size"], e.get("zlib_streams", "-"), e.get("inflated", "-")) for e in r["entries"]))
for k, v in r["level"].items():
    print("  %s: flux zlib=%d %s" % (k, v["zlib_streams"], v["zlib_stream_sizes"]))' "$FX/level-split.json")"

    # ---------------------------------------------------------------- sensibilite du CRC
    section "sensibilite du CRC (base : create-default-nosa)"
    rep "$(printf '%-22s %-20s %-12s %-12s %s' variante mod crc_reference crc_variante 'script control.lua (ref -> variante)')"
    crc_variant() { # <label> <mod> <zip|dossier de remplacement>
        local label=$1 mod=$2 repl=$3 cc zips=() z s0 s1 n0 n1
        for z in "$ZS" "$ZD" "$ZP"; do
            case $(basename "$z") in "${mod}_"*) zips+=("$repl") ;; *) zips+=("$z") ;; esac
        done
        cc=$(newcase "crc-$label"); mkmods "$cc" off "${zips[@]}"
        run_game "$cc" create 300 --map-gen-settings "$ROOT/map-gen-settings.json" --create "$cc/saves/s.zip"
        T checksums "$cc/create.log" > "$cc/checksums.json"
        s0=$(grep -oE "Checksum for script __${mod}__/control.lua: [0-9]+" "$ROOT/create-default-nosa/create.log" | awk '{print $NF}')
        s1=$(grep -oE "Checksum for script __${mod}__/control.lua: [0-9]+" "$cc/create.log" | awk '{print $NF}')
        n0=$(crc_of "$CRC_NOSA" "$mod"); n1=$(crc_of "$cc/checksums.json" "$mod")
        rep "$(printf '%-22s %-20s %-12s %-12s %s -> %s %s' "$label" "$mod" "$n0" "$n1" "${s0:--}" "${s1:--}" \
            "$([ "$RC" = 0 ] || echo "(rc=$RC)")$([ "$n0" = "$n1" ] && echo '' || echo ' CRC CHANGE')")"
        sanitize "$cc/create.log" > "$FX/crc-$label.log"
    }
    local VZ=$Z/variants
    T modzip "$MODSRC/fmm-spike-plain" "$VZ/data-lua" --factorio-version "$BR" --append data.lua "-- spike: data.lua modifie" >/dev/null
    T modzip "$MODSRC/fmm-spike-plain" "$VZ/control-lua" --factorio-version "$BR" --append control.lua "-- spike: control.lua modifie" >/dev/null
    T modzip "$MODSRC/fmm-spike-plain" "$VZ/locale" --factorio-version "$BR" --append locale/en/fmm-spike-plain.cfg "fmm-spike-extra=Extra" >/dev/null
    T modzip "$MODSRC/fmm-spike-plain" "$VZ/changelog" --factorio-version "$BR" --append changelog.txt "    - Spike change." >/dev/null
    T modzip "$MODSRC/fmm-spike-plain" "$VZ/new-lua-file" --factorio-version "$BR" --append extra.lua "return {}" >/dev/null
    T modzip "$MODSRC/fmm-spike-plain" "$VZ/info-desc" --factorio-version "$BR" --info "description=Description changee" >/dev/null
    T modzip "$MODSRC/fmm-spike-plain" "$VZ/version" --factorio-version "$BR" --version 1.1.0 >/dev/null
    T modzip "$MODSRC/fmm-spike-settings" "$VZ/settings-lua" --factorio-version "$BR" --append settings.lua "-- spike: settings.lua modifie" >/dev/null
    mkdir -p "$VZ/unpacked"
    python3 -I -c 'import sys, zipfile; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])' "$ZP" "$VZ/unpacked"
    mkdir -p "$VZ/rezip"
    # Meme contenu, autre zip (stocke sans compression, dates differentes) : autre SHA1, meme CRC ?
    python3 -I - "$ZP" "$VZ/rezip/fmm-spike-plain_1.0.0.zip" <<'PY'
import sys, zipfile
src = zipfile.ZipFile(sys.argv[1])
with zipfile.ZipFile(sys.argv[2], "w", zipfile.ZIP_STORED) as out:
    for zi in src.infolist():
        n = zipfile.ZipInfo(zi.filename, (2020, 5, 5, 5, 5, 5))
        out.writestr(n, src.read(zi))
PY
    rep "  (sha1 zip reference $(sha1sum "$ZP" | cut -c1-12), rezip $(sha1sum "$VZ/rezip/fmm-spike-plain_1.0.0.zip" | cut -c1-12))"
    crc_variant data-lua fmm-spike-plain "$VZ/data-lua/fmm-spike-plain_1.0.0.zip"
    crc_variant control-lua fmm-spike-plain "$VZ/control-lua/fmm-spike-plain_1.0.0.zip"
    crc_variant new-lua-file fmm-spike-plain "$VZ/new-lua-file/fmm-spike-plain_1.0.0.zip"
    crc_variant locale fmm-spike-plain "$VZ/locale/fmm-spike-plain_1.0.0.zip"
    crc_variant changelog fmm-spike-plain "$VZ/changelog/fmm-spike-plain_1.0.0.zip"
    crc_variant info-description fmm-spike-plain "$VZ/info-desc/fmm-spike-plain_1.0.0.zip"
    crc_variant version-1.1.0 fmm-spike-plain "$VZ/version/fmm-spike-plain_1.1.0.zip"
    crc_variant unpacked-dir fmm-spike-plain "$VZ/unpacked/fmm-spike-plain_1.0.0"
    crc_variant rezip-stored fmm-spike-plain "$VZ/rezip/fmm-spike-plain_1.0.0.zip"
    crc_variant settings-lua fmm-spike-settings "$VZ/settings-lua/fmm-spike-settings_1.0.0.zip"
    rep "  reglages startup modifies (create-custom-nosa) : fmm-spike-settings $(crc_of "$CRC_NOSA" fmm-spike-settings) -> $(crc_of "$ROOT/create-custom-nosa/checksums.json" fmm-spike-settings), fmm-spike-dep $(crc_of "$CRC_NOSA" fmm-spike-dep) -> $(crc_of "$ROOT/create-custom-nosa/checksums.json" fmm-spike-dep)"
    rep "  Space Age actif vs inactif : base $(crc_of "$CRC_DEFAULT_SA" base) / $(crc_of "$CRC_NOSA" base), fmm-spike-dep $(crc_of "$CRC_DEFAULT_SA" fmm-spike-dep) / $(crc_of "$CRC_NOSA" fmm-spike-dep)"

    # ---------------------------------------------------------------- --dump-data
    section "--dump-data (reglages modifies, Space Age actif)"
    c=$(newcase dump-data); mkmods "$c" on "$ZS" "$ZD" "$ZP"
    cp "$ROOT/mod-settings.custom.dat" "$c/mods/mod-settings.dat"
    local t0 t1
    t0=$(date +%s.%N); run_game "$c" dump 300 --dump-data; t1=$(date +%s.%N)
    sanitize "$c/dump.log" > "$FX/dump-data.log"
    T checksums "$c/dump.log" > "$c/checksums.json"
    rep "dump-data: rc=$RC duree=$(python3 -c "print('%.1f s' % ($t1 - $t0))")"
    rep "  checksums stdout: $(tr -d ' \n' < "$c/checksums.json")"
    rep "  identiques a create-custom-sa: $(cmp -s "$c/checksums.json" "$ROOT/create-custom-sa/checksums.json" && echo oui || echo NON)"
    rep "  fichiers script-output/: $(cd "$c" && find script-output -type f -printf '%p (%s octets) ' 2>/dev/null || echo aucun)"
    # Flux de sortie des lignes « Checksum of » : stdout ou stderr ?
    set +e
    timeout 300 "$EXE" --config "$c/config/config.ini" --mod-directory "$c/mods" --dump-data \
        > "$c/dump.stdout" 2> "$c/dump.stderr"
    set -e
    rep "  lignes 'Checksum of' : stdout=$(grep -c 'Checksum of' "$c/dump.stdout" || true) stderr=$(grep -c 'Checksum of' "$c/dump.stderr" || true) ; stderr total=$(wc -l < "$c/dump.stderr") lignes"
    # Definitions des reglages (type, defaut, bornes, valeurs permises) : utile pour un diff lisible.
    [ -f "$c/script-output/mod-settings-dump.json" ] && cp "$c/script-output/mod-settings-dump.json" "$FX/dump-data.mod-settings-dump.json"
    if [ -f "$c/script-output/data-raw-dump.json" ]; then
        python3 -I - "$c/script-output/data-raw-dump.json" > "$FX/dump-data.summary.json" <<'PY'
import json, sys
d = json.load(open(sys.argv[1]))
print(json.dumps({
    "top_level_types": len(d),
    "iron-chest.inventory_size (32 x fmm-spike-mult)": d["container"]["iron-chest"]["inventory_size"],
    "transport-belt.speed (0.0625 si mode=fast)": d["transport-belt"]["transport-belt"]["speed"],
    "item fmm-spike-widget present": "fmm-spike-widget" in d["item"],
    "item fmm-spike-gadget present": "fmm-spike-gadget" in d["item"],
    "type space-platform-starter-pack present (Space Age)": "space-platform-starter-pack" in d,
    "taille_octets": __import__("os").path.getsize(sys.argv[1]),
}, indent=2))
PY
        rep "  $(tr -d '\n' < "$FX/dump-data.summary.json" | tr -s ' ')"
    fi

    # ---------------------------------------------------------------- --sync-mods
    section "--sync-mods <save>"
    c=$(newcase sync-nosettings); mkmods "$c" on "$ZS" "$ZD" "$ZP"
    sync_case "$c" sync-custom-sa-sans-mod-settings "$SAVE_CUSTOM_SA"
    [ -f "$c/mods/mod-settings.dat" ] && cp "$c/mods/mod-settings.dat" "$FX/mod-settings.after-sync.dat"
    c=$(newcase sync-defaultsettings); mkmods "$c" on "$ZS" "$ZD" "$ZP"
    cp "$FX/mod-settings.default.dat" "$c/mods/mod-settings.dat"
    sync_case "$c" sync-custom-sa-avec-mod-settings-defaut "$SAVE_CUSTOM_SA"
    c=$(newcase sync-dlc); mkmods "$c" on "$ZS" "$ZD" "$ZP"
    sync_case "$c" sync-custom-nosa-dlc-actifs "$SAVE_CUSTOM_NOSA"
    c=$(newcase sync-missing); mkmods "$c" on "$ZS" "$ZD"
    sync_case "$c" sync-mod-manquant "$SAVE_CUSTOM_SA"
    c=$(newcase sync-other-version); mkmods "$c" on "$ZS" "$ZD" "$VZ/version/fmm-spike-plain_1.1.0.zip"
    sync_case "$c" sync-autre-version "$SAVE_CUSTOM_SA"
    c=$(newcase sync-disabled); mkmods "$c" on "$ZS" "$ZD" "$ZP"
    python3 -I - "$c/mods/mod-list.json" <<'PY'
import json, sys
p = sys.argv[1]; d = json.load(open(p))
for m in d["mods"]:
    if m["name"].startswith("fmm-spike"):
        m["enabled"] = False
json.dump(d, open(p, "w"), indent=2)
PY
    sync_case "$c" sync-mods-desactives "$SAVE_CUSTOM_SA"

    # ---------------------------------------------------------------- --start-server
    section "--start-server (save create-custom-sa sauf mention)"
    c=$(newcase server-match); mkmods "$c" on "$ZS" "$ZD" "$ZP"
    cp "$ROOT/mod-settings.custom.dat" "$c/mods/mod-settings.dat"
    server_case "$c" server-conforme "$SAVE_CUSTOM_SA"
    [ -f "$c/saves/s.zip" ] && T save-info "$c/saves/s.zip" > "$FX/header-server-conforme-apres.json"

    c=$(newcase server-default-settings); mkmods "$c" on "$ZS" "$ZD" "$ZP"
    cp "$FX/mod-settings.default.dat" "$c/mods/mod-settings.dat"
    server_case "$c" server-reglages-defaut "$SAVE_CUSTOM_SA"

    c=$(newcase server-no-settings); mkmods "$c" on "$ZS" "$ZD" "$ZP"
    server_case "$c" server-sans-mod-settings "$SAVE_CUSTOM_SA"

    c=$(newcase server-other-version); mkmods "$c" on "$ZS" "$ZD" "$VZ/version/fmm-spike-plain_1.1.0.zip"
    cp "$ROOT/mod-settings.custom.dat" "$c/mods/mod-settings.dat"
    server_case "$c" server-autre-version "$SAVE_CUSTOM_SA"
    if [ -f "$c/saves/s.zip" ]; then
        # level.dat0 : fmm-spike-plain 1.1.0 ; level-init.dat : encore 1.0.0 (etat a la creation).
        cp "$c/saves/s.zip" "$FX/save-stale-level-init.zip"
        T save-info "$c/saves/s.zip" --dump-prefix "$FX/header-stale-level-init" > "$FX/header-stale-level-init.json"
    fi

    c=$(newcase server-missing); mkmods "$c" on "$ZS" "$ZD"
    cp "$ROOT/mod-settings.custom.dat" "$c/mods/mod-settings.dat"
    server_case "$c" server-mod-manquant "$SAVE_CUSTOM_SA"

    c=$(newcase server-modified-lua); mkmods "$c" on "$ZS" "$ZD" "$VZ/data-lua/fmm-spike-plain_1.0.0.zip"
    cp "$ROOT/mod-settings.custom.dat" "$c/mods/mod-settings.dat"
    server_case "$c" server-data-lua-modifie "$SAVE_CUSTOM_SA"

    c=$(newcase server-dlc); mkmods "$c" on "$ZS" "$ZD" "$ZP"
    cp "$ROOT/mod-settings.custom.dat" "$c/mods/mod-settings.dat"
    server_case "$c" server-save-sans-sa-dlc-actifs "$SAVE_CUSTOM_NOSA"

    c=$(newcase server-dlc-off); mkmods "$c" off "$ZS" "$ZD" "$ZP"
    cp "$ROOT/mod-settings.custom.dat" "$c/mods/mod-settings.dat"
    server_case "$c" server-save-sa-dlc-inactifs "$SAVE_CUSTOM_SA"

    log "$V termine : $FX/report.txt"
}

versions=("$@")
[ ${#versions[@]} -gt 0 ] || versions=(latest-2.0 stable)
for spec in "${versions[@]}"; do run_version "$spec"; done

# Comparaison entre versions : CRC des mods du spike (contenu identique hors factorio_version).
{
    echo "# CRC (« Checksum of ») des mods du spike, create-default-nosa, par version"
    for d in "$SPIKE_FIXTURES"/saves/*/; do
        [ -f "$d/checksums-default-nosa.json" ] || continue
        echo "$(basename "$d"): $(tr -d ' \n' < "$d/checksums-default-nosa.json")"
    done
} > "$SPIKE_FIXTURES/saves/cross-version.txt"
cat "$SPIKE_FIXTURES/saves/cross-version.txt" >&2
