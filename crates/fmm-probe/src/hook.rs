//! Hook « inline » x86-64 minimal : le code visé est remplacé par un saut absolu vers le détour ;
//! les instructions écrasées sont recopiées (relogées) dans un trampoline qui saute ensuite à la
//! suite du code d'origine. Deux formes : au début d'une fonction (`install`, le détour est une
//! fonction Rust aux mêmes arguments) et au milieu (`install_site`, tout l'état est sauvegardé).
//!
//! N'est appelé qu'à l'initialisation de la bibliothèque, avant que le jeu ne lance ses threads.

use iced_x86::code_asm::{
    CodeAssembler, eax, edx, ptr, r8, r9, r10, r11, r12, r13, r14, r15, rax, rbp, rbx, rcx, rdi, rdx, rsi, rsp,
};
use iced_x86::{BlockEncoder, BlockEncoderOptions, Decoder, DecoderOptions, FlowControl, Instruction, InstructionBlock};

/// `jmp qword ptr [rip+0]` suivi de l'adresse : 14 octets, sans contrainte de distance.
const JMP_LEN: usize = 14;
/// `jmp rel32` : 5 octets, cible à moins de 2 Go (les trampolines le sont).
const REL_JMP_LEN: usize = 5;
/// Place réservée au trampoline d'une fonction.
const SLOT: usize = 128;
/// Place réservée au trampoline d'un point d'émission (sauvegarde de l'état comprise).
const SITE_SLOT: usize = 384;
const ARENA: usize = 64 * 1024;
/// Zone rouge de l'ABI System V, que le code interrompu peut utiliser sous `rsp`.
const RED_ZONE: i32 = 128;
/// Zone de sauvegarde XSAVE (x87, SSE, AVX, AVX-512 : 2 696 octets au plus).
const XSAVE_AREA: i32 = 4096;
/// Composantes sauvegardées : x87, SSE, AVX, masques et registres AVX-512.
const XSAVE_MASK: u32 = 0xe7;

fn abs_jmp(to: usize) -> [u8; JMP_LEN] {
    let mut j = [0u8; JMP_LEN];
    j[..6].copy_from_slice(&[0xff, 0x25, 0, 0, 0, 0]);
    j[6..].copy_from_slice(&(to as u64).to_le_bytes());
    j
}

/// Mémoire exécutable pour les trampolines, à moins de 2 Go du code du jeu : les instructions
/// relogées qui adressent par rapport à RIP restent encodables.
struct Arena {
    base: usize,
    used: usize,
}

static ARENA_STATE: std::sync::Mutex<Option<Arena>> = std::sync::Mutex::new(None);

fn alloc_near(near: usize, size: usize) -> Result<usize, String> {
    let mut guard = ARENA_STATE.lock().unwrap();
    // Arène pleine, ou trop loin de cette cible (autre bout du binaire) : on en prend une autre.
    let unusable = |a: &Arena| a.used + size > ARENA || a.base.abs_diff(near) > 0x6000_0000;
    if guard.as_ref().is_none_or(unusable) {
        let page = near & !0xfff;
        let mut found = None;
        // Candidats de part et d'autre de la cible, par pas de 64 Mo, jusqu'à ±1,5 Go.
        for step in 1..24usize {
            for sign in [-1isize, 1] {
                let hint = (page as isize + sign * (step as isize) * 0x400_0000) as usize;
                let p = unsafe {
                    libc::mmap(
                        hint as *mut libc::c_void,
                        ARENA,
                        libc::PROT_READ | libc::PROT_WRITE | libc::PROT_EXEC,
                        libc::MAP_PRIVATE | libc::MAP_ANONYMOUS | libc::MAP_FIXED_NOREPLACE,
                        -1,
                        0,
                    )
                };
                if p != libc::MAP_FAILED {
                    found = Some(p as usize);
                    break;
                }
            }
            if found.is_some() {
                break;
            }
        }
        let base = found.ok_or("pas de mémoire libre près du code du jeu")?;
        *guard = Some(Arena { base, used: 0 });
    }
    let a = guard.as_mut().unwrap();
    let at = a.base + a.used;
    a.used += size;
    Ok(at)
}

/// Instructions à recopier pour poser le saut à `target` (au moins 14 octets), ou `None` si une
/// fin de fonction ou une instruction illisible tombe dedans.
fn prologue(target: usize) -> Option<(Vec<Instruction>, usize)> {
    // SAFETY : `target` est dans le code chargé du jeu, suivi d'au moins 64 octets lisibles.
    let code = unsafe { std::slice::from_raw_parts(target as *const u8, 64) };
    decode_prologue(code, target, JMP_LEN)
}

/// Instructions couvrant au moins `min` octets de `code` (octets à partir de `ip`).
fn decode_prologue(code: &[u8], ip: usize, min: usize) -> Option<(Vec<Instruction>, usize)> {
    let mut decoder = Decoder::with_ip(64, code, ip as u64, DecoderOptions::NONE);
    let mut copied: Vec<Instruction> = Vec::new();
    let mut len = 0;
    while len < min {
        let ins = decoder.decode();
        if ins.is_invalid()
            || matches!(ins.flow_control(), FlowControl::Return | FlowControl::Interrupt | FlowControl::Exception)
        {
            return None;
        }
        len += ins.len();
        copied.push(ins);
    }
    Some((copied, len))
}

/// Nombre d'octets que remplacerait un hook de point d'émission posé à `ip` (code : `code`).
pub fn site_patch_len(code: &[u8], ip: usize) -> Option<usize> {
    decode_prologue(code, ip, REL_JMP_LEN).map(|(_, len)| len)
}

/// Écrit `jump` à `target` (`len` octets remplacés, le reste en `int3`).
unsafe fn write_jump(target: usize, len: usize, jump: &[u8]) -> Result<(), String> {
    let page = target & !0xfff;
    let span = ((target + len + 0xfff) & !0xfff) - page;
    let rwx = libc::PROT_READ | libc::PROT_WRITE | libc::PROT_EXEC;
    if unsafe { libc::mprotect(page as *mut libc::c_void, span, rwx) } != 0 {
        return Err("mprotect impossible sur le code du jeu".into());
    }
    let mut patch = vec![0xcc_u8; len];
    patch[..jump.len()].copy_from_slice(jump);
    unsafe { std::ptr::copy_nonoverlapping(patch.as_ptr(), target as *mut u8, len) };
    unsafe { libc::mprotect(page as *mut libc::c_void, span, libc::PROT_READ | libc::PROT_EXEC) };
    Ok(())
}

/// Recopie `block` (relogé) suivi du saut de retour à `back` dans `tramp`.
unsafe fn write_tramp(tramp: usize, slot: usize, block: &[Instruction], back: usize) -> Result<(), String> {
    let encoded = BlockEncoder::encode(64, InstructionBlock::new(block, tramp as u64), BlockEncoderOptions::NONE)
        .map_err(|e| format!("relocation : {e}"))?;
    let mut bytes = encoded.code_buffer;
    bytes.extend_from_slice(&abs_jmp(back));
    if bytes.len() > slot {
        return Err("trampoline trop long".into());
    }
    unsafe { std::ptr::copy_nonoverlapping(bytes.as_ptr(), tramp as *mut u8, bytes.len()) };
    Ok(())
}

/// Détourne `target` vers `detour` ; renvoie l'adresse du trampoline (fonction d'origine).
///
/// SAFETY : `target` est le début d'une fonction du jeu, aucun autre thread ne l'exécute pendant
/// l'écriture, et rien ne saute dans ses 14 premiers octets (cas d'un prologue classique).
pub unsafe fn install(target: usize, detour: usize) -> Result<usize, String> {
    let (copied, len) = prologue(target).ok_or("fonction trop courte pour être détournée")?;
    let tramp = alloc_near(target, SLOT)?;
    unsafe {
        write_tramp(tramp, SLOT, &copied, target + len)?;
        write_jump(target, len, &abs_jmp(detour))?;
    }
    Ok(tramp)
}

/// Pose un hook au milieu d'une fonction : à `target`, le jeu passe par un trampoline qui
/// sauvegarde tout l'état (registres, drapeaux, registres vectoriels par XSAVE), appelle
/// `handler(index, regs)` (`regs` : r15, r14 … r8, rdi, rsi, rbp, rbx, rdx, rcx, rax au moment
/// du passage), restaure l'état, exécute les instructions remplacées et reprend.
///
/// SAFETY : comme `install`, et rien ne saute dans les octets remplacés (vérifié par l'appelant).
/// Le processeur et le système gèrent XSAVE.
pub unsafe fn install_site(target: usize, handler: extern "C" fn(usize, *const u64), index: usize) -> Result<(), String> {
    // SAFETY : `target` est dans le code chargé du jeu, suivi d'au moins 64 octets lisibles.
    let code = unsafe { std::slice::from_raw_parts(target as *const u8, 64) };
    let (copied, len) =
        decode_prologue(code, target, REL_JMP_LEN).ok_or("point d'émission trop proche d'une fin de fonction")?;
    let tramp = alloc_near(target, SITE_SLOT)?;
    let rel = i32::try_from(tramp as i64 - (target + REL_JMP_LEN) as i64).map_err(|_| "trampoline hors de portée")?;
    let mut jump = [0xe9_u8, 0, 0, 0, 0];
    jump[1..].copy_from_slice(&rel.to_le_bytes());
    let block = site_stub(handler, index).map_err(|e| format!("trampoline : {e}"))?;
    let block: Vec<Instruction> = block.into_iter().chain(copied).collect();
    unsafe {
        write_tramp(tramp, SITE_SLOT, &block, target + len)?;
        write_jump(target, len, &jump)
    }
}

/// Sauvegarde, appel du handler, restauration.
fn site_stub(handler: extern "C" fn(usize, *const u64), index: usize) -> Result<Vec<Instruction>, iced_x86::IcedError> {
    let regs = [rax, rcx, rdx, rbx, rbp, rsi, rdi, r8, r9, r10, r11, r12, r13, r14, r15];
    let mut a = CodeAssembler::new(64)?;
    a.lea(rsp, ptr(rsp - RED_ZONE))?;
    a.pushfq()?;
    for r in regs {
        a.push(r)?;
    }
    // rbx (déjà sauvegardé, préservé par le handler) garde l'adresse des registres.
    a.mov(rbx, rsp)?;
    a.and(rsp, -64)?;
    a.sub(rsp, XSAVE_AREA)?;
    // En-tête XSAVE (octets 512 à 575) à zéro, exigé par XRSTOR.
    a.xor(eax, eax)?;
    for k in 0..8 {
        a.mov(ptr(rsp + 512 + 8 * k), rax)?;
    }
    a.mov(eax, XSAVE_MASK)?;
    a.xor(edx, edx)?;
    a.xsave64(ptr(rsp))?;
    a.mov(rdi, index as u64)?;
    a.mov(rsi, rbx)?;
    a.mov(rax, handler as usize as u64)?;
    a.call(rax)?;
    a.mov(eax, XSAVE_MASK)?;
    a.xor(edx, edx)?;
    a.xrstor64(ptr(rsp))?;
    a.mov(rsp, rbx)?;
    for r in regs.into_iter().rev() {
        a.pop(r)?;
    }
    a.popfq()?;
    a.lea(rsp, ptr(rsp + RED_ZONE))?;
    Ok(a.take_instructions())
}
