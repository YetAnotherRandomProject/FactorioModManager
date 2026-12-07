#!/usr/bin/env python3
"""Petit client Source RCON pour le spike (etape 0 du plan serveur manager).

Protocole (https://developer.valvesoftware.com/wiki/Source_RCON_Protocol) :
    paquet = i32 size | i32 id | i32 type | body | \\0 | \\0      (little-endian, size = 4+4+len(body)+2)
    types : 3 = SERVERDATA_AUTH, 2 = SERVERDATA_AUTH_RESPONSE / SERVERDATA_EXECCOMMAND,
            0 = SERVERDATA_RESPONSE_VALUE
    Authentification rejetee : reponse d'auth avec id = -1.

Utilisation :
    rcon.py [-H 127.0.0.1] -p PORT [-P MOT_DE_PASSE | env RCON_PASSWORD] [options] CMD [CMD ...]

    --wait S        reessaie la connexion pendant S secondes (serveur en demarrage)
    --idle-ms N     fin d'une reponse = N ms sans nouveau paquet (defaut 300)
    --sentinel      apres chaque commande, envoie aussi un paquet vide de type 0 (astuce
                    classique pour detecter la fin d'une reponse fragmentee) et note la reponse
    --json          sortie JSON detaillee (paquets, tailles, instants d'arrivee, segments TCP)
    --raw-out F     ajoute la sortie JSON dans le fichier F (une ligne par commande, corps tronque)
    --max-print N   tronque l'affichage de chaque reponse a N caracteres
    env RCON_MAX_PACKET : taille maximale acceptee d'un paquet (defaut 64 Mio)

Sortie par defaut : le corps de chaque reponse (paquets concatenes), precede de '>>> CMD'.
Code de retour : 0 si tout va bien, 3 si l'authentification echoue, 4 si connexion impossible.

Bibliotheque :  from rcon import Rcon ; r = Rcon(host, port) ; r.auth(pw) ; r.execute('/time')
"""
import argparse
import json
import os
import socket
import struct
import sys
import time

AUTH = 3
EXEC = 2
AUTH_RESPONSE = 2
RESPONSE_VALUE = 0
MAX_PACKET = int(os.environ.get("RCON_MAX_PACKET", 64 * 1024 * 1024))  # borne de securite (plan : 4 Mio)


class RconError(Exception):
    pass


class Rcon:
    def __init__(self, host, port, timeout=10.0):
        self.sock = socket.create_connection((host, port), timeout=timeout)
        self.sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        self.timeout = timeout
        self.next_id = 1
        self.buf = b""
        self.recv_log = []  # (t, nb d'octets) par recv() : segmentation TCP observee

    def close(self):
        try:
            self.sock.close()
        except OSError:
            pass

    # --- codec -------------------------------------------------------------------------
    def send_packet(self, pid, ptype, body):
        data = body.encode("utf-8") + b"\x00\x00"
        self.sock.sendall(struct.pack("<iii", 4 + 4 + len(data), pid, ptype) + data)

    def _fill(self, n, deadline):
        while len(self.buf) < n:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise socket.timeout()
            self.sock.settimeout(remaining)
            chunk = self.sock.recv(65536)
            if not chunk:
                raise RconError("connexion fermee par le serveur")
            self.recv_log.append((time.monotonic(), len(chunk)))
            self.buf += chunk

    def read_packet(self, timeout):
        """Renvoie (id, type, body_bytes, size, t_arrivee) ou leve socket.timeout."""
        deadline = time.monotonic() + timeout
        self._fill(4, deadline)
        (size,) = struct.unpack("<i", self.buf[:4])
        if size < 10 or size > MAX_PACKET:
            raise RconError("taille de paquet invalide : %d" % size)
        self._fill(4 + size, deadline)
        pkt, self.buf = self.buf[4:4 + size], self.buf[4 + size:]
        pid, ptype = struct.unpack("<ii", pkt[:8])
        body = pkt[8:]
        trailer_ok = body.endswith(b"\x00\x00")
        if trailer_ok:
            body = body[:-2]
        elif body.endswith(b"\x00"):
            body = body[:-1]
        return {"id": pid, "type": ptype, "size": size, "body": body, "trailer_ok": trailer_ok,
                "t": time.monotonic()}

    # --- protocole ---------------------------------------------------------------------
    def auth(self, password):
        pid = self.next_id
        self.next_id += 1
        self.send_packet(pid, AUTH, password)
        packets = []
        deadline = time.monotonic() + self.timeout
        while True:
            p = self.read_packet(max(0.01, deadline - time.monotonic()))
            packets.append(p)
            if p["type"] == AUTH_RESPONSE:
                return p["id"] == pid, packets

    def execute(self, cmd, idle_ms=300, sentinel=False, timeout=None):
        timeout = self.timeout if timeout is None else timeout
        pid = self.next_id
        self.next_id += 1
        sid = None
        self.recv_log = []
        t0 = time.monotonic()
        self.send_packet(pid, EXEC, cmd)
        if sentinel:
            sid = self.next_id
            self.next_id += 1
            self.send_packet(sid, RESPONSE_VALUE, "")
        packets = []
        deadline = t0 + timeout
        sentinel_seen = False
        # Attend le premier paquet (jusqu'au timeout), puis lit jusqu'a idle_ms de silence.
        while True:
            now = time.monotonic()
            if now >= deadline:
                break
            wait = (deadline - now) if not packets else min(idle_ms / 1000.0, deadline - now)
            try:
                p = self.read_packet(wait)
            except socket.timeout:
                break
            packets.append(p)
            if sid is not None and p["id"] == sid:
                sentinel_seen = True
        body = b"".join(p["body"] for p in packets if p["id"] == pid)
        return {
            "cmd": cmd,
            "id": pid,
            "sentinel_id": sid,
            "sentinel_answered": sentinel_seen if sentinel else None,
            "elapsed_ms_first": round((packets[0]["t"] - t0) * 1000, 1) if packets else None,
            "elapsed_ms_last": round((packets[-1]["t"] - t0) * 1000, 1) if packets else None,
            "packets": [
                {"id": p["id"], "type": p["type"], "size": p["size"], "body_len": len(p["body"]),
                 "trailer_ok": p["trailer_ok"], "t_ms": round((p["t"] - t0) * 1000, 1),
                 "body_head": p["body"][:80].decode("utf-8", "replace")}
                for p in packets
            ],
            "tcp_recv_sizes": [n for _, n in self.recv_log],
            "body": body.decode("utf-8", "replace"),
        }


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("-H", "--host", default="127.0.0.1")
    ap.add_argument("-p", "--port", type=int, required=True)
    ap.add_argument("-P", "--password", default=os.environ.get("RCON_PASSWORD"))
    ap.add_argument("--wait", type=float, default=0)
    ap.add_argument("--idle-ms", type=int, default=300)
    ap.add_argument("--timeout", type=float, default=10)
    ap.add_argument("--sentinel", action="store_true")
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--raw-out")
    ap.add_argument("--max-print", type=int, default=0, help="tronque l'affichage d'une reponse a N caracteres")
    ap.add_argument("commands", nargs="*")
    a = ap.parse_args()
    if a.password is None:
        ap.error("mot de passe requis (-P ou RCON_PASSWORD)")

    deadline = time.monotonic() + a.wait
    while True:
        try:
            r = Rcon(a.host, a.port, timeout=a.timeout)
            break
        except OSError as e:
            if time.monotonic() >= deadline:
                print("rcon: connexion impossible a %s:%d : %s" % (a.host, a.port, e), file=sys.stderr)
                return 4
            time.sleep(0.25)
    try:
        ok, auth_packets = r.auth(a.password)
        if a.json:
            print(json.dumps({"auth_ok": ok, "auth_packets": [
                {"id": p["id"], "type": p["type"], "size": p["size"],
                 "body": p["body"].decode("utf-8", "replace")} for p in auth_packets]}))
        if not ok:
            print("rcon: authentification refusee", file=sys.stderr)
            return 3
        for cmd in a.commands:
            res = r.execute(cmd, idle_ms=a.idle_ms, sentinel=a.sentinel, timeout=a.timeout)
            if a.raw_out:
                out = dict(res)
                out["body_len"] = len(res["body"])
                if len(out["body"]) > 2000:  # fixtures compactes
                    out["body"] = out["body"][:2000] + "...<tronque>"
                with open(a.raw_out, "a", encoding="utf-8") as f:
                    f.write(json.dumps(out, ensure_ascii=False) + "\n")
            if a.json:
                print(json.dumps(res, ensure_ascii=False))
            else:
                print(">>> " + cmd)
                body = res["body"]
                if a.max_print and len(body) > a.max_print:
                    body = body[:a.max_print] + "...<tronque, %d caracteres au total>\n" % len(res["body"])
                sys.stdout.write(body)
                if body and not body.endswith("\n"):
                    sys.stdout.write("\n")
        return 0
    finally:
        r.close()


if __name__ == "__main__":
    sys.exit(main())
