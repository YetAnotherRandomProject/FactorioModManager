#!/usr/bin/env bash
# Spike « processus, RCON, signaux » (etape 0 du plan serveur manager, §5.1 a §5.4, §5.7).
#
#   tools/spike/in-docker.sh tools/spike/process.sh [version] [scenario ...]
#
#   version   : 2.1.25 | stable | latest-2.0 | ... (defaut : stable)
#   scenarios : startup rcon0 frag lists settings sigint sigterm sighup quit sigint2 sigmix
#               timefmt kill9 autosave pdeathsig joinfmt wlsave autopause auth   (defaut : tous)
#
# Fixtures : tools/spike/fixtures/process/<version>/
#   - les chemins sont remplaces par <install> (installation) et <wd> (dossier d'ecriture),
#     le mot de passe RCON par <rcon-password> ;
#   - *.stdout.log : stdout+stderr du jeu ; *.console.log : fichier --console-log ;
#   - rcon-*.txt : transcriptions (>>> commande, puis le corps de la reponse) ;
#   - rcon-*.jsonl : details par commande (paquets, tailles, instants, segments TCP) ;
#   - *.summary.txt : constats chiffres (codes de sortie, durees, fichiers).
# Les dossiers de travail sont dans /tmp du conteneur (systeme de fichiers rapide) puis
# copies, sans les zips, dans tools/spike/.work/process-<version>/.
set -euo pipefail
. "$(dirname "$0")/lib.sh"

v=$(resolve_version "${1:-stable}")
[ $# -gt 0 ] && shift
SCENARIOS=${*:-startup rcon0 frag lists settings sigint sigterm sighup quit sigint2 sigmix timefmt kill9 autosave pdeathsig joinfmt wlsave autopause auth}

install=$(fetch_headless "$v")
exe=$(headless_exe "$install")
FIX=$SPIKE_FIXTURES/process/$v
mkdir -p "$FIX"
if [ -e /.dockerenv ]; then WROOT=/tmp/fmm-process-$v; else WROOT=$SPIKE_WORK/process-$v.tmp; fi
rm -rf "$WROOT"; mkdir -p "$WROOT"
PW=$(python3 -c 'import secrets; print(secrets.token_hex(16))')
RCON_PY=$SPIKE_DIR/rcon.py
UDP_PORT=34197
SERVER_PID=""

now() { date +%s.%N; }
dt() { python3 -c "import sys; print('%.2f' % (float(sys.argv[2]) - float(sys.argv[1])))" "$1" "$2"; }

# Remplace chemins et mot de passe dans un fichier texte (sortie sur stdout).
sanitize() { # <fichier>
    sed -e "s#$install#<install>#g" -e "s#$WROOT#<wd>#g" -e "s#$PW#<rcon-password>#g" "$1"
}
fixture() { # <source> <nom de fixture>
    if [ -f "$1" ]; then sanitize "$1" > "$FIX/$2"; else echo "(absent : $(basename "$1"))" > "$FIX/$2"; fi
}

alive() { # <pid> : vivant et pas zombie
    local s
    s=$(awk '{print $3}' "/proc/$1/stat" 2>/dev/null) || return 1
    [ "$s" != Z ]
}

wait_line() { # <fichier> <ERE> <timeout_s> [pid] : attend une ligne
    local f=$1 re=$2 end=$(( $(date +%s) + $3 )) pid=${4:-$SERVER_PID}
    while [ "$(date +%s)" -lt "$end" ]; do
        grep -qE "$re" "$f" 2>/dev/null && return 0
        if [ -n "$pid" ] && ! alive "$pid"; then
            grep -qE "$re" "$f" 2>/dev/null && return 0
            return 2
        fi
        sleep 0.1
    done
    return 1
}

# Attend la fin du processus (au plus <timeout_s>), puis SIGKILL. Code de sortie dans EXIT_RC
# (pas de $(...) : wait doit tourner dans le shell parent du jeu).
wait_exit() { # <pid> <timeout_s>
    local pid=$1 end=$(( $(date +%s) + $2 )) rc
    while alive "$pid" && [ "$(date +%s)" -lt "$end" ]; do sleep 0.05; done
    if alive "$pid"; then log "pid $pid toujours vivant apres $2 s : SIGKILL"; kill -9 "$pid" 2>/dev/null || true; fi
    set +e; wait "$pid" 2>/dev/null; rc=$?; set -e
    EXIT_RC=$rc
}

rcon() { # <port> [options rcon.py] commandes...
    local port=$1; shift
    RCON_PASSWORD=$PW python3 -I "$RCON_PY" -p "$port" --wait 30 "$@"
}

# Transcription + details ; ajoute aux fixtures rcon-<nom>.txt / .jsonl.
rcon_fix() { # <nom> <port> commandes...
    local name=$1 port=$2; shift 2
    rcon "$port" --max-print 800 --raw-out "$WROOT/rcon-$name.jsonl" "$@" | tee -a "$WROOT/rcon-$name.txt"
}

# Sauvegarde de base (creee une fois) et parametres serveur du spike.
BASE_SAVE=$WROOT/base.zip
make_base_save() {
    [ -f "$BASE_SAVE" ] && return 0
    local wd=$WROOT/create
    mkdir -p "$wd"
    timeout 300 "$exe" --config "$(write_config "$install" "$wd")" --create "$BASE_SAVE" > "$wd/create.log" 2>&1 \
        || { cat "$wd/create.log" >&2; die "--create"; }
}

# server-settings.json : exemple officiel + surcharges du spike (pas de matchmaking public,
# pas de verification de compte, pas de pause auto pour que le temps de jeu avance).
write_server_settings() { # <fichier> [json de surcharges]
    local over=${2:-}
    [ -n "$over" ] || over='{}'
    python3 -I - "$install/data/server-settings.example.json" "$1" "$over" <<'PY'
import json, sys
s = json.load(open(sys.argv[1]))
s.update({"name": "fmm-spike", "description": "spike process", "visibility": {"public": False, "lan": False},
          "username": "", "password": "", "token": "", "game_password": "",
          "require_user_verification": False, "auto_pause": False, "autosave_interval": 10,
          "autosave_slots": 3, "autosave_only_on_server": True, "non_blocking_saving": False})
s.update(json.loads(sys.argv[3]))
json.dump(s, open(sys.argv[2], "w"), indent=2)
PY
}

new_instance() { # <nom> [json de surcharges server-settings] -> chemin
    local wd=$WROOT/$1
    rm -rf "$wd"; mkdir -p "$wd/saves"
    write_config "$install" "$wd" > /dev/null
    cp "$BASE_SAVE" "$wd/saves/main.zip"
    write_server_settings "$wd/server-settings.json" "${2:-}"
    echo "$wd"
}

# Lance le serveur en arriere-plan (jamais via un shell intermediaire). SERVER_PID recoit le pid.
launch() { # <wd> <rcon_port|-> args supplementaires...
    local wd=$1 rport=$2; shift 2
    local rargs=()
    [ "$rport" = - ] || rargs=(--rcon-port "$rport" --rcon-password "$PW")
    "$exe" --config "$wd/config/config.ini" \
        --server-settings "$wd/server-settings.json" --port "$UDP_PORT" \
        --console-log "$wd/console.log" "${rargs[@]}" "$@" > "$wd/stdout.log" 2>&1 &
    SERVER_PID=$!
    echo "$wd/stdout.log"
}

wait_hosting() { # <wd>
    wait_line "$1/stdout.log" 'Hosting game at' 180 || { tail -n 30 "$1/stdout.log" >&2; die "pas de 'Hosting game at'"; }
    # L'etat InGame suit de peu Hosting game.
    wait_line "$1/stdout.log" 'to\(InGame\)' 60 || true
}

saves_listing() { # <wd>
    (cd "$1/saves" && for f in *; do
        [ -e "$f" ] || continue
        printf '%s size=%s mtime=%s zip=%s\n' "$f" "$(stat -c %s "$f")" "$(stat -c %y "$f" | cut -c1-23)" \
            "$(python3 -I -c 'import sys, zipfile
try:
    z = zipfile.ZipFile(sys.argv[1]); bad = z.testzip(); print("ok" if bad is None else "corrompu:" + bad)
except Exception as e:
    print("illisible:" + type(e).__name__)' "$f")"
    done)
}

# Lignes du journal a partir de la premiere occurrence d'un motif.
log_from() { # <fichier> <ERE>
    awk -v re="$2" 'f || $0 ~ re { f = 1; print }' "$1"
}

# =====================================================================================
sc_startup() {
    local wd rp=27101 t0 t1 rc
    wd=$(new_instance startup)
    : > "$WROOT/rcon-startup.txt"
    t0=$(now)
    launch "$wd" "$rp" --start-server "$wd/saves/main.zip" --server-id "$wd/server-id.json" > /dev/null
    wait_hosting "$wd"; t1=$(now)
    sleep 2
    rcon_fix startup "$rp" /version /time '/players online' /players '/p o' /admins '/whitelist get' /bans \
        '/server-save' > /dev/null
    wait_line "$wd/stdout.log" 'Saving finished' 30 || true
    sleep 5
    rcon_fix startup "$rp" /time /save '/save spike-named' > /dev/null
    sleep 1
    rcon_fix startup "$rp" /help '/help time' '/help players' '/help server-save' '/help whitelist' \
        '/help config' '/config' 'bonjour depuis rcon' '/commande-inexistante' > /dev/null
    # 2e connexion avec un mauvais mot de passe
    { echo ">>> (auth mauvais mot de passe)"; RCON_PASSWORD=mauvais python3 -I "$RCON_PY" -p "$rp" --json 2>&1 || echo "rc=$?"; } \
        >> "$WROOT/rcon-startup.txt"
    # Sockets ouverts par le jeu
    ss -lntup 2>/dev/null | sed "s/pid=$SERVER_PID/pid=<factorio>/" > "$wd/sockets.txt" || true
    saves_listing "$wd" > "$wd/saves-before-sigint.txt"
    local ts; ts=$(now); kill -INT "$SERVER_PID"; wait_exit "$SERVER_PID" 120; rc=$EXIT_RC; local te; te=$(now)
    saves_listing "$wd" > "$wd/saves-after-sigint.txt"
    {
        echo "version: $v"
        echo "demarrage -> 'Hosting game at' : $(dt "$t0" "$t1") s"
        echo "SIGINT -> sortie : $(dt "$ts" "$te") s, code de sortie $rc"
        echo "--server-id $wd/server-id.json : $( [ -f "$wd/server-id.json" ] && { echo present; cat "$wd/server-id.json"; } || echo 'absent apres arret')"
        echo "--- sockets (ss -lntup)"; cat "$wd/sockets.txt"
        echo "--- saves avant SIGINT"; cat "$wd/saves-before-sigint.txt"
        echo "--- saves apres SIGINT"; cat "$wd/saves-after-sigint.txt"
        echo "--- fichiers du dossier d'ecriture"; (cd "$wd" && find . -maxdepth 2 -not -path './temp*' | sort)
    } > "$wd/summary.txt"
    fixture "$wd/stdout.log" startup.stdout.log
    fixture "$wd/console.log" startup.console.log
    fixture "$wd/summary.txt" startup.summary.txt
    fixture "$WROOT/rcon-startup.txt" rcon-startup.txt
    fixture "$WROOT/rcon-startup.jsonl" rcon-startup.jsonl
}

# --rcon-port 0 et --rcon-bind 127.0.0.1:0 : accepte ? port annonce ?
sc_rcon0() {
    local out="$WROOT/rcon0.summary.txt" wd variant
    : > "$out"
    for variant in port0 bind0 bindport; do
        wd=$(new_instance "rcon0-$variant")
        case $variant in
            port0) launch "$wd" 0 --start-server "$wd/saves/main.zip" > /dev/null ;;
            bind0) launch "$wd" - --rcon-bind 127.0.0.1:0 --rcon-password "$PW" --start-server "$wd/saves/main.zip" > /dev/null ;;
            bindport) launch "$wd" - --rcon-bind 127.0.0.1:27103 --rcon-password "$PW" --start-server "$wd/saves/main.zip" > /dev/null ;;
        esac
        local st=ok
        wait_line "$wd/stdout.log" 'Hosting game at' 180 || st="pas de Hosting game (rc=$?)"
        sleep 1
        {
            echo "=== variante $variant : $st"
            echo "--- lignes RCON / reseau du journal"
            grep -nE 'RCON|rcon|Hosting game|Opening socket|port' "$wd/stdout.log" | sanitize /dev/stdin || true
            echo "--- sockets TCP en ecoute du jeu (ss -lntp)"
            ss -lntp 2>/dev/null | grep -E "pid=$SERVER_PID[,)]" | sed "s/pid=$SERVER_PID/pid=<factorio>/" || echo "(aucun)"
        } >> "$out"
        local port
        port=$(ss -lntp 2>/dev/null | grep -E "pid=$SERVER_PID[,)]" | awk '{print $4}' | sed 's/.*://' | head -n1 || true)
        if [ -n "$port" ]; then
            echo "--- RCON sur le port $port" >> "$out"
            rcon "$port" /version >> "$out" 2>&1 || echo "rcon rc=$?" >> "$out"
        fi
        if alive "$SERVER_PID"; then kill -INT "$SERVER_PID"; fi
        wait_exit "$SERVER_PID" 60; echo "code de sortie : $EXIT_RC" >> "$out"
        fixture "$wd/stdout.log" "rcon0-$variant.stdout.log"
    done
    fixture "$out" rcon0.summary.txt
}

# Fragmentation RCON et commandes Lua (succes).
sc_frag() {
    local wd rp=27104
    wd=$(new_instance frag)
    : > "$WROOT/rcon-frag.txt"
    launch "$wd" "$rp" --start-server "$wd/saves/main.zip" > /dev/null
    wait_hosting "$wd"
    rcon_fix frag "$rp" --idle-ms 500 \
        '/sc rcon.print("premier")' \
        '/sc rcon.print("second")' \
        '/c rcon.print(game.tick)' \
        "/sc rcon.print(string.rep('a', 4000))" \
        "/sc rcon.print(string.rep('b', 4086))" \
        "/sc rcon.print(string.rep('c', 4087))" \
        "/sc rcon.print(string.rep('d', 4096))" \
        "/sc rcon.print(string.rep('x', 20000))" \
        "/sc for i = 1, 5 do rcon.print(string.rep(tostring(i), 3000)) end" \
        "/sc rcon.print(string.rep('y', 1000000))" \
        "/sc rcon.print(string.rep('z', 5000000))" \
        "/sc error('boom')" \
        "/sc game.print('vers le chat')" \
        > /dev/null
    # Sentinelle : le jeu repond-il a un paquet vide de type 0 ?
    rcon_fix frag "$rp" --sentinel --idle-ms 500 "/sc rcon.print(string.rep('s', 20000))" /time > /dev/null
    # Deux commandes envoyees sans attendre (ordre des reponses)
    python3 -I - "$RCON_PY" "$rp" "$PW" >> "$WROOT/rcon-frag.txt" <<'PY'
import importlib.util, sys, time; sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("rcon", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
r = m.Rcon("127.0.0.1", int(sys.argv[2])); ok, _ = r.auth(sys.argv[3])
r.send_packet(100, m.EXEC, "/sc rcon.print(string.rep('p', 10000))")
r.send_packet(101, m.EXEC, "/time")
t0 = time.monotonic(); got = []
while True:
    try:
        p = r.read_packet(1.0)
    except Exception:
        break
    got.append((p["id"], len(p["body"]), round((p["t"] - t0) * 1000, 1)))
print(">>> (pipeline : id 100 = 10000 octets, id 101 = /time)")
print("paquets recus (id, taille du corps, ms) : %s" % got)
PY
    kill -INT "$SERVER_PID"; local rc; wait_exit "$SERVER_PID" 60; rc=$EXIT_RC
    # Relance sur la save ou les commandes Lua ont ete acceptees : l'avertissement revient-il ?
    mv "$wd/stdout.log" "$wd/stdout-1.log"
    launch "$wd" "$rp" --start-server "$wd/saves/main.zip" > /dev/null
    wait_hosting "$wd"
    { echo ">>> (relance du serveur sur la save sauvegardee)"; } >> "$WROOT/rcon-frag.txt"
    rcon_fix frag "$rp" '/sc rcon.print("apres relance")' > /dev/null
    kill -INT "$SERVER_PID"; wait_exit "$SERVER_PID" 60
    # Save neuve, premiere commande en /c (non silencieuse)
    local wd3; wd3=$(new_instance frag-c)
    launch "$wd3" "$rp" --start-server "$wd3/saves/main.zip" > /dev/null
    wait_hosting "$wd3"
    { echo ">>> (save neuve : premiere commande en /c)"; } >> "$WROOT/rcon-frag.txt"
    rcon_fix frag "$rp" '/c rcon.print("c-1")' '/c rcon.print("c-2")' > /dev/null
    kill -INT "$SERVER_PID"; wait_exit "$SERVER_PID" 60
    { grep -nE 'COMMAND|WARNING|achievement' "$wd/stdout-1.log" | sed 's/^/session 1 : /'
      grep -nE 'COMMAND|WARNING|achievement' "$wd/stdout.log" | sed 's/^/relance : /'
      grep -nE 'COMMAND|WARNING|achievement' "$wd3/stdout.log" | sed 's/^/save neuve \/c : /'
    } | sanitize /dev/stdin > "$wd/lua-log-lines.txt" || true
    python3 -I - "$WROOT/rcon-frag.jsonl" > "$WROOT/frag.summary.txt" <<'PY'
import json, sys
print("%-62s %9s %4s %s" % ("commande", "corps", "nb", "paquets (id:taille_corps@ms) | segments TCP recus"))
for line in open(sys.argv[1]):
    r = json.loads(line)
    pk = " ".join("%d:%d@%s" % (p["id"], p["body_len"], p["t_ms"]) for p in r["packets"])
    tcp = r["tcp_recv_sizes"]
    tcp_s = "%d segments, max %d" % (len(tcp), max(tcp)) if tcp else "-"
    print("%-62s %9d %4d %s | %s%s" % (r["cmd"][:62], r["body_len"], len(r["packets"]), pk[:120], tcp_s,
          "" if r["sentinel_answered"] is None else " | sentinelle repondue=%s" % r["sentinel_answered"]))
PY
    { cat "$WROOT/frag.summary.txt"; echo "--- lignes du journal liees aux commandes Lua"; cat "$wd/lua-log-lines.txt"; echo "code de sortie : $rc"; } > "$WROOT/frag.summary2.txt"
    fixture "$WROOT/frag.summary2.txt" frag.summary.txt
    fixture "$WROOT/rcon-frag.txt" rcon-frag.txt
    fixture "$WROOT/rcon-frag.jsonl" rcon-frag.jsonl
    fixture "$wd/stdout-1.log" frag.stdout.log
}

# Listes de joueurs : modifiees a chaud ? fichiers reecrits quand ?
lists_snapshot() { # <wd> <etiquette>
    local f
    echo "=== $2"
    for f in server-adminlist.json server-whitelist.json server-banlist.json; do
        if [ -f "$1/$f" ]; then
            printf -- '--- %s (mtime %s)\n' "$f" "$(stat -c %y "$1/$f" | cut -c1-23)"
            cat "$1/$f"; echo
        else
            echo "--- $f : absent"
        fi
    done
}
sc_lists() {
    local wd rp=27105 out
    wd=$(new_instance lists)
    out=$WROOT/lists.snapshots.txt
    echo '["alice"]' > "$wd/server-whitelist.json"
    echo '[{"username": "mallory", "reason": "spike"}]' > "$wd/server-banlist.json"
    echo '["admin1"]' > "$wd/server-adminlist.json"
    lists_snapshot "$wd" "avant demarrage" > "$out"
    : > "$WROOT/rcon-lists.txt"
    sleep 1.1
    launch "$wd" "$rp" --start-server "$wd/saves/main.zip" \
        --server-adminlist "$wd/server-adminlist.json" --server-whitelist "$wd/server-whitelist.json" \
        --use-server-whitelist --server-banlist "$wd/server-banlist.json" > /dev/null
    wait_hosting "$wd"
    lists_snapshot "$wd" "apres demarrage" >> "$out"
    local step
    for step in '/whitelist get' '/whitelist add bob' '/whitelist remove alice' '/whitelist get' \
                '/whitelist enable' '/whitelist disable' '/whitelist' \
                '/ban carol griefing de test' '/bans' '/unban mallory' '/bans' '/kick carol' \
                '/promote dave' '/admins' '/demote admin1' '/admins' '/purge carol'; do
        sleep 1.1
        rcon_fix lists "$rp" "$step" > /dev/null
        lists_snapshot "$wd" "apres $step" >> "$out"
    done
    kill -INT "$SERVER_PID"; local rc; wait_exit "$SERVER_PID" 60; rc=$EXIT_RC
    lists_snapshot "$wd" "apres arret (SIGINT, code $rc)" >> "$out"
    grep -nE '\[(BAN|UNBANNED|KICK|PROMOTE|DEMOTE|WHITELIST|JOIN|LEAVE|CHAT|COMMAND)\]' "$wd/stdout.log" > "$wd/tags.txt" || true
    { echo "--- lignes [TAG] de stdout"; cat "$wd/tags.txt"; echo "--- console.log"; cat "$wd/console.log" 2>/dev/null; } >> "$out"
    fixture "$out" lists.snapshots.txt
    fixture "$WROOT/rcon-lists.txt" rcon-lists.txt
    fixture "$wd/stdout.log" lists.stdout.log

    # --use-server-whitelist avec un argument booleen : accepte ?
    local o2=$WROOT/lists-flag.txt; : > "$o2"
    local val
    for val in false true; do
        wd=$(new_instance "lists-flag-$val")
        echo '["alice"]' > "$wd/server-whitelist.json"
        launch "$wd" "$rp" --start-server "$wd/saves/main.zip" --server-whitelist "$wd/server-whitelist.json" \
            --use-server-whitelist "$val" > /dev/null
        local st=ok; wait_line "$wd/stdout.log" 'Hosting game at' 120 || st="echec (wait_line=$? : 1 = delai depasse, 2 = jeu termine)"
        { echo "=== --use-server-whitelist $val : $st"; tail -n 3 "$wd/stdout.log"
          grep -E ' Error ' "$wd/stdout.log" | grep -v InterruptibleStdioStream | sanitize /dev/stdin || true; } >> "$o2"
        if alive "$SERVER_PID"; then rcon "$rp" '/whitelist get' >> "$o2" 2>&1 || true; kill -INT "$SERVER_PID"; fi
        wait_exit "$SERVER_PID" 60; echo "code de sortie : $EXIT_RC" >> "$o2"
        wd=$(new_instance "lists-flag-eq-$val")
        echo '["alice"]' > "$wd/server-whitelist.json"
        launch "$wd" "$rp" --start-server "$wd/saves/main.zip" --server-whitelist "$wd/server-whitelist.json" \
            "--use-server-whitelist=$val" > /dev/null
        st=ok; wait_line "$wd/stdout.log" 'Hosting game at' 120 || st="echec (wait_line=$? : 1 = delai depasse, 2 = jeu termine)"
        { echo "=== --use-server-whitelist=$val : $st"; tail -n 3 "$wd/stdout.log"
          grep -E ' Error ' "$wd/stdout.log" | grep -v InterruptibleStdioStream | sanitize /dev/stdin || true; } >> "$o2"
        if alive "$SERVER_PID"; then rcon "$rp" '/whitelist get' >> "$o2" 2>&1 || true; kill -INT "$SERVER_PID"; fi
        wait_exit "$SERVER_PID" 60; echo "code de sortie : $EXIT_RC" >> "$o2"
    done
    # Sans aucune option de liste : ou les commandes ecrivent-elles ?
    wd=$(new_instance lists-default)
    launch "$wd" "$rp" --start-server "$wd/saves/main.zip" > /dev/null
    wait_hosting "$wd"
    { echo "=== sans --server-*list ni --use-server-whitelist"; rcon "$rp" '/whitelist get' '/whitelist add zed'         '/whitelist enable' '/whitelist get' '/ban yan test' '/promote xav' '/whitelist disable' 2>&1; } >> "$o2"
    kill -INT "$SERVER_PID"; wait_exit "$SERVER_PID" 60
    { echo "code de sortie : $EXIT_RC"; echo "--- fichiers *list* crees dans le dossier d'ecriture";
      (cd "$wd" && for f in $(find . -name '*list*' | sort); do echo "$f : $(tr -d ' 
' < "$f")"; done); } >> "$o2"
    fixture "$o2" lists-flag.txt
}

# server-settings.json relu a chaud ? /config ? --server-id ?
sc_settings() {
    local wd rp=27106 out
    wd=$(new_instance settings '{"max_players": 5, "afk_autokick_interval": 0}')
    out=$WROOT/settings.txt
    : > "$WROOT/rcon-settings.txt"
    launch "$wd" "$rp" --start-server "$wd/saves/main.zip" --server-id "$wd/server-id.json" > /dev/null
    wait_hosting "$wd"
    sha256sum "$wd/server-settings.json" | cut -c1-16 > "$wd/ss.sha.start"
    rcon_fix settings "$rp" '/config get max-players' '/config get afk-autokick' '/config get autosave-interval' \
        '/config get name' '/config get description' '/config get password' '/config get visibility-public' > /dev/null
    # Modification du fichier pendant que le serveur tourne
    write_server_settings "$wd/server-settings.json" '{"max_players": 7, "description": "modifie a chaud", "autosave_interval": 3}'
    sha256sum "$wd/server-settings.json" | cut -c1-16 > "$wd/ss.sha.edited"
    sleep 5
    rcon_fix settings "$rp" '/config get max-players' '/config get description' '/config get autosave-interval' > /dev/null
    rcon_fix settings "$rp" '/config set max-players 9' '/config get max-players' '/config set description par rcon' \
        '/config get description' > /dev/null
    sleep 1
    sha256sum "$wd/server-settings.json" | cut -c1-16 > "$wd/ss.sha.after-set"
    kill -INT "$SERVER_PID"; local rc; wait_exit "$SERVER_PID" 60; rc=$EXIT_RC
    sha256sum "$wd/server-settings.json" | cut -c1-16 > "$wd/ss.sha.after-exit"
    {
        echo "sha server-settings.json : demarrage=$(cat "$wd/ss.sha.start") modifie=$(cat "$wd/ss.sha.edited")" \
             "apres /config set=$(cat "$wd/ss.sha.after-set") apres arret=$(cat "$wd/ss.sha.after-exit")"
        echo "max_players dans le fichier apres arret : $(python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get("max_players"))' "$wd/server-settings.json")"
        echo "--- --server-id"
        if [ -f "$wd/server-id.json" ]; then echo "fichier cree :"; sed -E 's/("[a-z_]*(id|secret)[a-z_]*" *: *")[^"]+/\1<masque>/g' "$wd/server-id.json"; else echo "fichier non cree (serveur non public)"; fi
        grep -nE -i 'server.?id|matching|auth' "$wd/stdout.log" | sanitize /dev/stdin || true
        echo "code de sortie : $rc"
    } > "$out"
    # --server-id avec un fichier existant (lecture)
    wd=$(new_instance settings-id)
    echo '{"server_id": "spike-fixed-id"}' > "$wd/server-id.json"
    launch "$wd" "$rp" --start-server "$wd/saves/main.zip" --server-id "$wd/server-id.json" > /dev/null
    local st=ok; wait_line "$wd/stdout.log" 'Hosting game at' 120 || st="echec (wait_line=$? : 1 = delai depasse, 2 = jeu termine)"
    { echo "--- --server-id avec fichier preexistant : $st"; grep -nE -i 'server.?id' "$wd/stdout.log" | sanitize /dev/stdin || true; }>> "$out"
    if alive "$SERVER_PID"; then kill -INT "$SERVER_PID"; fi
    wait_exit "$SERVER_PID" 60; echo "code de sortie : $EXIT_RC ; server-id.json apres : $(cat "$wd/server-id.json")" >> "$out"
    fixture "$out" settings.summary.txt
    fixture "$WROOT/rcon-settings.txt" rcon-settings.txt
}

# Signal unique (ou commande RCON d'arret, ex. /quit) sur une petite partie.
signal_case() { # <nom> <signal|/commande>
    local name=$1 sig=$2 wd rp=27107 ts te rc
    wd=$(new_instance "$name")
    launch "$wd" "$rp" --start-server "$wd/saves/main.zip" > /dev/null
    wait_hosting "$wd"
    sleep 3
    saves_listing "$wd" > "$wd/saves-before.txt"
    local nb; nb=$(wc -l < "$wd/stdout.log")
    ts=$(now)
    case $sig in
        /*) rcon "$rp" --timeout 5 "$sig" > "$wd/rcon-reply.txt" 2>&1 || echo "rcon rc=$?" >> "$wd/rcon-reply.txt" ;;
        *) kill "-$sig" "$SERVER_PID" ;;
    esac
    wait_exit "$SERVER_PID" 120; rc=$EXIT_RC; te=$(now)
    {
        [ -f "$wd/rcon-reply.txt" ] && { echo "--- reponse RCON"; cat "$wd/rcon-reply.txt"; }
        echo "version: $v ; signal $sig -> sortie en $(dt "$ts" "$te") s ; code de sortie $rc"
        echo "--- saves avant"; cat "$wd/saves-before.txt"
        echo "--- saves apres"; saves_listing "$wd"
        echo "--- journal apres le signal"; tail -n "+$((nb + 1))" "$wd/stdout.log" | sanitize /dev/stdin
    } > "$wd/summary.txt"
    fixture "$wd/summary.txt" "$name.summary.txt"
    fixture "$wd/stdout.log" "$name.stdout.log"
}
sc_sigint() { signal_case sigint INT; }
sc_sigterm() { signal_case sigterm TERM; }
sc_sighup() { signal_case sighup HUP; }
sc_quit() { signal_case quit /quit; }

# Second SIGINT pendant la sauvegarde de sortie, sur une grosse carte.
sc_sigint2() {
    local wd rp=27108 ts te rc radius=${SPIKE_BIG_RADIUS:-40} gap
    wd=$(new_instance sigint2)
    launch "$wd" "$rp" --start-server "$wd/saves/main.zip" > /dev/null
    wait_hosting "$wd"
    # La 1re commande Lua d'une partie est refusee (avertissement sur les succes) : amorce.
    rcon "$rp" '/sc rcon.print("amorce")' > /dev/null
    local t0; t0=$(now)
    rcon "$rp" --timeout 900 "/sc local s = game.surfaces[1]; s.request_to_generate_chunks({0, 0}, $radius); s.force_generate_chunk_requests(); local n = 0; for _ in s.get_chunks() do n = n + 1 end; rcon.print(n .. ' chunks')" > "$wd/gen.txt"
    echo "generation : $(tail -n1 "$wd/gen.txt") en $(dt "$t0" "$(now)") s" > "$wd/summary.txt"
    # Duree d'une sauvegarde normale
    local nb; nb=$(wc -l < "$wd/stdout.log")
    t0=$(now); rcon "$rp" /server-save > /dev/null
    wait_line "$wd/stdout.log" 'Saving finished' 300 || true
    echo "/server-save : $(dt "$t0" "$(now)") s (attente de 'Saving finished') ; taille $(stat -c %s "$wd/saves/main.zip") octets" >> "$wd/summary.txt"
    { echo "--- journal de /server-save"; tail -n "+$((nb + 1))" "$wd/stdout.log" | sanitize /dev/stdin; } >> "$wd/summary.txt"
    # Observation des fichiers pendant la sauvegarde de sortie
    ( end=$(( $(date +%s) + 60 )); while [ "$(date +%s)" -lt "$end" ]; do
        ls -l --time-style=+%T.%N "$wd/saves" 2>/dev/null | awk 'NR > 1 {print $6, $5, $7}'; echo ---; sleep 0.05; done ) > "$wd/saves-poll.txt" &
    local poll=$!
    nb=$(wc -l < "$wd/stdout.log")
    # 2e SIGINT au tiers de la duree d'une sauvegarde (mesuree ci-dessus dans le journal)
    local sdur; sdur=$(awk '/Saving game as/ { s = $1 } /Saving finished/ && s { print $1 - s; exit }' "$wd/stdout.log")
    gap=${SPIKE_SIGINT2_GAP:-$(python3 -c "import sys; print('%.3f' % max(0.02, float(sys.argv[1] or 0) / 3))" "$sdur")}
    echo "duree de sauvegarde d'apres le journal : ${sdur} s ; 2e SIGINT a +${gap} s" >> "$wd/summary.txt"
    ts=$(now); kill -INT "$SERVER_PID"; sleep "$gap"; local alive2=non
    if alive "$SERVER_PID"; then alive2=oui; kill -INT "$SERVER_PID"; fi
    wait_exit "$SERVER_PID" 300; rc=$EXIT_RC; te=$(now)
    kill "$poll" 2>/dev/null || true; wait "$poll" 2>/dev/null || true
    {
        echo "SIGINT, puis 2e SIGINT ${gap} s plus tard (jeu encore vivant : $alive2) -> sortie en $(dt "$ts" "$te") s ; code de sortie $rc"
        echo "--- saves apres"; saves_listing "$wd"
        echo "--- fichiers vus pendant l'arret (nom distincts)"; grep -v '^---' "$wd/saves-poll.txt" | awk '{print $3}' | sort -u
        echo "--- journal apres le 1er signal"; tail -n "+$((nb + 1))" "$wd/stdout.log" | sanitize /dev/stdin
    } >> "$wd/summary.txt"
    # Reference : un seul SIGINT sur la meme grosse carte
    cp "$wd/saves/main.zip" "$WROOT/big.zip"
    local wd2; wd2=$(new_instance sigint-big); cp "$WROOT/big.zip" "$wd2/saves/main.zip"
    launch "$wd2" "$rp" --start-server "$wd2/saves/main.zip" > /dev/null
    wait_hosting "$wd2"; sleep 2
    nb=$(wc -l < "$wd2/stdout.log")
    ts=$(now); kill -INT "$SERVER_PID"; wait_exit "$SERVER_PID" 300; rc=$EXIT_RC; te=$(now)
    {
        echo; echo "=== reference : SIGINT unique sur la meme carte -> sortie en $(dt "$ts" "$te") s ; code $rc"
        saves_listing "$wd2"
        tail -n "+$((nb + 1))" "$wd2/stdout.log" | sanitize /dev/stdin
    } >> "$wd/summary.txt"
    fixture "$wd/summary.txt" sigint2.summary.txt
}

# Deux signaux differents pendant la sauvegarde de sortie (cas KillMode=control-group : SIGTERM
# de systemd + SIGINT du manager) : le second est-il traite comme un « second SIGINT » ?
sc_sigmix() {
    local rp=27112 out=$WROOT/sigmix.txt pair first second wd ts te nb
    [ -f "$WROOT/big.zip" ] || { log "sigmix : big.zip absent, lancement de sigint2 d'abord"; sc_sigint2; }
    : > "$out"
    for pair in TERM:INT INT:TERM TERM:TERM; do
        first=${pair%%:*}; second=${pair#*:}
        wd=$(new_instance "sigmix-$first-$second"); cp "$WROOT/big.zip" "$wd/saves/main.zip"
        launch "$wd" "$rp" --start-server "$wd/saves/main.zip" > /dev/null
        wait_hosting "$wd"; sleep 2
        nb=$(wc -l < "$wd/stdout.log")
        ts=$(now); kill "-$first" "$SERVER_PID"; sleep "${SPIKE_SIGMIX_GAP:-0.1}"
        alive "$SERVER_PID" && kill "-$second" "$SERVER_PID"
        wait_exit "$SERVER_PID" 120; te=$(now)
        {
            echo "=== SIG$first puis SIG$second +${SPIKE_SIGMIX_GAP:-0.1} s -> sortie en $(dt "$ts" "$te") s ; code $EXIT_RC"
            saves_listing "$wd"
            tail -n "+$((nb + 1))" "$wd/stdout.log" | grep -vE 'changing state|UDPSocket|multiplayer connection|active scenario' | sanitize /dev/stdin
        } >> "$out"
    done
    fixture "$out" sigmix.summary.txt
}

# Format de /time sur des durees longues (jeu accelere par game.speed) et echantillonnage UPS.
sc_timefmt() {
    local wd rp=27113 out=$WROOT/timefmt.txt i
    wd=$(new_instance timefmt)
    launch "$wd" "$rp" --start-server "$wd/saves/main.zip" > /dev/null
    wait_hosting "$wd"
    : > "$out"
    { echo "=== vitesse normale"; for i in 1 2 3; do printf '%s  ' "$(date +%T.%N | cut -c1-12)"; rcon "$rp" /time | tail -n1; sleep 2; done; } >> "$out"
    rcon "$rp" '/sc rcon.print(1)' > /dev/null
    rcon "$rp" '/sc game.speed = 1000' > /dev/null
    echo "=== game.speed = 1000 (UPS limite par le CPU) ; date | /time | game.tick" >> "$out"
    for i in $(seq 1 "${SPIKE_TIMEFMT_SAMPLES:-24}"); do
        printf '%s  %s | %s\n' "$(date +%T.%N | cut -c1-12)" "$(rcon "$rp" /time | tail -n1)" \
            "$(rcon "$rp" '/sc rcon.print(game.tick)' | tail -n1)" >> "$out"
        sleep 5
    done
    kill -INT "$SERVER_PID"; wait_exit "$SERVER_PID" 60
    echo "code de sortie : $EXIT_RC" >> "$out"
    fixture "$out" timefmt.summary.txt
}

# kill -9 : autosaves disponibles et emplacement ; avec la save chargee hors de write-data/saves.
sc_kill9() {
    local wd rp=27109 ext
    wd=$(new_instance kill9 '{"autosave_interval": 1}')
    ext=$wd/ailleurs; mkdir -p "$ext"; mv "$wd/saves/main.zip" "$ext/main.zip"
    launch "$wd" "$rp" --start-server "$ext/main.zip" > /dev/null
    wait_hosting "$wd"
    local t0; t0=$(now)
    wait_line "$wd/stdout.log" 'Saving finished' 150 || true
    local t1; t1=$(now)
    sleep 1
    kill -9 "$SERVER_PID"; local rc; wait_exit "$SERVER_PID" 10; rc=$EXIT_RC
    {
        echo "autosave_interval=1 : premiere sauvegarde automatique terminee $(dt "$t0" "$t1") s apres 'Hosting game'"
        echo "kill -9 -> code de sortie $rc"
        echo "--- <wd>/saves (write-data/saves)"; saves_listing "$wd"
        echo "--- <wd>/ailleurs (dossier de la save chargee)"; ls -l "$ext" | awk 'NR > 1 {print $9, $5}'
        echo "--- *.tmp.zip ou fichiers temporaires restants"; find "$wd" -name '*.tmp*' | sanitize /dev/stdin
        echo "--- journal de l'autosave"; grep -nE -i 'autosav|Saving' "$wd/stdout.log" | sanitize /dev/stdin
    } > "$wd/summary.txt"
    fixture "$wd/summary.txt" kill9.summary.txt
    fixture "$wd/stdout.log" kill9.stdout.log
}

# Charger une autosave : ou vont /server-save, l'autosave suivante et la sauvegarde de sortie ?
# --start-server-load-latest : quel fichier ?
sc_autosave() {
    local wd rp=27110 out=$WROOT/autosave.txt
    wd=$(new_instance autosave '{"autosave_interval": 1}')
    cp "$wd/saves/main.zip" "$wd/saves/_autosave1.zip"; touch -d '-1 hour' "$wd/saves/main.zip"
    launch "$wd" "$rp" --start-server "$wd/saves/_autosave1.zip" > /dev/null
    wait_hosting "$wd"
    { echo "=== --start-server saves/_autosave1.zip"; echo "--- au demarrage"; saves_listing "$wd"; } > "$out"
    sleep 2; rcon "$rp" /server-save > /dev/null; wait_line "$wd/stdout.log" 'Saving finished' 30 || true; sleep 1
    { echo "--- apres /server-save"; saves_listing "$wd"; grep -nE 'Saving' "$wd/stdout.log" | sanitize /dev/stdin; } >> "$out"
    local n; n=$(grep -c 'Saving finished' "$wd/stdout.log" || true)
    wait_line "$wd/stdout.log" "Autosaving" 150 || true; sleep 3
    { echo "--- apres la 1re autosave"; saves_listing "$wd"; grep -nE -i 'autosav|Saving' "$wd/stdout.log" | sanitize /dev/stdin; } >> "$out"
    kill -INT "$SERVER_PID"; local rc; wait_exit "$SERVER_PID" 60; rc=$EXIT_RC
    { echo "--- apres SIGINT (code $rc)"; saves_listing "$wd"; log_from "$wd/stdout.log" 'Received SIGINT|SIGINT|Quitting' | sanitize /dev/stdin; } >> "$out"
    fixture "$wd/stdout.log" autosave.stdout.log

    wd=$(new_instance load-latest)
    cp "$wd/saves/main.zip" "$wd/saves/b.zip"; cp "$wd/saves/main.zip" "$wd/saves/_autosave2.zip"
    touch -d '-2 hour' "$wd/saves/main.zip"; touch -d '-1 hour' "$wd/saves/_autosave2.zip"; touch -d '-3 hour' "$wd/saves/b.zip"
    touch -d '-30 min' "$wd/saves/c.tmp.zip"
    launch "$wd" "$rp" --start-server-load-latest > /dev/null
    local st=ok; wait_line "$wd/stdout.log" 'Hosting game at' 120 || st="echec (wait_line=$? : 1 = delai depasse, 2 = jeu termine)"
    { echo; echo "=== --start-server-load-latest ($st) ; mtimes : _autosave2 -1h, main -2h, b -3h, c.tmp.zip -30min (zip vide)";
      grep -nE -i 'load|latest' "$wd/stdout.log" | grep -v 'Loading mod' | sanitize /dev/stdin; } >> "$out"
    if alive "$SERVER_PID"; then kill -INT "$SERVER_PID"; fi
    wait_exit "$SERVER_PID" 60; echo "code de sortie : $EXIT_RC" >> "$out"
    fixture "$out" autosave.summary.txt
}

# PR_SET_PDEATHSIG=SIGINT : le jeu sauvegarde-t-il si le manager meurt (kill -9) ?
sc_pdeathsig() {
    local wd rp=27111 mpid t0 rc
    wd=$(new_instance pdeathsig)
    python3 -I "$SPIKE_DIR/fakemgr.py" --pidfile "$wd/factorio.pid" -- "$exe" --config "$wd/config/config.ini" \
        --server-settings "$wd/server-settings.json" --port "$UDP_PORT" --rcon-port "$rp" --rcon-password "$PW" \
        --start-server "$wd/saves/main.zip" > "$wd/stdout.log" 2>&1 &
    mpid=$!
    wait_line "$wd/stdout.log" 'Hosting game at' 180 "$mpid" || die "pdeathsig : pas de Hosting game"
    sleep 3
    local gpid; gpid=$(cat "$wd/factorio.pid")
    saves_listing "$wd" > "$wd/saves-before.txt"
    local nb; nb=$(wc -l < "$wd/stdout.log")
    t0=$(now); kill -9 "$mpid"; set +e; wait "$mpid" 2>/dev/null; set -e
    # Le jeu n'est pas notre enfant : on attend la disparition de /proc/<pid>.
    local end=$(( $(date +%s) + 120 ))
    while [ -d "/proc/$gpid" ] && [ "$(date +%s)" -lt "$end" ]; do sleep 0.05; done
    local gone; [ -d "/proc/$gpid" ] && gone="toujours vivant" || gone="sorti en $(dt "$t0" "$(now)") s"
    {
        echo "manager (fakemgr.py) tue par SIGKILL ; jeu (pid fils, PDEATHSIG=SIGINT) : $gone"
        echo "--- saves avant"; cat "$wd/saves-before.txt"
        echo "--- saves apres"; saves_listing "$wd"
        echo "--- journal apres la mort du manager"; tail -n "+$((nb + 1))" "$wd/stdout.log" | sanitize /dev/stdin
    } > "$wd/summary.txt"
    [ -d "/proc/$gpid" ] && kill -9 "$gpid" 2>/dev/null || true
    fixture "$wd/summary.txt" pdeathsig.summary.txt
}

# Formats des lignes JOIN/LEAVE/... (sans client reel) : chaines du binaire et locale.
sc_joinfmt() {
    local out=$WROOT/joinfmt.txt
    {
        echo "=== etiquettes de journal presentes comme chaines isolees dans l'executable ($v)"
        echo "(les lignes observees ont la forme 'AAAA-MM-JJ HH:MM:SS [TAG] texte localise')"
        tr '\0' '\n' < "$exe" | grep -xE '(JOIN|LEAVE|CHAT|KICK|BAN|UNBANNED|PROMOTE|DEMOTE|COMMAND|WHISPER|SHOUT|WARNING|GPS|SERVER)H?' | sort | uniq -c
        echo
        echo "=== cles de locale core (data/core/locale/en/core.cfg) liees aux joueurs"
        grep -hE -i '^(player-(joined|left|banned|kicked|unbanned)|.*(joined-game|left-game|was-kicked|was-banned|promoted|demoted)[a-z-]*)=' \
            "$install"/data/core/locale/en/*.cfg | sort -u
        echo
        echo "=== client headless : --mp-connect existe-t-il ?"
        "$exe" --help 2>&1 | grep -E -i 'mp-connect|connect' || echo "(aucune option --mp-connect dans --help du headless)"
    } > "$out" 2>&1
    fixture "$out" joinfmt.txt
}

# Ou vivent whitelist / bans / admins sans --server-* ? Le fichier --server-whitelist remplace-t-il
# la liste de la save ? (4 lancements successifs sur la meme save)
sc_wlsave() {
    local wd rp=27114 out=$WROOT/wlsave.txt
    wd=$(new_instance wlsave)
    : > "$out"
    stop_game() { kill -INT "$SERVER_PID"; wait_exit "$SERVER_PID" 60; echo "code de sortie : $EXIT_RC" >> "$out"; }
    list_files() { echo "--- fichiers *list* du dossier d'ecriture" >> "$out"
        (cd "$wd" && for f in $(find . -maxdepth 1 -name '*list*.json' | sort); do echo "$f : $(tr -d ' \n' < "$f")"; done) >> "$out"; }

    echo "=== A : sans option de liste ; add zed, enable, ban yan, promote xav" >> "$out"
    launch "$wd" "$rp" --start-server "$wd/saves/main.zip" > /dev/null; wait_hosting "$wd"
    rcon "$rp" '/whitelist get' '/whitelist add zed' '/whitelist enable' '/ban yan test' '/promote xav' '/whitelist get' >> "$out" 2>&1
    stop_game; list_files
    rm -f "$wd"/server-*list*.json
    echo "(fichiers server-*list*.json supprimes avant B)" >> "$out"

    echo "=== B : relance sans option de liste (liste stockee dans la save ?)" >> "$out"
    launch "$wd" "$rp" --start-server "$wd/saves/main.zip" > /dev/null; wait_hosting "$wd"
    rcon "$rp" '/whitelist get' '/bans' '/admins' >> "$out" 2>&1
    stop_game; list_files

    echo "=== C : relance avec --server-whitelist [\"alice\"] --use-server-whitelist" >> "$out"
    echo '["alice"]' > "$wd/wl-file.json"
    launch "$wd" "$rp" --start-server "$wd/saves/main.zip" --server-whitelist "$wd/wl-file.json" --use-server-whitelist > /dev/null
    wait_hosting "$wd"
    rcon "$rp" '/whitelist get' '/whitelist add bob' '/whitelist get' >> "$out" 2>&1
    stop_game
    echo "wl-file.json apres : $(tr -d ' \n' < "$wd/wl-file.json")" >> "$out"

    echo "=== D : relance sans option de liste (la save a-t-elle garde la liste du fichier ?)" >> "$out"
    launch "$wd" "$rp" --start-server "$wd/saves/main.zip" > /dev/null; wait_hosting "$wd"
    rcon "$rp" '/whitelist get' >> "$out" 2>&1
    stop_game
    grep -hE '\[(BAN|PROMOTE|WHITELIST)\]' "$wd/console.log" | sed 's/^/console.log : /' >> "$out" || true
    fixture "$out" wlsave.summary.txt
}

# auto_pause=true (defaut) et 0 joueur : /time avance-t-il ? Format de /time a l'age 0.
sc_autopause() {
    local wd rp=27115 out=$WROOT/autopause.txt i
    wd=$(new_instance autopause '{"auto_pause": true}')
    launch "$wd" "$rp" --start-server "$wd/saves/main.zip" > /dev/null; wait_hosting "$wd"
    {
        echo "=== auto_pause=true, 0 joueur ; date | /time (corps entre crochets)"
        for i in 1 2 3; do printf '%s  [%s]\n' "$(date +%T.%N | cut -c1-12)" "$(rcon "$rp" /time | tail -n +2 | tr -d '\n')"; sleep 3; done
    } > "$out"
    kill -INT "$SERVER_PID"; wait_exit "$SERVER_PID" 60
    grep -nE 'Saving map|updateTick\([0-9]+\) changing state from\(InGame\)' "$wd/stdout.log" | sanitize /dev/stdin >> "$out" || true
    echo "code de sortie : $EXIT_RC" >> "$out"
    wd=$(new_instance autopause-off)
    launch "$wd" "$rp" --start-server "$wd/saves/main.zip" > /dev/null
    wait_line "$wd/stdout.log" 'Starting RCON interface' 180 || true
    {
        echo "=== auto_pause=false : /time des que RCON repond (corps entre crochets)"
        for i in 1 2 3 4; do printf '%s  [%s]\n' "$(date +%T.%N | cut -c1-12)" "$(rcon "$rp" /time | tail -n +2 | tr -d '\n')"; sleep 0.4; done
    } >> "$out"
    kill -INT "$SERVER_PID"; wait_exit "$SERVER_PID" 60
    fixture "$out" autopause.summary.txt
}

# RCON : paquets d'authentification reussie, deux connexions simultanees, UTF-8, commande vide,
# commande avant authentification.
sc_auth() {
    local wd rp=27116 out=$WROOT/rcon-auth.txt
    wd=$(new_instance auth '{"description": "accentué ✓ ünï"}')
    launch "$wd" "$rp" --start-server "$wd/saves/main.zip" > /dev/null; wait_hosting "$wd"
    {
        echo "=== authentification reussie (--json) puis /version"
        rcon "$rp" --json /version | python3 -I -c 'import json,sys
for l in sys.stdin:
    d = json.loads(l)
    if "auth_ok" in d: print("auth:", json.dumps(d))
    else: print("cmd:", d["cmd"], "paquets:", [(p["id"], p["type"], p["size"], p["trailer_ok"]) for p in d["packets"]], "corps:", repr(d["body"]))'
        echo "=== UTF-8 : /config get description (server-settings : accentué ✓ ünï)"
        rcon "$rp" '/config get description' '' '   ' 'chat accentué é' 2>&1
        echo "=== deux connexions simultanees, commande avant auth"
        python3 -I - "$RCON_PY" "$rp" "$PW" <<'PY' 2>&1
import importlib.util, socket, sys; sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("rcon", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
port, pw = int(sys.argv[2]), sys.argv[3]
a = m.Rcon("127.0.0.1", port); b = m.Rcon("127.0.0.1", port)
print("auth a:", a.auth(pw)[0], " auth b:", b.auth(pw)[0])
print("a /version ->", repr(a.execute("/version", idle_ms=200)["body"]))
print("b /time    ->", repr(b.execute("/time", idle_ms=200)["body"]))
print("a /time    ->", repr(a.execute("/time", idle_ms=200)["body"]))
a.close(); b.close()
c = m.Rcon("127.0.0.1", port, timeout=3)
c.send_packet(7, m.EXEC, "/version")
try:
    p = c.read_packet(3)
    print("commande avant auth -> paquet", (p["id"], p["type"], p["body"][:60]))
except socket.timeout:
    print("commande avant auth -> aucune reponse en 3 s")
except m.RconError as e:
    print("commande avant auth ->", e)
c.close()
PY
    } > "$out" 2>&1
    kill -INT "$SERVER_PID"; wait_exit "$SERVER_PID" 60
    { echo "--- lignes RCON du journal"; grep -nE 'RCON|RemoteCommand' "$wd/stdout.log" | sanitize /dev/stdin; echo "code de sortie : $EXIT_RC"; } >> "$out"
    fixture "$out" rcon-auth.txt
}

make_base_save
FAILED=""
for s in $SCENARIOS; do
    log "=== scenario $s ($v)"
    "sc_$s" || { log "scenario $s : echec (rc=$?)"; FAILED="$FAILED $s"; }
    if [ -n "$SERVER_PID" ] && alive "$SERVER_PID"; then kill -9 "$SERVER_PID" 2>/dev/null || true; fi
done

# Copie des dossiers de travail (sans les zips) pour inspection depuis l'hote.
if [ "$WROOT" != "$SPIKE_WORK/process-$v" ]; then
    dst=$SPIKE_WORK/process-$v; rm -rf "$dst"; mkdir -p "$dst"
    (cd "$WROOT" && find . -type f ! -name '*.zip' ! -path '*/temp/*' -size -2M -print0 | xargs -0 -r cp --parents -t "$dst")
fi
log "fixtures : $FIX"
# Un scenario en echec ne doit pas passer pour un succes (code de sortie du script).
[ -z "$FAILED" ] || die "scenarios en echec :$FAILED"
