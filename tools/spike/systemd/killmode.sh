#!/usr/bin/env bash
# Execute dans le conteneur systemd par tools/spike/process-systemd.sh (voir ce fichier).
#
# Cas : KillMode=mixed|control-group  x  arret par « systemctl stop » | mort du manager (kill -9).
# Le service est proche de deploy/fmm-server.service du plan (§8.2) : Type=simple (pas de
# sd_notify dans le faux manager), TimeoutStopSec=180, Restart=no (pour observer un seul cycle).
set -euo pipefail
. /repo/tools/spike/lib.sh

v=$(resolve_version "${1:-2.1.25}")
install=$(fetch_headless "$v")
exe=$(headless_exe "$install")
FIX=$SPIKE_FIXTURES/process/$v
mkdir -p "$FIX"
ROOT=/var/lib/fmm-spike
rm -rf "$ROOT"; mkdir -p "$ROOT"
UNIT=fmm-spike
RP=27150
PW=$(python3 -c 'import secrets; print(secrets.token_hex(16))')

now() { date +%s.%N; }
dt() { python3 -c "import sys; print('%.2f' % (float(sys.argv[2]) - float(sys.argv[1])))" "$1" "$2"; }
sanitize() { sed -e "s#$install#<install>#g" -e "s#$ROOT#<wd>#g" -e "s#$PW#<rcon-password>#g"; }
zipcheck() { python3 -I -c 'import sys, zipfile
try:
    z = zipfile.ZipFile(sys.argv[1]); print("ok" if z.testzip() is None else "corrompu")
except Exception as e:
    print("illisible:" + type(e).__name__)' "$1"; }
listing() { (cd "$1/saves" && for f in *; do [ -e "$f" ] || continue
    echo "$f size=$(stat -c %s "$f") mtime=$(stat -c %y "$f" | cut -c12-23) zip=$(zipcheck "$f")"; done); }

wait_line() { # <fichier> <ERE> <timeout_s>
    local end=$(( $(date +%s) + $3 ))
    while [ "$(date +%s)" -lt "$end" ]; do grep -qE "$2" "$1" 2>/dev/null && return 0; sleep 0.1; done
    return 1
}

prepare_wd() { # <nom> -> chemin
    local wd=$ROOT/$1
    mkdir -p "$wd/saves"
    write_config "$install" "$wd" > /dev/null
    python3 -I - "$install/data/server-settings.example.json" "$wd/server-settings.json" <<'PY'
import json, sys
s = json.load(open(sys.argv[1]))
s.update({"name": "fmm-spike", "visibility": {"public": False, "lan": False}, "username": "", "password": "",
          "token": "", "require_user_verification": False, "auto_pause": False, "autosave_interval": 10})
json.dump(s, open(sys.argv[2], "w"), indent=2)
PY
    echo "$wd"
}

# --- Carte de test assez grosse pour que la sauvegarde de sortie dure (~0,5-1 s)
big=$ROOT/big.zip
wd=$(prepare_wd big)
timeout 300 "$exe" --config "$wd/config/config.ini" --create "$wd/saves/main.zip" > "$wd/create.log" 2>&1
"$exe" --config "$wd/config/config.ini" --server-settings "$wd/server-settings.json" --rcon-port "$RP" \
    --rcon-password "$PW" --start-server "$wd/saves/main.zip" > "$wd/stdout.log" 2>&1 &
gpid=$!
wait_line "$wd/stdout.log" 'Hosting game at' 120
RCON_PASSWORD=$PW python3 -I /repo/tools/spike/rcon.py -p "$RP" --wait 20 --timeout 900 '/sc rcon.print(1)' \
    "/sc local s = game.surfaces[1]; s.request_to_generate_chunks({0, 0}, ${SPIKE_BIG_RADIUS:-64}); s.force_generate_chunk_requests()" > /dev/null
kill -INT "$gpid"; wait "$gpid" || true
cp "$wd/saves/main.zip" "$big"
log "carte de test : $(stat -c %s "$big") octets"

run_case() { # <killmode> <stop|kill9>
    local km=$1 how=$2 name="systemd-$1-$2" wd t0 t1 mpid gpid since out
    wd=$(prepare_wd "$name")
    cp "$big" "$wd/saves/main.zip"
    out=$ROOT/$name.txt
    cat > "/etc/systemd/system/$UNIT.service" <<EOF
[Unit]
Description=fmm spike ($km)

[Service]
Type=simple
ExecStart=/usr/bin/python3 -I /repo/tools/spike/fakemgr.py --pidfile $wd/factorio.pid --log $wd/mgr.log --budget 165 -- $exe --config $wd/config/config.ini --server-settings $wd/server-settings.json --rcon-port $RP --rcon-password $PW --start-server $wd/saves/main.zip
StandardOutput=append:$wd/stdout.log
StandardError=append:$wd/stdout.log
KillMode=$km
TimeoutStopSec=180
Restart=no
EOF
    systemctl daemon-reload
    sleep 1.1  # --since a la seconde : separe ce cas du precedent
    since=$(date '+%Y-%m-%d %H:%M:%S')
    systemctl start "$UNIT"
    wait_line "$wd/stdout.log" 'Hosting game at' 120 || { log "$name : pas de Hosting game"; }
    sleep 2
    mpid=$(systemctl show -p MainPID --value "$UNIT")
    gpid=$(cat "$wd/factorio.pid")
    local nb; nb=$(wc -l < "$wd/stdout.log")
    t0=$(now)
    case $how in
        stop) systemctl stop "$UNIT" ;;
        kill9) kill -9 "$mpid" ;;
    esac
    # Attente : unite inactive et jeu disparu
    local end=$(( $(date +%s) + 200 ))
    while [ "$(date +%s)" -lt "$end" ]; do
        st=$(systemctl is-active "$UNIT" || true)
        if [ "$st" != active ] && [ "$st" != deactivating ] && [ ! -d "/proc/$gpid" ]; then break; fi
        sleep 0.05
    done
    t1=$(now)
    {
        echo "=== KillMode=$km, arret par $how (systemd $(systemctl --version | head -n1 | awk '{print $2}'), Factorio $v)"
        echo "fin de l'unite et du jeu : $(dt "$t0" "$t1") s apres l'action ; etat final : $(systemctl is-active "$UNIT" || true)" \
             "; Result=$(systemctl show -p Result --value "$UNIT") ; ExecMainStatus=$(systemctl show -p ExecMainStatus --value "$UNIT")"
        echo "--- saves (main.zip copie de la carte de test : $(stat -c %s "$big") octets)"; listing "$wd"
        echo "--- journal du jeu apres l'action"; tail -n "+$((nb + 1))" "$wd/stdout.log" | grep -v '^\[fakemgr' | sanitize
        echo "--- journal du faux manager"; cat "$wd/mgr.log" 2>/dev/null | sanitize
        echo "--- journalctl -u $UNIT"; journalctl -u "$UNIT" --since "$since" --no-pager -o short-precise | sanitize | sed -E 's/^[A-Z][a-z]{2} [0-9]+ //'             | awk '/Killing process .* with signal SIGKILL/ { if (!k) print; k++; next }
                   { if (k > 1) print "    ... (" k - 1 " autres lignes « Killing process ... with signal SIGKILL » : threads du jeu)"; k = 0; print }'
    } > "$out"
    systemctl reset-failed "$UNIT" 2>/dev/null || true
    [ -d "/proc/$gpid" ] && kill -9 "$gpid" 2>/dev/null || true
    cp "$out" "$FIX/$name.txt"
    log "$name : $(sed -n 2p "$out")"
}

for km in mixed control-group; do
    for how in stop kill9; do
        run_case "$km" "$how"
    done
done
log "fixtures : $FIX/systemd-*.txt"
