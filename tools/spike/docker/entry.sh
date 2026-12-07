#!/usr/bin/env bash
# Point d'entree du conteneur de tools/spike/process-docker.sh : prepare une partie (carte assez
# grosse pour que la sauvegarde dure), puis remplace le shell par le faux manager (fakemgr.py),
# qui devient l'enfant direct de tini (docker run --init), comme fmm-server dans le plan (§8.1).
set -euo pipefail
. /repo/tools/spike/lib.sh
v=$(resolve_version "${1:-2.1.25}")
install=$(fetch_headless "$v")
exe=$(headless_exe "$install")
wd=/data/game
rm -rf "$wd"; mkdir -p "$wd/saves"
cfg=$(write_config "$install" "$wd")
python3 -I - "$install/data/server-settings.example.json" "$wd/server-settings.json" <<'PY'
import json, sys
s = json.load(open(sys.argv[1]))
s.update({"name": "fmm-spike", "visibility": {"public": False, "lan": False}, "username": "", "password": "",
          "token": "", "require_user_verification": False, "auto_pause": False, "autosave_interval": 10})
json.dump(s, open(sys.argv[2], "w"), indent=2)
PY
PW=$(python3 -c 'import secrets; print(secrets.token_hex(16))')
timeout 300 "$exe" --config "$cfg" --create "$wd/saves/main.zip" > "$wd/create.log" 2>&1
"$exe" --config "$cfg" --server-settings "$wd/server-settings.json" --rcon-port 27160 --rcon-password "$PW" \
    --start-server "$wd/saves/main.zip" > "$wd/prep.log" 2>&1 &
gpid=$!
RCON_PASSWORD=$PW python3 -I /repo/tools/spike/rcon.py -p 27160 --wait 60 --timeout 900 '/sc rcon.print(1)' \
    "/sc local s = game.surfaces[1]; s.request_to_generate_chunks({0, 0}, ${SPIKE_BIG_RADIUS:-64}); s.force_generate_chunk_requests()" > /dev/null
kill -INT "$gpid"; wait "$gpid" || true
echo "PREP_DONE main.zip=$(stat -c %s "$wd/saves/main.zip")"
exec python3 -I /repo/tools/spike/fakemgr.py --pidfile "$wd/factorio.pid" --log "$wd/mgr.log" --budget 100 -- \
    "$exe" --config "$cfg" --server-settings "$wd/server-settings.json" --start-server "$wd/saves/main.zip"
