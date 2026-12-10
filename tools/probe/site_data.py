#!/usr/bin/env python3
"""Génère crates/fmm-probe/src/sites/data.rs : les champs de chaque point d'émission.

Usage : python3 tools/probe/site_data.py <binaire factorio> crates/fmm-probe/src/sites/data.rs

Prérequis : python3 avec capstone et pyelftools (Debian : `apt install python3-capstone
python3-pyelftools`), `c++filt` (binutils). Le binaire est le
headless Linux x86_64 (bin/x64/factorio), non strippé. `EVENT_NAMES` (sites/mod.rs) doit déjà
correspondre à la version analysée.

Méthode : on retrouve les points d'émission comme la sonde (`mov dword [rbp-d], ID` suivi de la
lecture de `+0x490`), puis on exécute symboliquement le code qui suit sur le chemin « un script
est abonné » : branches essayées toutes les deux, jusqu'à `LuaGameScript::runEventHandler`. À
chaque `lua_setlfield(L, -2, clé)`, la valeur poussée juste avant (écriture d'une TValue, ou appel
`lua_pushinteger`, `LuaEntity::LuaEntity`, `LuaForce::LuaForce`, `LuaHelper::pushLuaObject<…>`…)
est exprimée en fonction de l'état au point d'émission : registres, cases de la pile `[rbp±d]`,
lectures mémoire et additions. Les valeurs qu'on ne sait pas exprimer ainsi sont ignorées.
"""
import sys, re, struct, bisect, subprocess, collections
from pathlib import Path
from elftools.elf.elffile import ELFFile
import capstone
from capstone import x86 as X

EXE, OUT = sys.argv[1], sys.argv[2]
SCRIPT_FIELD = 0x490
e = ELFFile(open(EXE, 'rb'))
t = e.get_section_by_name('.text'); base = t['sh_addr']; d = t.data()
ro = [(s['sh_addr'], s.data()) for s in e.iter_sections()
      if s['sh_flags'] & 2 and s['sh_type'] == 'SHT_PROGBITS' and not s['sh_flags'] & 4]

# Fonctions (adresse, taille, nom) et noms démanglés.
funcs = {}
for sym in e.get_section_by_name('.symtab').iter_symbols():
    if sym['st_info']['type'] == 'STT_FUNC' and sym['st_value'] and sym['st_size']:
        funcs.setdefault(sym['st_value'], (sym['st_size'], sym.name))
mangled = [n for _, n in funcs.values()]
out = subprocess.run(['c++filt'], input='\n'.join(mangled), capture_output=True, text=True, check=True).stdout.split('\n')
dem = {a: out[i] for i, a in enumerate(funcs)}
starts = sorted(funcs)

src = (Path(__file__).resolve().parents[2] / 'crates/fmm-probe/src/sites/mod.rs').read_text(encoding='utf-8')
EVENT_NAMES = re.findall(r'"([a-z_]+)"', src[src.index('pub const EVENT_NAMES'):src.index('];', src.index('pub const EVENT_NAMES'))])

def cstr(a):
    for sa, sd in ro:
        if sa <= a < sa + len(sd):
            j = sd.find(b'\0', a - sa); s = sd[a - sa:j]
            if 1 <= len(s) < 80 and all(32 <= c < 127 for c in s): return s.decode()
    return None

def dbl(a):
    for sa, sd in ro:
        if sa <= a < sa + len(sd) - 8: return struct.unpack('<d', sd[a - sa:a - sa + 8])[0]
    return None

md = capstone.Cs(capstone.CS_ARCH_X86, capstone.CS_MODE_64); md.detail = True
R64 = {}
for fam in [('rax', 'eax', 'ax', 'al'), ('rbx', 'ebx', 'bx', 'bl'), ('rcx', 'ecx', 'cx', 'cl'), ('rdx', 'edx', 'dx', 'dl'),
            ('rsi', 'esi', 'si', 'sil'), ('rdi', 'edi', 'di', 'dil'), ('rbp', 'ebp', 'bp', 'bpl'), ('rsp', 'esp', 'sp', 'spl')] + \
           [(f'r{i}', f'r{i}d', f'r{i}w', f'r{i}b') for i in range(8, 16)]:
    for n in fam: R64[n] = fam[0]
CLOBBER = ['rax', 'rcx', 'rdx', 'rsi', 'rdi', 'r8', 'r9', 'r10', 'r11']
ARGS = ['rdi', 'rsi', 'rdx', 'rcx', 'r8', 'r9']


def mutating_ptr_args(name):
    """Indices (dans ARGS) des arguments pointeurs/références non const, ou None si inconnu."""
    m = re.match(r'^(.*?)\((.*)\)( const)?$', name)
    if not m: return None
    params, depth, cur = [], 0, ''
    for ch in m.group(2):
        if ch in '<(': depth += 1
        if ch in '>)': depth -= 1
        if ch == ',' and depth == 0: params.append(cur.strip()); cur = ''
        else: cur += ch
    if cur.strip(): params.append(cur.strip())
    out = set()
    member = '::' in m.group(1).split('<')[0]
    for shift in ([1] if member else []) + [0]:
        for i, p in enumerate(params):
            if (p.endswith('&') or p.endswith('*')) and 'const' not in p:
                out.add(i + shift)
    if member: out.add(0)
    return out


class State:
    def __init__(self):
        self.regs = {r: ('reg', r) for r in set(R64.values()) if r != 'rsp'}
        self.regs['rbp'] = ('rbp',)
        self.xmm = {}; self.slots = {}; self.dirty = []
        self.fields = []; self.pending = None; self.tag = None; self.visited = set()

    def copy(self):
        n = State.__new__(State)
        n.regs = dict(self.regs); n.xmm = dict(self.xmm); n.slots = dict(self.slots); n.dirty = list(self.dirty)
        n.fields = list(self.fields); n.pending = self.pending; n.tag = self.tag; n.visited = set(self.visited)
        return n


def analyse(fa, fsize, at, budget=60000):
    ins = {}
    for x in md.disasm(d[fa - base: fa + fsize - base], fa): ins[x.address] = x
    rbp_rel = lambda m: m.base == X.X86_REG_RBP and m.index == 0
    best = None
    steps = 0
    work = [(at, State())]
    while work and steps < budget:
        pc, st = work.pop()
        while steps < budget:
            steps += 1
            x = ins.get(pc)
            if x is None or pc in st.visited: break
            st.visited.add(pc)
            nxt = pc + x.size
            mn = x.mnemonic; ops = x.operands
            regs, xmm, slots, dirty = st.regs, st.xmm, st.slots, st.dirty

            def rd(op, w=8):
                if op.type == X.X86_OP_REG:
                    n = md.reg_name(op.reg)
                    if n.startswith('xmm'): return xmm.get(n)
                    r = R64.get(n)
                    return regs.get(r) if r else None
                if op.type == X.X86_OP_IMM: return ('imm', op.imm)
                if op.type == X.X86_OP_MEM:
                    m = op.mem
                    if m.base == X.X86_REG_RIP: return ('rip',)
                    if rbp_rel(m):
                        off = m.disp
                        if off in slots: return slots[off] if w == 8 else None
                        if any(lo <= off < hi for lo, hi in dirty) or any(o < off < o + 8 for o in slots): return None
                        return ('slot', off, w)
                    if m.index != 0 or m.segment != 0: return None
                    bb = regs.get(R64.get(md.reg_name(m.base)))
                    if bb is None or bb == ('rbp',): return None
                    return ('ld', bb, m.disp, w)
                return None

            def wr(op, val, w=8):
                if op.type == X.X86_OP_REG:
                    n = md.reg_name(op.reg)
                    if n.startswith('xmm'): xmm[n] = val; return
                    r = R64.get(n)
                    if r: regs[r] = val if (w >= 4 or val is None) else None
                    return
                m = op.mem
                if rbp_rel(m):
                    for o in [o for o in slots if m.disp - 7 <= o < m.disp + w]: del slots[o]
                    if w == 8: slots[m.disp] = val
                    else: dirty.append((m.disp, m.disp + w))
                    return
                if m.disp == 8 and w == 4 and val and val[0] == 'imm':
                    st.tag = val[1]
                elif m.disp == 0:
                    st.pending = ('store', val, w)

            if mn == 'call':
                tgt = int(x.op_str, 16) if x.op_str.startswith('0x') else None
                name = dem.get(tgt, '?') if tgt else 'indirect'
                if 'runEventHandler' in name:
                    if best is None or len(st.fields) > len(best): best = st.fields
                    break
                if 'ScopedCallback' in name or 'traceandabort' in name or 'Unwind_Resume' in name or 'ReleaseAssert' in name or '__cxa_throw' in name:
                    break
                args = [regs.get(a) for a in ARGS]
                if name.startswith('lua_setlfield'):
                    key = cstr(int(regs['rdx'][1])) if regs.get('rdx') and regs['rdx'][0] == 'imm' else None
                    st.fields.append((key, st.pending, st.tag)); st.pending = None; st.tag = None
                elif re.match(r'(lua_push|LuaEntity::LuaEntity|LuaForce::LuaForce|void LuaHelper::push|LuaHelper::push|LuaInventory::LuaInventory|LuaBinder|GameEvents::push)', name):
                    st.pending = ('call', name, args); st.tag = None
                # Appel indirect : filtres d'events (lecture seule) dans ce code.
                mut = mutating_ptr_args(name) if tgt else set()
                for i, a in enumerate(args):
                    if a and a[0] == 'rbpaddr' and (mut is None or i in mut): dirty.append((a[1], a[1] + 0x60))
                for r in CLOBBER: regs[r] = None
                regs['rax'] = ('ret', name)
                xmm.clear()
                pc = nxt; continue
            if mn == 'jmp':
                if not x.op_str.startswith('0x'): break
                pc = int(x.op_str, 16); continue
            if mn == 'ret' or mn == 'ud2' or mn == 'int3': break
            if mn.startswith('j'):
                if x.op_str.startswith('0x'):
                    work.append((int(x.op_str, 16), st.copy()))
                pc = nxt; continue
            try:
                if mn in ('mov', 'movzx', 'movsx', 'movsxd', 'movq', 'movsd', 'movd', 'movss', 'movabs') and len(ops) == 2:
                    w = ops[1].size if ops[1].type == X.X86_OP_MEM else ops[0].size
                    v = rd(ops[1], w)
                    if mn in ('movsx', 'movsxd') and v and v[0] in ('ld', 'slot'): v = v + ('s',)
                    wr(ops[0], v, ops[0].size)
                elif mn == 'lea':
                    m = ops[1].mem
                    if rbp_rel(m): wr(ops[0], ('rbpaddr', m.disp))
                    elif m.base == X.X86_REG_RIP: wr(ops[0], ('imm', x.address + x.size + m.disp))
                    elif m.index == 0:
                        bb = regs.get(R64.get(md.reg_name(m.base)))
                        wr(ops[0], ('add', bb, m.disp) if bb else None)
                    else: wr(ops[0], None)
                elif mn in ('inc', 'dec'):
                    v = rd(ops[0]); wr(ops[0], ('add', v, 1 if mn == 'inc' else -1) if v else None, ops[0].size)
                elif mn in ('add', 'sub') and ops[1].type == X.X86_OP_IMM and ops[0].type == X.X86_OP_REG:
                    v = rd(ops[0]); k = ops[1].imm if mn == 'add' else -ops[1].imm
                    wr(ops[0], ('add', v, k) if v else None, ops[0].size)
                elif mn == 'xor' and ops[0].type == X.X86_OP_REG and ops[1].type == X.X86_OP_REG and ops[0].reg == ops[1].reg:
                    wr(ops[0], ('imm', 0))
                elif mn in ('mulsd', 'divsd') and ops[1].type == X.X86_OP_MEM and ops[1].mem.base == X.X86_REG_RIP:
                    n = md.reg_name(ops[0].reg); v = xmm.get(n)
                    c = dbl(x.address + x.size + ops[1].mem.disp)
                    if v and v[0] == 'num' and c:
                        k = v[2] if len(v) > 2 else 1.0
                        xmm[n] = ('num', v[1], k * c if mn == 'mulsd' else k / c)
                    else: xmm[n] = None
                elif mn in ('cvtsi2sd', 'cvtsi2ss'):
                    v = rd(ops[1], ops[1].size); xmm[md.reg_name(ops[0].reg)] = ('num', v) if v else None
                elif mn in ('cmp', 'test', 'ucomisd', 'comisd', 'nop', 'endbr64', 'push', 'pop', 'bt'):
                    pass
                elif ops and ops[0].type in (X.X86_OP_REG, X.X86_OP_MEM):
                    wr(ops[0], None, ops[0].size)
            except Exception:
                pass
            pc = nxt
    return best or [], []


def show(v):
    if v is None: return '?'
    if isinstance(v, float): return repr(v)
    k = v[0]
    if k == 'reg': return v[1]
    if k == 'slot': return f'[rbp{v[1]:+#x}]{v[2]}'
    if k == 'ld': return f'[{show(v[1])}{v[2]:+#x}]{v[3]}' + ('s' if len(v) > 4 else '')
    if k == 'add': return f'({show(v[1])}{v[2]:+d})'
    if k == 'imm': return hex(v[1])
    if k == 'num': return f'num({show(v[1])})'
    if k == 'store': return f'store{v[2]}({show(v[1])})'
    if k == 'call': return re.sub(r'\(.*', '', v[1])[:60] + '(' + ', '.join(show(a) for a in v[2][:3]) + ')'
    if k == 'ret': return 'ret:' + re.sub(r'\(.*', '', v[1])[:40]
    if k == 'rbpaddr': return f'&[rbp{v[1]:+#x}]'
    return str(v)


def resolved(v, tag=None):
    """Valeur exploitable au point d'émission : (genre, expression) ou None."""
    if v is None: return None
    if v[0] == 'call':
        name, args = v[1], v[2]
        if name.startswith('LuaEntity::LuaEntity'): return ('entity', args[1])
        if name.startswith('lua_pushinteger'): return ('int', args[1])
        if name.startswith('lua_pushboolean'): return ('bool', args[1])
        if name.startswith('lua_pushlstring'): return ('lstr', args[1], args[2])
        if name.startswith('lua_pushnil'): return None
        if name.startswith('LuaForce::LuaForce'): return ('force', args[1], args[2])
        return ('call:' + re.sub(r'\(.*', '', name)[:70], args[1], args[2])
    if v[0] == 'store' and v[1] and v[1][0] == 'num':
        return ('num', v[1][1], v[1][2]) if len(v[1]) > 2 else ('int', v[1][1])
    if v[0] == 'store' and tag == 1: return ('bool', v[1])
    if v[0] == 'store': return ('raw', v[1])
    return None


def known(e):
    if e is None: return False
    if e[0] in ('reg', 'slot', 'imm', 'rbpaddr'): return e != ('reg', 'rbp')
    if e[0] in ('ld', 'add'): return known(e[1])
    return False




def emission_sites():
    """(adresse de la fonction, adresse du point, event) comme `sites::scan` de la sonde."""
    found = []
    decoded = {}
    for m in re.finditer(rb'\xc7\x45[\x80-\xff](....)', d, re.S):
        eid = struct.unpack('<I', m.group(1))[0]
        if eid >= len(EVENT_NAMES): continue
        at = base + m.start()
        win = list(md.disasm(d[m.start():m.start() + 40], at))
        if not win or win[0].size != 7: continue
        if not any(x.mnemonic == 'mov' and f'+ {SCRIPT_FIELD:#x}]' in x.op_str for x in win[1:5]): continue
        k = bisect.bisect_right(starts, at) - 1
        if k < 0: continue
        fa = starts[k]; size, name = funcs[fa]
        if at >= fa + size or name.startswith('_ZN10GameEvents'): continue
        if fa not in decoded:
            decoded[fa] = {x.address for x in md.disasm(d[fa - base:fa + size - base], fa)}
        if at in decoded[fa]: found.append((fa, at, EVENT_NAMES[eid]))
    return found


REGS = ["r15", "r14", "r13", "r12", "r11", "r10", "r9", "r8", "rdi", "rsi", "rbp", "rbx", "rdx", "rcx", "rax"]
PROTOS = {'LuaQualityPrototype': 'Quality', 'LuaEntityPrototype': 'Entity', 'LuaItemPrototype': 'Item',
          'LuaDamagePrototype': 'Damage'}


def ops(e):
    """Expression → opérations Rust (pile), ou None si inexploitable."""
    k = e[0]
    if k == 'reg':
        return None if e[1] in ('rsp',) else [f'Op::Reg({REGS.index(e[1])})']
    if k == 'imm': return None
    if k == 'rbpaddr': return [f'Op::Addr({e[1]})']
    if k == 'slot': return [f'Op::Addr({e[1]})', f'Op::Ld(0, {e[2]}, false)']
    if k == 'ld':
        inner = ops(e[1])
        return inner and inner + [f'Op::Ld({e[2]}, {e[3]}, {"true" if len(e) > 4 else "false"})']
    if k == 'add':
        inner = ops(e[1])
        return inner and inner + [f'Op::Add({e[2]})']
    return None


def expr(e):
    o = ops(e)
    return o and '&[' + ', '.join(o) + ']'


def field(x):
    r = x['raw']
    if not x['ok'] or r is None: return None
    kind = r[0]
    if kind == 'int':
        e = expr(r[1]); return e and ('Kind::Int', e, '&[]')
    if kind == 'num':
        e = expr(r[1]); return e and (f'Kind::Num({float(r[2])!r})', e, '&[]')
    if kind == 'bool':
        e = expr(r[1]); return e and ('Kind::Bool', e, '&[]')
    if kind == 'entity':
        e = expr(r[1]); return e and (f'Kind::Entity("{x["key"]}_position")', e, '&[]')
    if kind == 'force':
        e = expr(r[1]); return e and ('Kind::Force', e, '&[]')
    if kind == 'lstr':
        e, n = expr(r[1]), expr(r[2]); return e and n and ('Kind::Str', e, n)
    m = re.match(r'call:void LuaHelper::pushLuaObject<(\w+)', kind)
    if m and m.group(1) in PROTOS:
        e = expr(r[1]); return e and (f'Kind::Proto(Proto::{PROTOS[m.group(1)]})', e, '&[]')
    return None



sites = []
stats = collections.Counter()
for fa, at, ev in emission_sites():
    raw, _ = analyse(fa, funcs[fa][0], at)
    fs = []
    for k, v, tg in raw:
        if k in ('name', 'tick'): continue
        r = resolved(v, tg)
        ok = r is not None and all(known(a) for a in r[1:2]) and (r[0] != 'lstr' or known(r[2]))
        fs.append(dict(key=k, kind=r[0] if r else None, ok=ok, raw=r if ok else None))
    rows = []
    i = 0
    while i < len(fs):
        x = fs[i]
        if i + 2 < len(fs) and {fs[i]['key'], fs[i + 1]['key']} == {'x', 'y'} and fs[i + 2]['kind'] is None:
            fx, fy = (fs[i], fs[i + 1]) if fs[i]['key'] == 'x' else (fs[i + 1], fs[i])
            a, b = field(fx), field(fy)
            if a and b and a[0] == b[0] and a[0].startswith(('Kind::Num', 'Kind::Int')):
                scale = re.search(r'Num\((.*)\)', a[0]); scale = scale.group(1) if scale else '1.0'
                rows.append((fs[i + 2]['key'], f'Kind::Pos({scale})', a[1], b[1])); stats['ok'] += 1
            else:
                stats['ko'] += 1
            i += 3; continue
        r = field(x)
        if r: rows.append((x['key'], *r)); stats['ok'] += 1
        else: stats['ko'] += 1
        i += 1
    if rows: sites.append((at, ev, rows))

sites.sort()
L = []
w = L.append
w('//! Données des points d\'émission, générées par tools/probe/site_data.py (voir PROBE.md).')
w('//! Pour chaque point (adresse non relogée), les champs Lua de l\'event et le chemin de leur')
w('//! valeur depuis l\'état au point d\'émission. Fichier généré : ne pas modifier à la main.')
w('')
w('use super::{Field, Kind, Op, Proto};')
w('')
w('#[rustfmt::skip]')
w('pub const SITE_DATA: &[(u64, &[Field])] = &[')
for at, ev, rows in sites:
    w(f'    // {ev}')
    w(f'    ({at:#x}, &[')
    for key, kind, e1, e2 in rows:
        w(f'        Field {{ key: "{key}", kind: {kind}, value: {e1}, extra: {e2} }},')
    w('    ]),')
w('];')
open(OUT, 'w', encoding='utf-8', newline='\n').write('\n'.join(L) + '\n')
print(len(sites), 'points avec données, champs', dict(stats))
