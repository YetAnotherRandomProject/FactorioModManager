#!/usr/bin/env python3
"""Faux manager pour le spike : reproduit le lancement prevu au plan (§5.1, §5.3).

    fakemgr.py [--pidfile F] [--log F] [--budget S] -- <factorio> <args...>

- lance le jeu sans shell, avec un nouveau groupe de processus (process_group(0)), stdin en pipe
  garde ouvert, et dans le fils (preexec) : prctl(PR_SET_PDEATHSIG, SIGINT) puis verification de
  getppid() ;
- ecrit le pid du jeu dans --pidfile ;
- SIGTERM ou SIGINT recu par le manager : SIGINT unique au jeu, attente au plus --budget s
  (defaut 120), puis SIGKILL ; sortie avec le code du jeu ;
- journal de ses propres actions dans --log (horodatage monotone).
"""
import argparse
import ctypes
import os
import signal
import subprocess
import sys
import time

PR_SET_PDEATHSIG = 1


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--pidfile")
    ap.add_argument("--log")
    ap.add_argument("--budget", type=float, default=120)
    ap.add_argument("cmd", nargs=argparse.REMAINDER)
    a = ap.parse_args()
    cmd = a.cmd[1:] if a.cmd and a.cmd[0] == "--" else a.cmd
    if not cmd:
        ap.error("commande manquante")

    def mlog(msg):
        line = "[fakemgr %.3f pid=%d] %s\n" % (time.time(), os.getpid(), msg)
        if a.log:
            with open(a.log, "a") as f:
                f.write(line)
        sys.stderr.write(line)
        sys.stderr.flush()

    libc = ctypes.CDLL(None, use_errno=True)
    parent = os.getpid()

    def preexec():
        if libc.prctl(PR_SET_PDEATHSIG, signal.SIGINT, 0, 0, 0) != 0:
            os._exit(121)
        if os.getppid() != parent:  # parent deja mort entre fork et prctl
            os._exit(122)

    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, preexec_fn=preexec, process_group=0)
    mlog("jeu lance pid=%d" % proc.pid)
    if a.pidfile:
        with open(a.pidfile, "w") as f:
            f.write(str(proc.pid))

    stopping = {"t": None}

    def on_signal(signum, _frame):
        if stopping["t"] is not None:
            mlog("signal %d ignore (arret deja en cours)" % signum)
            return
        stopping["t"] = time.monotonic()
        mlog("signal %d recu : SIGINT au jeu, budget %.0f s" % (signum, a.budget))
        try:
            proc.send_signal(signal.SIGINT)
        except ProcessLookupError:
            pass

    signal.signal(signal.SIGTERM, on_signal)
    signal.signal(signal.SIGINT, on_signal)

    while True:
        try:
            rc = proc.wait(timeout=0.2)
            break
        except subprocess.TimeoutExpired:
            if stopping["t"] is not None and time.monotonic() - stopping["t"] > a.budget:
                mlog("budget depasse : SIGKILL")
                proc.kill()
    mlog("jeu sorti, code %d%s" % (rc, "" if stopping["t"] is None else
                                   " (%.2f s apres le signal)" % (time.monotonic() - stopping["t"])))
    return rc if rc >= 0 else 128 - rc


if __name__ == "__main__":
    sys.exit(main())
