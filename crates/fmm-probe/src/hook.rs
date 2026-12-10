//! Hook « inline » x86-64 minimal : le début de la fonction visée est remplacé par un saut absolu
//! vers le détour ; les instructions écrasées sont recopiées (relogées) dans un trampoline qui
//! saute ensuite à la suite de la fonction d'origine.
//!
//! N'est appelé qu'à l'initialisation de la bibliothèque, avant que le jeu ne lance ses threads.

use iced_x86::{BlockEncoder, BlockEncoderOptions, Decoder, DecoderOptions, FlowControl, Instruction, InstructionBlock};

/// `jmp qword ptr [rip+0]` suivi de l'adresse : 14 octets, sans contrainte de distance.
const JMP_LEN: usize = 14;
/// Place réservée à chaque trampoline.
const SLOT: usize = 128;
const ARENA: usize = 64 * 1024;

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

fn alloc_near(near: usize) -> Result<usize, String> {
    let mut guard = ARENA_STATE.lock().unwrap();
    if guard.as_ref().is_none_or(|a| a.used + SLOT > ARENA) {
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
    a.used += SLOT;
    Ok(at)
}

/// Détourne `target` vers `detour` ; renvoie l'adresse du trampoline (fonction d'origine).
///
/// SAFETY : `target` est le début d'une fonction du jeu, aucun autre thread ne l'exécute pendant
/// l'écriture, et rien ne saute dans ses 14 premiers octets (cas d'un prologue classique).
pub unsafe fn install(target: usize, detour: usize) -> Result<usize, String> {
    let code = unsafe { std::slice::from_raw_parts(target as *const u8, 64) };
    let mut decoder = Decoder::with_ip(64, code, target as u64, DecoderOptions::NONE);
    let mut copied: Vec<Instruction> = Vec::new();
    let mut len = 0;
    while len < JMP_LEN {
        let ins = decoder.decode();
        if ins.is_invalid() {
            return Err(format!("instruction illisible à {:#x}", ins.ip()));
        }
        if matches!(ins.flow_control(), FlowControl::Return | FlowControl::Interrupt | FlowControl::Exception) {
            return Err("fonction trop courte pour être détournée".into());
        }
        len += ins.len();
        copied.push(ins);
    }

    let tramp = alloc_near(target)?;
    let encoded = BlockEncoder::encode(64, InstructionBlock::new(&copied, tramp as u64), BlockEncoderOptions::NONE)
        .map_err(|e| format!("relocation du prologue : {e}"))?;
    let mut bytes = encoded.code_buffer;
    bytes.extend_from_slice(&abs_jmp(target + len));
    if bytes.len() > SLOT {
        return Err("trampoline trop long".into());
    }
    unsafe { std::ptr::copy_nonoverlapping(bytes.as_ptr(), tramp as *mut u8, bytes.len()) };

    // Écriture du saut dans le code du jeu (pages rendues inscriptibles le temps de l'écriture).
    let page = target & !0xfff;
    let span = ((target + len + 0xfff) & !0xfff) - page;
    let rwx = libc::PROT_READ | libc::PROT_WRITE | libc::PROT_EXEC;
    if unsafe { libc::mprotect(page as *mut libc::c_void, span, rwx) } != 0 {
        return Err("mprotect impossible sur le code du jeu".into());
    }
    let mut patch = vec![0xcc_u8; len];
    patch[..JMP_LEN].copy_from_slice(&abs_jmp(detour));
    unsafe { std::ptr::copy_nonoverlapping(patch.as_ptr(), target as *mut u8, len) };
    unsafe { libc::mprotect(page as *mut libc::c_void, span, libc::PROT_READ | libc::PROT_EXEC) };
    Ok(tramp)
}
