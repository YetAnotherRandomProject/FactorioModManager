#!/usr/bin/env python3
"""Outils du spike « saves, CRC, réglages » (python3 -I, bibliothèque standard seulement).

Sous-commandes :
  modzip <src_dir> <out_dir> [--version V] [--factorio-version X.Y] [--append FICHIER TEXTE]...
        zip de mod <nom>_<V>.zip (racine <nom>_<V>/), horodatage fixe -> octets reproductibles.
  modlist <out.json> <nom>=<true|false>...
        écrit un mod-list.json.
  ptree-read <mod-settings.dat>
        mod-settings.dat -> JSON {"version", "flag", "tree"} ; les nombres sont typés
        ({"int": n}, {"uint": n}, {"double": x}) pour ne rien perdre.
  ptree-set <in.dat> <out.dat> <section>.<réglage>=<valeur>...
        copie mod-settings.dat en changeant des valeurs (le type d'origine est conservé ;
        un réglage absent est ajouté : bool si true/false, int si entier, sinon string).
  save-info <save.zip> [--dump-prefix P] [--head-bytes N] [--search MOT]...
        analyse level.dat0 / level-init.dat : compression dans le zip, flux zlib, en-tête,
        liste des mods (nom, version, CRC) selon l'algorithme de crates/fmm-desktop/src/savefile.rs,
        recherche de chaînes ; --dump-prefix écrit les N premiers octets décompressés.
  checksums <log>
        lignes « Checksum of <mod>: <n> » -> JSON {mod: n}.
  brief <save.zip>
        une ligne par entree (level.dat0, level-init.dat) : version, flux zlib, mods, reglages startup.
  settings <mod-settings.dat>
        une ligne JSON {section.reglage: valeur}.
"""
import argparse
import io
import json
import re
import struct
import sys
import zipfile
import zlib

FIXED_DATE = (2026, 1, 1, 0, 0, 0)


# --------------------------------------------------------------------------- mods

def cmd_modzip(a):
    import os
    info_path = os.path.join(a.src, "info.json")
    with open(info_path, encoding="utf-8") as f:
        info = json.load(f)
    if a.version:
        info["version"] = a.version
    if a.factorio_version:
        info["factorio_version"] = a.factorio_version
    for kv in a.info or []:
        k, _, v = kv.partition("=")
        info[k] = v
    name, version = info["name"], info["version"]
    root = f"{name}_{version}"
    appends = {}
    for rel, text in a.append or []:
        appends.setdefault(rel.replace("\\", "/"), []).append(text)
    files = {}
    for d, _, names in os.walk(a.src):
        for n in names:
            p = os.path.join(d, n)
            rel = os.path.relpath(p, a.src).replace(os.sep, "/")
            with open(p, "rb") as f:
                files[rel] = f.read()
    files["info.json"] = (json.dumps(info, indent=2) + "\n").encode()
    for rel, texts in appends.items():
        files[rel] = files.get(rel, b"") + "".join(t + "\n" for t in texts).encode()
    os.makedirs(a.out_dir, exist_ok=True)
    out = os.path.join(a.out_dir, root + ".zip")
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for rel in sorted(files):
            zi = zipfile.ZipInfo(f"{root}/{rel}", FIXED_DATE)
            zi.compress_type = zipfile.ZIP_DEFLATED
            zi.external_attr = 0o644 << 16
            z.writestr(zi, files[rel])
    print(out)


def cmd_modlist(a):
    mods = []
    for spec in a.mods:
        n, _, v = spec.partition("=")
        mods.append({"name": n, "enabled": v.lower() == "true"})
    with open(a.out, "w", encoding="utf-8") as f:
        json.dump({"mods": mods}, f, indent=2)
        f.write("\n")


# --------------------------------------------------------------------------- property tree

class R:
    def __init__(self, data, pos=0):
        self.d, self.p = data, pos

    def take(self, n):
        if self.p + n > len(self.d):
            raise EOFError(f"fin de donnees a {self.p} (+{n})")
        s = self.d[self.p:self.p + n]
        self.p += n
        return s

    def u8(self):
        return self.take(1)[0]

    def u16(self):
        return struct.unpack("<H", self.take(2))[0]

    def u32(self):
        return struct.unpack("<I", self.take(4))[0]

    def opt_u16(self):
        b = self.u8()
        return self.u16() if b == 0xFF else b

    def opt_u32(self):
        b = self.u8()
        return self.u32() if b == 0xFF else b

    def pt_string(self):
        empty = self.u8()
        if empty:
            return ""
        n = self.opt_u32()
        return self.take(n).decode("utf-8")

    def tree(self):
        t = self.u8()
        self.u8()  # any-type
        if t == 0:
            return None
        if t == 1:
            return bool(self.u8())
        if t == 2:
            return {"double": struct.unpack("<d", self.take(8))[0]}
        if t == 3:
            return self.pt_string()
        if t == 4:
            n = self.u32()
            out = []
            for _ in range(n):
                self.pt_string()
                out.append(self.tree())
            return out
        if t == 5:
            n = self.u32()
            out = {}
            for _ in range(n):
                k = self.pt_string()
                out[k] = self.tree()
            return out
        if t == 6:
            return {"int": struct.unpack("<q", self.take(8))[0]}
        if t == 7:
            return {"uint": struct.unpack("<Q", self.take(8))[0]}
        raise ValueError(f"type de property tree inconnu {t} a {self.p - 2}")


def w_string(s):
    if s == "":
        return b"\x01"
    b = s.encode("utf-8")
    n = len(b)
    ln = bytes([n]) if n < 0xFF else b"\xff" + struct.pack("<I", n)
    return b"\x00" + ln + b


def w_tree(v):
    if v is None:
        return b"\x00\x00"
    if isinstance(v, bool):
        return b"\x01\x00" + bytes([int(v)])
    if isinstance(v, str):
        return b"\x03\x00" + w_string(v)
    if isinstance(v, list):
        return b"\x04\x00" + struct.pack("<I", len(v)) + b"".join(w_string("") + w_tree(x) for x in v)
    if isinstance(v, dict):
        if set(v) == {"double"}:
            return b"\x02\x00" + struct.pack("<d", v["double"])
        if set(v) == {"int"}:
            return b"\x06\x00" + struct.pack("<q", v["int"])
        if set(v) == {"uint"}:
            return b"\x07\x00" + struct.pack("<Q", v["uint"])
        return b"\x05\x00" + struct.pack("<I", len(v)) + b"".join(w_string(k) + w_tree(x) for k, x in v.items())
    raise TypeError(v)


def read_mod_settings(path):
    with open(path, "rb") as f:
        data = f.read()
    r = R(data)
    version = [r.u16() for _ in range(4)]
    flag = r.u8()
    tree = r.tree()
    if r.p != len(data):
        raise ValueError(f"{len(data) - r.p} octets en trop apres le property tree")
    return {"version": ".".join(map(str, version)), "flag": flag, "tree": tree}


def cmd_ptree_read(a):
    print(json.dumps(read_mod_settings(a.path), indent=2, sort_keys=True))


def parse_value(old, s):
    if isinstance(old, bool) or (old is None and s in ("true", "false")):
        return s == "true"
    if isinstance(old, dict) and len(old) == 1:
        k = next(iter(old))
        return {k: float(s) if k == "double" else int(s)}
    if old is None and re.fullmatch(r"-?\d+", s):
        return {"int": int(s)}
    return s


def cmd_ptree_set(a):
    ms = read_mod_settings(a.src)
    for spec in a.sets:
        key, _, val = spec.partition("=")
        section, _, name = key.partition(".")
        sec = ms["tree"].setdefault(section, {})
        cur = sec.get(name, {}).get("value") if isinstance(sec.get(name), dict) else None
        sec[name] = {"value": parse_value(cur, val)}
    major, minor, patch, dev = (int(x) for x in ms["version"].split("."))
    out = struct.pack("<4H", major, minor, patch, dev) + bytes([ms["flag"]]) + w_tree(ms["tree"])
    with open(a.dst, "wb") as f:
        f.write(out)
    # Relecture de controle.
    read_mod_settings(a.dst)


# --------------------------------------------------------------------------- save header

def zlib_streams(raw):
    """Decoupe raw en flux zlib consecutifs -> (liste de (taille compressee, taille decompressee), donnees, reste)."""
    streams, out, pos = [], [], 0
    while pos < len(raw):
        if raw[pos] != 0x78:
            break
        d = zlib.decompressobj()
        try:
            chunk = d.decompress(raw[pos:])
        except zlib.error:
            break
        if not d.eof:
            break
        used = len(raw) - pos - len(d.unused_data)
        streams.append((used, len(chunk)))
        out.append(chunk)
        pos += used
    return streams, b"".join(out), len(raw) - pos


HEADER_MAX = 1 << 20


def savefile_rs_inflate(raw):
    """Reproduit inflate() de savefile.rs : un seul ZlibDecoder (premier flux), plafonne a 1 Mio."""
    if raw[:1] == b"\x78":
        d = zlib.decompressobj()
        try:
            out = d.decompress(raw, HEADER_MAX)
            if out:
                return out
        except zlib.error:
            pass
    return raw[:HEADER_MAX]


NAME_RE = re.compile(r"^[A-Za-z0-9_\-. ]+$")


def read_mod_list(data, at):
    """Port de read_mod_list() de savefile.rs, avec le CRC et les positions en plus."""
    r = R(data, at)
    try:
        count = r.opt_u32()
        if count == 0 or count > 10000:
            return None
        mods = []
        for _ in range(count):
            start = r.p
            n = r.opt_u32()
            name = r.take(n).decode("utf-8")
            if not name or len(name) > 100 or not NAME_RE.match(name):
                return None
            v = (r.opt_u16(), r.opt_u16(), r.opt_u16())
            crc_at = r.p
            crc = r.u32()
            mods.append({"name": name, "version": "%d.%d.%d" % v, "crc": crc,
                         "entry_offset": start, "crc_offset": crc_at})
    except (EOFError, UnicodeDecodeError):
        return None
    if not any(m["name"] == "base" for m in mods):
        return None
    return {"offset": at, "end": r.p, "mods": mods}


def parse_header(data):
    if len(data) < 8:
        return {"error": "en-tete trop court"}
    ver = struct.unpack_from("<4H", data, 0)
    base = {"game_version": "%d.%d.%d" % ver[:3], "version_u16x4": list(ver)}
    for at in range(8, min(len(data), 64 * 1024)):
        ml = read_mod_list(data, at)
        if ml:
            out = {**base, **ml}
            # Observe en 2.0 et 2.1 : juste apres la liste des mods, un u32, puis le property tree
            # des reglages startup ({nom: {"value": v}}).
            r = R(data, ml["end"])
            try:
                out["after_mods_u32"] = r.u32()
                out["startup_settings_offset"] = r.p
                out["startup_settings"] = r.tree()
                out["startup_settings_end"] = r.p
            except (EOFError, ValueError, UnicodeDecodeError) as e:
                out["startup_settings_error"] = str(e)
            return out
    return {**base, "error": "liste des mods introuvable"}


def find_all(data, needle):
    out, i = [], data.find(needle)
    while i >= 0 and len(out) < 20:
        out.append(i)
        i = data.find(needle, i + 1)
    return out


def cmd_save_info(a):
    z = zipfile.ZipFile(a.save)
    names = z.namelist()
    report = {"save": a.save.rsplit("/", 1)[-1], "entries": [], "level": {}}
    for zi in z.infolist():
        base = zi.filename.rsplit("/", 1)[-1]
        if base.startswith("level"):
            e = {"name": zi.filename, "zip_method": {0: "stored", 8: "deflated"}.get(zi.compress_type, zi.compress_type),
                 "size": zi.file_size, "zip_size": zi.compress_size}
            if re.fullmatch(r"level\.dat\d+", base):
                streams, _, rest = zlib_streams(z.read(zi))
                e["zlib_streams"] = len(streams)
                e["inflated"] = sum(u for _, u in streams)
                e["trailing_bytes_not_zlib"] = rest
            report["entries"].append(e)
    # Choix de savefile.rs : level-init.dat d'abord, puis level.dat0, puis level.dat (nom le plus court,
    # au plus un '/').
    def pick(suffix):
        c = [n for n in names if n.endswith(suffix) and n.count("/") <= 1]
        return min(c, key=len) if c else None
    report["savefile_rs_picks"] = pick("/level-init.dat") or pick("/level.dat0") or pick("/level.dat")
    for suffix in ("/level.dat0", "/level-init.dat"):
        entry = pick(suffix)
        if not entry:
            continue
        raw = z.read(entry)
        streams, full, rest = zlib_streams(raw)
        info = {
            "entry": entry,
            "raw_size": len(raw),
            "raw_first_bytes": raw[:16].hex(" "),
            "zlib": bool(streams),
            "zlib_streams": len(streams),
            "zlib_stream_sizes": [{"compressed": c, "inflated": u} for c, u in streams[:8]],
            "trailing_bytes_not_zlib": rest if streams else None,
        }
        data = full if streams else raw
        info["inflated_size"] = len(data)
        info["inflated_first_bytes"] = data[:24].hex(" ")
        hdr = parse_header(data)
        info["header"] = hdr
        rs = parse_header(savefile_rs_inflate(raw))
        info["savefile_rs_result"] = {
            "game_version": rs.get("game_version"),
            "mods": [(m["name"], m["version"]) for m in rs.get("mods", [])],
            "error": rs.get("error"),
        }
        info["search"] = {s: find_all(data, s.encode()) for s in a.search or []}
        report["level"][suffix.lstrip("/")] = info
        if a.dump_prefix:
            n = a.head_bytes
            if n <= 0:
                # Jusqu'a la fin de la liste des mods et des reglages startup, + 1 Kio, arrondi au Kio.
                ends = [hdr.get("end", 0), hdr.get("startup_settings_end", 0)]
                n = min(len(data), ((max(ends) + 1024 + 1023) // 1024) * 1024)
            with open(f"{a.dump_prefix}.{suffix.lstrip('/')}.head.bin", "wb") as f:
                f.write(data[:n])
            info["dumped_head_bytes"] = n
    print(json.dumps(report, indent=2))


def plain(v):
    """Valeur de property tree sans l'etiquette de type numerique."""
    if isinstance(v, dict) and len(v) == 1 and next(iter(v)) in ("int", "uint", "double"):
        return next(iter(v.values()))
    if isinstance(v, dict):
        return {k: plain(x) for k, x in v.items()}
    return v


def cmd_brief(a):
    """Resume texte d'une save : par entree, flux zlib, mods (nom version crc), reglages startup."""
    z = zipfile.ZipFile(a.save)
    names = z.namelist()
    for suffix in ("/level.dat0", "/level-init.dat"):
        c = [n for n in names if n.endswith(suffix) and n.count("/") <= 1]
        if not c:
            print(f"{suffix.lstrip('/')}: absent")
            continue
        raw = z.read(min(c, key=len))
        streams, full, _ = zlib_streams(raw)
        h = parse_header(full if streams else raw)
        mods = " ".join(f"{m['name']}@{m['version']}#{m['crc']}" for m in h.get("mods", []))
        st = {k: plain(v).get("value") for k, v in (h.get("startup_settings") or {}).items()}
        print(f"{suffix.lstrip('/')}: version={h['game_version']} zlib_streams={len(streams)} mods=[{mods}] "
              f"u32={h.get('after_mods_u32')} startup={json.dumps(st, sort_keys=True)}")


def cmd_settings(a):
    """mod-settings.dat -> une ligne {section.nom: valeur}."""
    ms = read_mod_settings(a.path)
    flat = {f"{s}.{k}": plain(v).get("value") for s, d in ms["tree"].items() for k, v in d.items()}
    print(json.dumps(flat, sort_keys=True))


def cmd_checksums(a):
    out = {}
    with open(a.log, encoding="utf-8", errors="replace") as f:
        for line in f:
            m = re.search(r"Checksum of (\S+): (\d+)", line)
            if m:
                out[m.group(1)] = int(m.group(2))
    print(json.dumps(out, indent=2))


def main():
    p = argparse.ArgumentParser()
    sp = p.add_subparsers(dest="cmd", required=True)
    s = sp.add_parser("modzip"); s.add_argument("src"); s.add_argument("out_dir"); s.add_argument("--version")
    s.add_argument("--factorio-version")
    s.add_argument("--info", action="append", metavar="CLE=VALEUR", help="champ texte de info.json")
    s.add_argument("--append", nargs=2, action="append", metavar=("FICHIER", "TEXTE")); s.set_defaults(f=cmd_modzip)
    s = sp.add_parser("modlist"); s.add_argument("out"); s.add_argument("mods", nargs="*"); s.set_defaults(f=cmd_modlist)
    s = sp.add_parser("ptree-read"); s.add_argument("path"); s.set_defaults(f=cmd_ptree_read)
    s = sp.add_parser("ptree-set"); s.add_argument("src"); s.add_argument("dst"); s.add_argument("sets", nargs="+")
    s.set_defaults(f=cmd_ptree_set)
    s = sp.add_parser("save-info"); s.add_argument("save"); s.add_argument("--dump-prefix")
    s.add_argument("--head-bytes", type=int, default=0); s.add_argument("--search", action="append")
    s.set_defaults(f=cmd_save_info)
    s = sp.add_parser("checksums"); s.add_argument("log"); s.set_defaults(f=cmd_checksums)
    s = sp.add_parser("brief"); s.add_argument("save"); s.set_defaults(f=cmd_brief)
    s = sp.add_parser("settings"); s.add_argument("path"); s.set_defaults(f=cmd_settings)
    a = p.parse_args()
    a.f(a)


if __name__ == "__main__":
    main()
