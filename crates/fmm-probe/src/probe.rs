//! Installation des hooks et envoi des events au manager.
//!
//! Chemin chaud (thread de simulation du jeu) : le détour lit quelques champs, pousse un message
//! dans une file bornée (jamais bloquante : plein = event compté comme perdu) puis appelle la
//! fonction d'origine. Un thread à part sérialise en JSON et écrit sur le socket ; il ne lit
//! jamais la mémoire du jeu.

use crate::hooks::{Arg, EVENTS};
use object::{Object, ObjectSymbol};
use serde_json::{Value, json};
use std::collections::HashMap;
use std::io::{BufWriter, Write};
use std::os::unix::net::UnixStream;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering::Relaxed};
use std::sync::mpsc::{Receiver, RecvTimeoutError, SyncSender, TrySendError, sync_channel};
use std::time::{Duration, Instant};

/// Build ID du headless Linux x86_64 2.1.25, dont les offsets ci-dessous ont été vérifiés.
const LAYOUT_BUILD: &str = "e93d31440401267e2011d5779970c3a0441c6d94";

/// Offsets lus au désassemblage (le DWARF du jeu ne contient pas ses types).
struct Layout {
    /// `u16` à partir de 0 (`player_index` Lua = valeur + 1) : `GameEvents::sendPlayerChangedPosition`.
    player_index: usize,
    /// `Character` → contrôleur, puis contrôleur → `Player*` : `Character::onChangePosition`.
    character_controller: usize,
    controller_player: usize,
}

const LAYOUT_2_1_25: Layout = Layout { player_index: 0x28, character_controller: 0x768, controller_player: 0x28 };

/// `Character::onChangePosition(const MapPosition&)` : chaque déplacement d'un personnage.
const POSITION_SYM: &str = "_ZN9Character16onChangePositionERK11MapPosition";
/// `AchievementStats::onResearchFinished(ID<TechnologyPrototype>, const ForceData&, Map&)`.
const RESEARCH_SYM: &str = "_ZN16AchievementStats18onResearchFinishedE2IDI19TechnologyPrototypetERK9ForceDataR3Map";

const POSITION: usize = EVENTS.len();
const RESEARCH: usize = EVENTS.len() + 1;
const HOOKS: usize = EVENTS.len() + 2;

/// Taille de la file entre le jeu et le thread d'envoi.
const QUEUE: usize = 65_536;
/// Longueur maximale d'un message de chat relayé.
const MAX_TEXT: usize = 4096;

enum Raw {
    Event { id: usize, player: Option<u16> },
    Chat { player: Option<u16>, message: String },
    Position { player: u16, x: i32, y: i32 },
    Research { tech: u16 },
}

struct Msg {
    at: Instant,
    raw: Raw,
}

static TX: OnceLock<SyncSender<Msg>> = OnceLock::new();
static LAYOUT: OnceLock<&'static Layout> = OnceLock::new();
static START: OnceLock<Instant> = OnceLock::new();
static DROPPED: AtomicU64 = AtomicU64::new(0);
/// Intervalle minimal entre deux positions d'un même joueur (ms).
static POSITION_MS: AtomicU64 = AtomicU64::new(100);
/// Par joueur : dernière position envoyée (x, y empaquetés) et son instant (ms depuis le départ).
static LAST_POS: [AtomicU64; 65_536] = [const { AtomicU64::new(u64::MAX) }; 65_536];
static LAST_AT: [AtomicU64; 65_536] = [const { AtomicU64::new(0) }; 65_536];

// ------------------------------------------------------------------ détours

type Fn6 = extern "C" fn(usize, usize, usize, usize, usize, usize) -> usize;

/// Fonction d'origine (trampoline) de chaque hook.
static TRAMP: [AtomicUsize; HOOKS] = [const { AtomicUsize::new(0) }; HOOKS];

/// Détour générique : les fonctions visées n'ont que des arguments entiers ou pointeurs (au plus
/// six, passés en registres) et ne renvoient rien ; on relaie les six registres tels quels.
extern "C" fn detour<const I: usize>(a0: usize, a1: usize, a2: usize, a3: usize, a4: usize, a5: usize) -> usize {
    let _ = std::panic::catch_unwind(|| on_call(I, a0, a1, a2));
    // SAFETY : TRAMP[I] est renseigné avant l'activation du hook.
    let original: Fn6 = unsafe { std::mem::transmute::<usize, Fn6>(TRAMP[I].load(Relaxed)) };
    original(a0, a1, a2, a3, a4, a5)
}

macro_rules! detours {
    ($($i:literal)*) => { [$(detour::<$i> as Fn6),*] };
}

static DETOURS: [Fn6; 72] = detours!(
    0 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20 21 22 23 24 25 26 27 28 29 30 31 32 33 34 35
    36 37 38 39 40 41 42 43 44 45 46 47 48 49 50 51 52 53 54 55 56 57 58 59 60 61 62 63 64 65 66 67 68 69 70 71
);
const _: () = assert!(HOOKS <= 72, "ajouter des détours à DETOURS");

fn now_ms(at: Instant) -> u64 {
    at.duration_since(*START.get_or_init(Instant::now)).as_millis() as u64
}

/// Lecture d'un champ du jeu. SAFETY : `base` vient du moteur et pointe sur l'objet attendu.
unsafe fn read<T: Copy>(base: usize, offset: usize) -> T {
    unsafe { std::ptr::read_unaligned((base + offset) as *const T) }
}

fn player_index(player: usize) -> Option<u16> {
    let layout = LAYOUT.get()?;
    (player != 0).then(|| unsafe { read::<u16>(player, layout.player_index) })
}

/// `std::string` de libstdc++ : pointeur puis longueur.
fn read_string(s: usize) -> String {
    if s == 0 {
        return String::new();
    }
    let (ptr, len) = unsafe { (read::<*const u8>(s, 0), read::<usize>(s, 8)) };
    if ptr.is_null() {
        return String::new();
    }
    let bytes = unsafe { std::slice::from_raw_parts(ptr, len.min(MAX_TEXT)) };
    String::from_utf8_lossy(bytes).into_owned()
}

fn on_call(i: usize, a0: usize, a1: usize, a2: usize) {
    let Some(tx) = TX.get() else { return };
    let at = Instant::now();
    let raw = match i {
        POSITION => match position(at, a0, a1) {
            Some(r) => r,
            None => return,
        },
        RESEARCH => Raw::Research { tech: a1 as u16 },
        _ => match EVENTS[i].2 {
            Arg::None => Raw::Event { id: i, player: None },
            Arg::Player => Raw::Event { id: i, player: player_index(a1) },
            Arg::Chat => Raw::Chat { player: player_index(a1), message: read_string(a2) },
        },
    };
    if let Err(TrySendError::Full(_) | TrySendError::Disconnected(_)) = tx.try_send(Msg { at, raw }) {
        DROPPED.fetch_add(1, Relaxed);
    }
}

/// Déplacement d'un personnage contrôlé par un joueur, limité à un envoi par intervalle.
fn position(at: Instant, character: usize, pos: usize) -> Option<Raw> {
    let layout = LAYOUT.get()?;
    let interval = POSITION_MS.load(Relaxed);
    if interval == 0 || character == 0 || pos == 0 {
        return None;
    }
    let controller: usize = unsafe { read(character, layout.character_controller) };
    if controller == 0 {
        return None;
    }
    let player: usize = unsafe { read(controller, layout.controller_player) };
    let index = player_index(player)?;
    let (x, y): (i32, i32) = unsafe { (read(pos, 0), read(pos, 4)) };
    let packed = ((x as u32 as u64) << 32) | y as u32 as u64;
    let t = now_ms(at);
    let slot = index as usize;
    if LAST_POS[slot].load(Relaxed) == packed || t.saturating_sub(LAST_AT[slot].load(Relaxed)) < interval {
        return None;
    }
    LAST_POS[slot].store(packed, Relaxed);
    LAST_AT[slot].store(t, Relaxed);
    Some(Raw::Position { player: index, x, y })
}

// ------------------------------------------------------------------ installation

#[used]
#[unsafe(link_section = ".init_array")]
static INIT: extern "C" fn() = init;

extern "C" fn init() {
    let _ = std::panic::catch_unwind(|| {
        if let Err(e) = start() {
            eprintln!("[fmm-probe] désactivée : {e}");
        }
    });
}

fn start() -> Result<(), String> {
    let Some(socket) = std::env::var_os("FMM_PROBE_SOCKET").map(PathBuf::from) else { return Ok(()) };
    let exe = std::fs::read_link("/proc/self/exe").map_err(|e| format!("/proc/self/exe : {e}"))?;
    if exe.file_name().and_then(|n| n.to_str()) != Some("factorio") {
        return Ok(());
    }
    START.get_or_init(Instant::now);
    if let Some(ms) = std::env::var("FMM_PROBE_POSITION_MS").ok().and_then(|v| v.parse().ok()) {
        POSITION_MS.store(ms, Relaxed);
    }
    let exclude: Vec<String> = std::env::var("FMM_PROBE_EXCLUDE")
        .unwrap_or_default()
        .split(',')
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect();

    let (build_id, found) = resolve(&exe)?;
    let layout = (build_id == LAYOUT_BUILD).then_some(&LAYOUT_2_1_25);
    if let Some(l) = layout {
        let _ = LAYOUT.set(l);
    }
    let bias = load_bias();

    let (tx, rx) = sync_channel(QUEUE);
    let _ = TX.set(tx);

    let mut active = Vec::new();
    let mut missing = Vec::new();
    for (i, addr) in found.iter().enumerate() {
        let name = hook_name(i);
        if exclude.iter().any(|e| e == name) {
            continue;
        }
        // Sans offsets vérifiés, les positions (lecture de pointeurs en chaîne) restent coupées.
        if i == POSITION && layout.is_none() {
            continue;
        }
        let Some(addr) = addr else {
            missing.push(name);
            continue;
        };
        match unsafe { install(i, bias + *addr as usize) } {
            Ok(()) => active.push(name),
            Err(e) => {
                eprintln!("[fmm-probe] hook {name} : {e}");
                missing.push(name);
            }
        }
    }

    let hello = json!({
        "ev": "probe_hello",
        "pid": std::process::id(),
        "build_id": build_id,
        "layout": layout.is_some(),
        "hooks": active,
        "missing": missing,
    })
    .to_string();
    eprintln!(
        "[fmm-probe] {} hooks actifs, {} absents (build {build_id}, données joueurs : {})",
        active.len(),
        missing.len(),
        if layout.is_some() { "oui" } else { "non, version non vérifiée" }
    );
    std::thread::Builder::new()
        .name("fmm-probe".into())
        .spawn(move || writer(rx, &socket, &hello))
        .map_err(|e| format!("thread : {e}"))?;
    Ok(())
}

fn hook_name(i: usize) -> &'static str {
    match i {
        POSITION => "player_position",
        RESEARCH => "research_finished",
        _ => EVENTS[i].0,
    }
}

fn hook_symbol(i: usize) -> &'static str {
    match i {
        POSITION => POSITION_SYM,
        RESEARCH => RESEARCH_SYM,
        _ => EVENTS[i].1,
    }
}

/// Build ID et adresse (non relogée) de chaque symbole voulu, lus dans la table du binaire.
fn resolve(exe: &Path) -> Result<(String, Vec<Option<u64>>), String> {
    let file = std::fs::File::open(exe).map_err(|e| format!("{} : {e}", exe.display()))?;
    let len = file.metadata().map_err(|e| e.to_string())?.len() as usize;
    // SAFETY : projection en lecture seule, libérée avant de sortir.
    let map = unsafe {
        use std::os::fd::AsRawFd;
        libc::mmap(std::ptr::null_mut(), len, libc::PROT_READ, libc::MAP_PRIVATE, file.as_raw_fd(), 0)
    };
    if map == libc::MAP_FAILED {
        return Err("mmap du binaire impossible".into());
    }
    let data = unsafe { std::slice::from_raw_parts(map as *const u8, len) };
    let out = (|| {
        let obj = object::File::parse(data).map_err(|e| format!("ELF : {e}"))?;
        let build_id = obj
            .build_id()
            .ok()
            .flatten()
            .map(|b| b.iter().map(|x| format!("{x:02x}")).collect::<String>())
            .unwrap_or_default();
        let wanted: HashMap<&str, usize> = (0..HOOKS).map(|i| (hook_symbol(i), i)).collect();
        let mut found = vec![None; HOOKS];
        for sym in obj.symbols() {
            if let Ok(name) = sym.name()
                && let Some(&i) = wanted.get(name)
                && sym.address() != 0
            {
                found[i] = Some(sym.address());
            }
        }
        Ok((build_id, found))
    })();
    unsafe { libc::munmap(map, len) };
    out
}

/// Décalage de chargement du binaire principal (PIE) : premier objet listé par le chargeur.
fn load_bias() -> usize {
    unsafe extern "C" fn first(info: *mut libc::dl_phdr_info, _size: usize, data: *mut libc::c_void) -> libc::c_int {
        unsafe { *(data as *mut usize) = (*info).dlpi_addr as usize };
        1
    }
    let mut bias = 0usize;
    unsafe { libc::dl_iterate_phdr(Some(first), &mut bias as *mut usize as *mut libc::c_void) };
    bias
}

/// SAFETY : `target` est le début d'une fonction du jeu compatible avec le détour générique.
unsafe fn install(i: usize, target: usize) -> Result<(), String> {
    // Appelé depuis le constructeur de la bibliothèque : le jeu n'exécute encore aucun code,
    // TRAMP[i] est donc renseigné avant le premier appel du détour.
    let detour = DETOURS[i] as usize;
    let tramp = unsafe { crate::hook::install(target, detour) }?;
    TRAMP[i].store(tramp, Relaxed);
    Ok(())
}

// ------------------------------------------------------------------ envoi

fn encode(m: Msg) -> Value {
    let t = now_ms(m.at);
    // `player` : index Lua (à partir de 1), comme `event.player_index`.
    let lua = |p: u16| p as u32 + 1;
    match m.raw {
        Raw::Event { id, player } => {
            let mut v = json!({ "ev": EVENTS[id].0, "t": t });
            if let Some(p) = player {
                v["player"] = json!(lua(p));
            }
            v
        }
        Raw::Chat { player, message } => json!({ "ev": "console_chat", "t": t, "player": player.map(lua), "message": message }),
        Raw::Position { player, x, y } => {
            json!({ "ev": "player_position", "t": t, "player": lua(player), "x": x as f64 / 256.0, "y": y as f64 / 256.0 })
        }
        Raw::Research { tech } => json!({ "ev": "research_finished", "t": t, "technology_id": tech }),
    }
}

/// Se connecte au manager (en réessayant), puis écrit les events une ligne JSON chacun.
/// Tant qu'il n'y a pas de connexion, les events sont vidés de la file et comptés comme perdus.
fn writer(rx: Receiver<Msg>, socket: &Path, hello: &str) {
    loop {
        let stream = match UnixStream::connect(socket) {
            Ok(s) => s,
            Err(_) => {
                let until = Instant::now() + Duration::from_secs(1);
                while let Some(left) = until.checked_duration_since(Instant::now()) {
                    match rx.recv_timeout(left) {
                        Ok(_) => {
                            DROPPED.fetch_add(1, Relaxed);
                        }
                        Err(RecvTimeoutError::Timeout) => break,
                        Err(RecvTimeoutError::Disconnected) => return,
                    }
                }
                continue;
            }
        };
        let mut w = BufWriter::with_capacity(64 * 1024, stream);
        if writeln!(w, "{hello}").and_then(|_| w.flush()).is_err() {
            continue;
        }
        'connected: loop {
            let first = match rx.recv_timeout(Duration::from_millis(250)) {
                Ok(m) => Some(m),
                Err(RecvTimeoutError::Timeout) => None,
                Err(RecvTimeoutError::Disconnected) => return,
            };
            for m in first.into_iter().chain(std::iter::from_fn(|| rx.try_recv().ok())) {
                if writeln!(w, "{}", encode(m)).is_err() {
                    break 'connected;
                }
            }
            let dropped = DROPPED.swap(0, Relaxed);
            if dropped > 0 && writeln!(w, "{}", json!({ "ev": "probe_dropped", "count": dropped })).is_err() {
                break;
            }
            if w.flush().is_err() {
                break;
            }
        }
    }
}
