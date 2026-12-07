#!/usr/bin/env bash
# Repetition du cas « second SIGINT pendant la sauvegarde de sortie » (verification adversariale de
# process.sh sigint2) : un passage de process.sh 2.0.77 a vu le jeu se BLOQUER apres le 1er SIGINT
# (plus aucune ligne apres « Received SIGINT, shutting down », SIGKILL au bout de 300 s), au lieu de
# « Received second SIGINT, terminating immediately ». Ce script repete le scenario pour estimer la
# frequence, avec en temoin des arrets par un seul SIGINT.
#
#   tools/spike/in-docker.sh tools/spike/sigint2-repro.sh [version ...]     (defaut : 2.0.77 stable)
#   SPIKE_REPRO_ROUNDS=<n>   nombre de tours (defaut 2) ; un tour = 4 doubles SIGINT + 2 SIGINT seuls
#
# Chaque essai : carte de ~40 chunks de rayon, /server-save, puis SIGINT 0,2 s apres « Saving finished »
# (comme process.sh), 2e SIGINT apres <delai> s ; « bloque » = toujours vivant 30 s apres (SIGKILL).
# Fixture : tools/spike/fixtures/process/sigint2-repro.txt
set -euo pipefail
. "$(dirname "$0")/lib.sh"

VERSIONS=${*:-2.0.77 stable}
ROUNDS=${SPIKE_REPRO_ROUNDS:-2}
PW=spike-repro-pw
RPORT=27500
OUT=$SPIKE_FIXTURES/process/sigint2-repro.txt
mkdir -p "$(dirname "$OUT")"

rcon() { RCON_PASSWORD=$PW python3 -I "$SPIKE_DIR/rcon.py" -p "$RPORT" --wait 30 "$@"; }
alive() { kill -0 "$1" 2>/dev/null && ! grep -q '^State:.*Z' "/proc/$1/status" 2>/dev/null; }
wait_line() { # <fichier> <ERE> <timeout_s>
    local end=$(( $(date +%s) + $3 ))
    while [ "$(date +%s)" -lt "$end" ]; do grep -qE "$2" "$1" 2>/dev/null && return 0; sleep 0.05; done
    return 1
}

{
    echo "# sigint2-repro.sh : $(date -u +%F) ; $ROUNDS tour(s) par version"
    echo "# mode dX = SIGINT puis 2e SIGINT X s plus tard ; s = un seul SIGINT ; bloque = vivant 30 s apres"
} > "$OUT"

for spec in $VERSIONS; do
    v=$(resolve_version "$spec")
    install=$(fetch_headless "$v"); exe=$(headless_exe "$install")
    R=/tmp/sigint2-repro-$v; [ -e /.dockerenv ] || R=$SPIKE_WORK/sigint2-repro-$v
    rm -rf "$R"; mkdir -p "$R/gen/saves"
    python3 -I - "$install/data/server-settings.example.json" "$R/server-settings.json" <<'PY'
import json, sys
s = json.load(open(sys.argv[1]))
s.update({"visibility": {"public": False, "lan": False}, "require_user_verification": False,
          "auto_pause": False, "autosave_interval": 10, "non_blocking_saving": False})
json.dump(s, open(sys.argv[2], "w"), indent=2)
PY
    # Carte de test (une fois par version)
    cfg=$(write_config "$install" "$R/gen")
    timeout 300 "$exe" --config "$cfg" --create "$R/gen/saves/main.zip" > "$R/gen/create.log" 2>&1
    "$exe" --config "$cfg" --server-settings "$R/server-settings.json" --rcon-bind "127.0.0.1:$RPORT" \
        --rcon-password "$PW" --start-server "$R/gen/saves/main.zip" > "$R/gen/stdout.log" 2>&1 &
    pid=$!
    wait_line "$R/gen/stdout.log" 'Starting RCON interface' 120 || die "pas de RCON ($v)"
    rcon '/sc rcon.print(1)' '/sc rcon.print(1)' > /dev/null
    rcon --timeout 600 "/sc local s = game.surfaces[1]; s.request_to_generate_chunks({0, 0}, 40); s.force_generate_chunk_requests()" > /dev/null
    kill -INT "$pid"; wait "$pid" || true
    cp "$R/gen/saves/main.zip" "$R/big.zip"
    echo "## Factorio $v : carte de test $(stat -c %s "$R/big.zip") octets" >> "$OUT"

    modes=""
    for _ in $(seq 1 "$ROUNDS"); do modes="$modes d0.05 d0.1 d0.17 d0.25 s s"; done
    i=0; nd=0; hd=0; ns=0; hs=0
    for mode in $modes; do
        i=$((i + 1)); w=$R/it$i; mkdir -p "$w/saves"; cp "$R/big.zip" "$w/saves/main.zip"
        c=$(write_config "$install" "$w")
        "$exe" --config "$c" --server-settings "$R/server-settings.json" --rcon-bind "127.0.0.1:$RPORT" \
            --rcon-password "$PW" --start-server "$w/saves/main.zip" > "$w/stdout.log" 2>&1 &
        pid=$!
        wait_line "$w/stdout.log" 'Starting RCON interface' 120 || die "pas de RCON ($v, essai $i)"
        sleep 1
        rcon /server-save > /dev/null; wait_line "$w/stdout.log" 'Saving finished' 120 || true
        sleep 0.2
        t0=$(date +%s.%N); kill -INT "$pid"
        case $mode in d*) sleep "${mode#d}"; if alive "$pid"; then kill -INT "$pid"; fi ;; esac
        end=$(( $(date +%s) + 30 ))
        while alive "$pid" && [ "$(date +%s)" -lt "$end" ]; do sleep 0.05; done
        hung=non; if alive "$pid"; then hung=OUI; kill -9 "$pid" 2>/dev/null || true; fi
        set +e; wait "$pid" 2>/dev/null; rc=$?; set -e
        case $mode in d*) nd=$((nd + 1)); [ "$hung" = OUI ] && hd=$((hd + 1)) ;; *) ns=$((ns + 1)); [ "$hung" = OUI ] && hs=$((hs + 1)) ;; esac
        printf '%s essai %2d mode=%-5s code=%-3s bloque=%-3s duree=%5ss | %s\n' "$v" "$i" "$mode" "$rc" "$hung" \
            "$(python3 -c "import sys, time; print('%.2f' % (time.time() - float(sys.argv[1])))" "$t0")" \
            "$(grep -oE 'Received (second )?SIG[A-Z]+|Quitting: signal|Saving map as|Saving progress: 100|Goodbye' "$w/stdout.log" | tr '\n' ';')" \
            | tee -a "$OUT" >&2
        rm -f "$w/saves/"*.zip
    done
    echo "bilan $v : double SIGINT bloque $hd/$nd ; SIGINT seul bloque $hs/$ns" | tee -a "$OUT" >&2
done
