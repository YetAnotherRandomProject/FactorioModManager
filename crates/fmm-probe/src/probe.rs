//! Installation des hooks et envoi des events au manager.
//!
//! Chemin chaud (thread de simulation du jeu) : le détour lit quelques champs, pousse un message
//! dans une file bornée (jamais bloquante : plein = event compté comme perdu) puis appelle la
//! fonction d'origine. Un thread à part sérialise en JSON et écrit sur le socket ; il ne lit
//! jamais la mémoire du jeu.

use crate::hooks::{Arg, EVENTS};
use crate::sites::{self, Field, Kind};
use object::{Object, ObjectSection, ObjectSymbol};
use serde_json::{Map, Value, json};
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

/// Offsets lus au désassemblage (le DWARF du jeu ne contient pas ses types). Entre parenthèses :
/// la fonction du jeu où l'accès a été relevé.
struct Layout {
    /// `Player` : index `u16` à partir de 0 (`GameEvents::sendPlayerChangedPosition`), nom
    /// `std::string` (`LuaPlayer::luaReadName`), force `u8` (`Player::setForce`), retiré de la
    /// partie `u8` (`Map::removePlayer`).
    player_index: usize,
    player_name: usize,
    player_force: usize,
    player_removed: usize,
    /// `Character` → contrôleur → `Player*` (`Character::onChangePosition`).
    character_controller: usize,
    controller_player: usize,
    /// `Entity` → prototype, dont le nom est à `proto_name` (`LuaEntity::luaReadName`) ;
    /// position `MapPosition` (`LuaControl::luaReadPosition`).
    entity_prototype: usize,
    entity_position: usize,
    /// Prototypes : nom `std::string` (`LuaTechnology::luaReadName`).
    proto_name: usize,
    /// `Technology` : prototype et force (`ForceData*`, nom à `force_name`)
    /// (`Technology::setResearchedAndApply`, `LuaForce::luaReadName`).
    tech_prototype: usize,
    tech_force: usize,
    force_name: usize,
    /// `Map` : tick `u64` (`LuaGameScript::luaReadTick`).
    map_tick: usize,
    /// `Map` : `std::vector<ForceData*>` indexé par `ForceID` (`LuaForce::LuaForce`).
    map_forces: usize,
    /// `CommandProcessor` → objet dont `players` (`std::vector<Player*>`) est à `players`
    /// (`CommandProcessor::kickPlayer`).
    commands_map: usize,
    players: usize,
    /// `InputAction` : nom du joueur qui rejoint (`InputActionHandler::playerJoinGame`), id du
    /// succès (`InputActionHandler::achievementGained`).
    join_name: usize,
    achievement_id: usize,
    /// Sorties anticipées de `EntityWithHealth::dieInternal` (entité déjà morte ou détruite).
    dying_flag: (usize, u8),
    destroyed_flag: (usize, u8),
    /// `RocketSilo` : fusée présente (`RocketSilo::launchRocket`).
    silo_rocket: usize,
}

const LAYOUT_2_1_25: Layout = Layout {
    player_index: 0x28,
    player_name: 0x7b8,
    player_force: 0x2a,
    player_removed: 0x96c,
    character_controller: 0x768,
    controller_player: 0x28,
    entity_prototype: 0x48,
    entity_position: 0x50,
    proto_name: 0x8,
    tech_prototype: 0x0,
    tech_force: 0x8,
    force_name: 0x28,
    map_tick: 0x190,
    map_forces: 0x3c8,
    commands_map: 0x8,
    players: 0x348,
    join_name: 0x18,
    achievement_id: 0x10,
    dying_flag: (0x6e, 0x10),
    destroyed_flag: (0x84, 0x04),
    silo_rocket: 0x350,
};

/// Hooks qui lisent leurs données avec le `Layout` : installés seulement sur une build vérifiée.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Special {
    /// Pas d'event : mémorise le tick, ajouté à tous les events.
    Tick,
    Position,
    ResearchStarted,
    ResearchFinished,
    ResearchQueued,
    ResearchCancelled,
    AchievementGained,
    PlayerJoined,
    PlayerDied,
    PlayerRespawned,
    PlayerRemoved,
    PlayerChangedForce,
    PlayerKicked,
    PlayerBanned,
    PlayerUnbanned,
    PlayerMuted,
    EntityDied,
    RocketLaunchOrdered,
}

/// (nom de l'event, symbole, hook). Arguments : convention SysV, `a0` = `this`.
const SPECIALS: &[(&str, &str, Special)] = &[
    ("tick", "_ZN3Map13runUpdateTickEP10LuaContext", Special::Tick),
    ("player_position", "_ZN9Character16onChangePositionERK11MapPosition", Special::Position),
    // ResearchManager::startNewResearch(Technology&, NamedBool)
    ("research_started", "_ZN15ResearchManager16startNewResearchER10Technology9NamedBoolI20TriggerGameActionTagE", Special::ResearchStarted),
    // Technology::setResearchedAndApply(bool researched, …)
    (
        "research_finished",
        "_ZN10Technology21setResearchedAndApplyEb9NamedBoolI13FromScriptTagES0_I20ResearchAllLevelsTagES0_I20TriggerGameActionTagES0_I12AutomatedTagE",
        Special::ResearchFinished,
    ),
    // ResearchManager::enqueueResearch(ID<TechnologyPrototype>, Player*, …)
    (
        "research_queued",
        "_ZN15ResearchManager15enqueueResearchE2IDI19TechnologyPrototypetEP6Player9NamedBoolI13FromScriptTagES5_I20TriggerGameActionTagE",
        Special::ResearchQueued,
    ),
    // ResearchManager::cancelResearch(TechnologyWithCount, Player*)
    ("research_cancelled", "_ZN15ResearchManager14cancelResearchE19TechnologyWithCountP6Player", Special::ResearchCancelled),
    // InputActionHandler::achievementGained(const InputAction&, Player*)
    ("achievement_gained", "_ZN18InputActionHandler17achievementGainedERK11InputActionP6Player", Special::AchievementGained),
    // InputActionHandler::playerJoinGame(const InputAction&)
    ("player_joined_game", "_ZN18InputActionHandler14playerJoinGameERK11InputAction", Special::PlayerJoined),
    // Player::onCharacterDied(Character*, Entity* cause)
    ("player_died", "_ZN6Player15onCharacterDiedEP9CharacterP6Entity", Special::PlayerDied),
    ("player_respawned", "_ZN6Player7respawnEb", Special::PlayerRespawned),
    ("player_removed", "_ZN3Map12removePlayerEP6Player", Special::PlayerRemoved),
    ("player_changed_force", "_ZN6Player8setForceE7ForceID", Special::PlayerChangedForce),
    // CommandProcessor::kickPlayer(const CommandSource&, const std::string& reason, u16 index, DisconnectReason)
    (
        "player_kicked",
        "_ZN16CommandProcessor10kickPlayerERK13CommandSourceRKNSt7__cxx1112basic_stringIcSt11char_traitsIcESaIcEEEt16DisconnectReason",
        Special::PlayerKicked,
    ),
    // CommandProcessor::banPlayer(const CommandSource&, const std::string& name, const std::string& reason)
    (
        "player_banned",
        "_ZN16CommandProcessor9banPlayerERK13CommandSourceRKNSt7__cxx1112basic_stringIcSt11char_traitsIcESaIcEEESA_",
        Special::PlayerBanned,
    ),
    (
        "player_unbanned",
        "_ZN16CommandProcessor11unbanPlayerERK13CommandSourceRKNSt7__cxx1112basic_stringIcSt11char_traitsIcESaIcEEE",
        Special::PlayerUnbanned,
    ),
    ("player_muted", "_ZN16CommandProcessor10mutePlayerERK13CommandSourcet", Special::PlayerMuted),
    // EntityWithHealth::dieInternal(ForceID, Entity* cause, ID<DamageType>, Entity*)
    ("entity_died", "_ZN16EntityWithHealth11dieInternalE7ForceIDP6Entity2IDI10DamageTypehES2_", Special::EntityDied),
    // RocketSilo::launchRocket(CargoDestination&&, Character*, bool, NamedBool)
    (
        "rocket_launch_ordered",
        "_ZN10RocketSilo12launchRocketEO16CargoDestinationP9Characterb9NamedBoolI13FromScriptTagE",
        Special::RocketLaunchOrdered,
    ),
];

/// Tables `PrototypeList<…>::indexToPrototype` (`std::vector<Prototype*>`) : nom par id.
const TECH_TABLE: &str = "_ZN13PrototypeListI19TechnologyPrototypeE16indexToPrototypeE";
const ACHIEVEMENT_TABLE: &str = "_ZN13PrototypeListI20AchievementPrototypeE16indexToPrototypeE";
/// Tables de prototypes : technologies, succès, puis celles des points d'émission (même ordre
/// que `sites::Proto`, à partir de `PROTO_TABLE0`).
const TABLES: [&str; 6] = [
    TECH_TABLE,
    ACHIEVEMENT_TABLE,
    "_ZN13PrototypeListI16QualityPrototypeE16indexToPrototypeE",
    "_ZN13PrototypeListI15EntityPrototypeE16indexToPrototypeE",
    "_ZN13PrototypeListI13ItemPrototypeE16indexToPrototypeE",
    "_ZN13PrototypeListI10DamageTypeE16indexToPrototypeE",
];
const PROTO_TABLE0: usize = 2;

const SPECIAL0: usize = EVENTS.len();
const HOOKS: usize = EVENTS.len() + SPECIALS.len();
/// Symboles résolus : les hooks, puis les tables.
const SYMBOLS: usize = HOOKS + TABLES.len();

/// Taille de la file entre le jeu et le thread d'envoi.
const QUEUE: usize = 65_536;
/// Longueur maximale d'un texte relayé.
const MAX_TEXT: usize = 4096;

enum Val {
    U(u64),
    I(i64),
    F(f64),
    B(bool),
    S(String),
    /// Position `{x, y}`.
    P(f64, f64),
    Null,
}

struct Msg {
    at: Instant,
    tick: u64,
    ev: &'static str,
    fields: Vec<(&'static str, Val)>,
}

static TX: OnceLock<SyncSender<Msg>> = OnceLock::new();
static LAYOUT: OnceLock<&'static Layout> = OnceLock::new();
static START: OnceLock<Instant> = OnceLock::new();
static DROPPED: AtomicU64 = AtomicU64::new(0);
/// Dernier tick vu à l'entrée de `Map::runUpdateTick`.
static TICK: AtomicU64 = AtomicU64::new(0);
/// Adresses (relogées) des tables de prototypes.
static TABLE_ADDR: [AtomicUsize; TABLES.len()] = [const { AtomicUsize::new(0) }; TABLES.len()];
/// `Map*` vu à `Map::runUpdateTick` (forces d'après leur id).
static MAP: AtomicUsize = AtomicUsize::new(0);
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
/// six, passés en registres) ; on relaie les six registres et la valeur de retour tels quels.
extern "C" fn detour<const I: usize>(a0: usize, a1: usize, a2: usize, a3: usize, a4: usize, a5: usize) -> usize {
    let _ = std::panic::catch_unwind(|| on_call(I, [a0, a1, a2, a3]));
    // SAFETY : TRAMP[I] est renseigné avant l'activation du hook.
    let original: Fn6 = unsafe { std::mem::transmute::<usize, Fn6>(TRAMP[I].load(Relaxed)) };
    original(a0, a1, a2, a3, a4, a5)
}

macro_rules! detours {
    ($($i:literal)*) => { [$(detour::<$i> as Fn6),*] };
}

static DETOURS: [Fn6; 96] = detours!(
    0 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20 21 22 23 24 25 26 27 28 29 30 31 32 33 34 35
    36 37 38 39 40 41 42 43 44 45 46 47 48 49 50 51 52 53 54 55 56 57 58 59 60 61 62 63 64 65 66 67 68 69 70 71
    72 73 74 75 76 77 78 79 80 81 82 83 84 85 86 87 88 89 90 91 92 93 94 95
);
const _: () = assert!(HOOKS <= 96, "ajouter des détours à DETOURS");

fn now_ms(at: Instant) -> u64 {
    at.duration_since(*START.get_or_init(Instant::now)).as_millis() as u64
}

/// Lecture d'un champ du jeu. SAFETY : `base` vient du moteur et pointe sur l'objet attendu.
unsafe fn read<T: Copy>(base: usize, offset: usize) -> T {
    unsafe { std::ptr::read_unaligned((base + offset) as *const T) }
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

fn player_index(player: usize) -> Option<u16> {
    let layout = LAYOUT.get()?;
    (player != 0).then(|| unsafe { read::<u16>(player, layout.player_index) })
}

/// `player` (index Lua, à partir de 1) et `player_name`.
fn push_player(f: &mut Vec<(&'static str, Val)>, player: usize, l: &Layout) {
    if player == 0 {
        return;
    }
    let index = unsafe { read::<u16>(player, l.player_index) };
    f.push(("player", Val::U(index as u64 + 1)));
    f.push(("player_name", Val::S(read_string(player + l.player_name))));
}

/// `Player*` d'après son index (vecteur des joueurs), ou 0.
fn player_by_index(players_vec: usize, index: u16) -> usize {
    let (begin, end): (usize, usize) = unsafe { (read(players_vec, 0), read(players_vec, 8)) };
    if begin == 0 || (end - begin) / 8 <= index as usize {
        return 0;
    }
    unsafe { read(begin, index as usize * 8) }
}

fn entity_name(entity: usize, l: &Layout) -> Option<String> {
    if entity == 0 {
        return None;
    }
    let proto: usize = unsafe { read(entity, l.entity_prototype) };
    (proto != 0).then(|| read_string(proto + l.proto_name))
}

/// `<prefix>` (nom), `x`, `y` de l'entité.
fn push_entity(f: &mut Vec<(&'static str, Val)>, key: &'static str, entity: usize, l: &Layout, position: bool) {
    match entity_name(entity, l) {
        Some(name) => f.push((key, Val::S(name))),
        None => f.push((key, Val::Null)),
    }
    if position && entity != 0 {
        let (x, y): (i32, i32) = unsafe { (read(entity, l.entity_position), read(entity, l.entity_position + 4)) };
        f.push(("x", Val::F(x as f64 / 256.0)));
        f.push(("y", Val::F(y as f64 / 256.0)));
    }
}

/// Nom d'un prototype d'après son id, dans une table `indexToPrototype`.
fn proto_name_by_id(table: usize, id: u16, l: &Layout) -> Option<String> {
    let vec = TABLE_ADDR[table].load(Relaxed);
    if vec == 0 {
        return None;
    }
    let proto = player_by_index(vec, id);
    (proto != 0).then(|| read_string(proto + l.proto_name))
}

fn push_technology(f: &mut Vec<(&'static str, Val)>, tech: usize, l: &Layout) {
    if tech == 0 {
        return;
    }
    let proto: usize = unsafe { read(tech, l.tech_prototype) };
    if proto != 0 {
        f.push(("technology", Val::S(read_string(proto + l.proto_name))));
    }
    let force: usize = unsafe { read(tech, l.tech_force) };
    if force != 0 {
        f.push(("force", Val::S(read_string(force + l.force_name))));
    }
}

fn on_call(i: usize, a: [usize; 4]) {
    let Some(tx) = TX.get() else { return };
    let at = Instant::now();
    let (ev, fields) = if i < SPECIAL0 {
        let (name, _, arg) = EVENTS[i];
        let mut f = Vec::new();
        match arg {
            Arg::None => {}
            Arg::Player => {
                if let Some(p) = player_index(a[1]) {
                    f.push(("player", Val::U(p as u64 + 1)));
                }
            }
            Arg::Chat => {
                f.push(("player", player_index(a[1]).map_or(Val::Null, |p| Val::U(p as u64 + 1))));
                f.push(("message", Val::S(read_string(a[2]))));
            }
        }
        (name, f)
    } else {
        let (name, _, kind) = SPECIALS[i - SPECIAL0];
        let Some(l) = LAYOUT.get().copied() else { return };
        let Some(f) = special(kind, a, at, l) else { return };
        (name, f)
    };
    queue(tx, Msg { at, tick: TICK.load(Relaxed), ev, fields });
}

fn queue(tx: &SyncSender<Msg>, msg: Msg) {
    if let Err(TrySendError::Full(_) | TrySendError::Disconnected(_)) = tx.try_send(msg) {
        DROPPED.fetch_add(1, Relaxed);
    }
}

/// Event et champs de chaque point d'émission détourné (indice passé par le trampoline).
static SITE_EVENTS: OnceLock<Vec<(&'static str, &'static [Field])>> = OnceLock::new();

/// Passage par un point d'émission : l'event et ses champs, lus depuis les registres du moment
/// (`regs`, voir `hook::install_site`) par lectures sûres.
extern "C" fn on_site(index: usize, regs: *const u64) {
    let _ = std::panic::catch_unwind(|| {
        let (Some(tx), Some(events)) = (TX.get(), SITE_EVENTS.get()) else { return };
        let Some(&(ev, fields)) = events.get(index) else { return };
        let at = Instant::now();
        // SAFETY : le trampoline passe l'adresse des 15 registres sauvegardés.
        let regs: &[u64; 15] = unsafe { &*(regs as *const [u64; 15]) };
        let mut f = Vec::new();
        if let Some(l) = LAYOUT.get() {
            for field in fields {
                site_field(&mut f, field, regs, l);
            }
        }
        queue(tx, Msg { at, tick: TICK.load(Relaxed), ev, fields: f });
    });
}

/// `std::string` lu de façon sûre.
fn peek_string(s: usize) -> Option<String> {
    let ptr = sites::peek_int(s, 8, false)? as usize;
    let len = sites::peek_int(s + 8, 8, false)? as usize;
    peek_bytes(ptr, len)
}

fn peek_bytes(ptr: usize, len: usize) -> Option<String> {
    if len == 0 {
        return Some(String::new());
    }
    let mut buf = vec![0u8; len.min(MAX_TEXT)];
    sites::peek(ptr, &mut buf)?;
    Some(String::from_utf8_lossy(&buf).into_owned())
}

/// Nom d'un prototype (`name` à `proto_name`) d'après son id dans une table `indexToPrototype`.
fn peek_proto_name(table: usize, id: u64, l: &Layout) -> Option<String> {
    let vec = TABLE_ADDR.get(table)?.load(Relaxed);
    let begin = sites::peek_int(vec, 8, false)? as usize;
    let end = sites::peek_int(vec + 8, 8, false)? as usize;
    if id as usize >= end.saturating_sub(begin) / 8 {
        return None;
    }
    let proto = sites::peek_int(begin + id as usize * 8, 8, false)? as usize;
    peek_string(proto + l.proto_name)
}

fn peek_force_name(id: u64, l: &Layout) -> Option<String> {
    let map = MAP.load(Relaxed);
    if map == 0 {
        return None;
    }
    let begin = sites::peek_int(map + l.map_forces, 8, false)? as usize;
    let end = sites::peek_int(map + l.map_forces + 8, 8, false)? as usize;
    if (id & 0xff) as usize >= end.saturating_sub(begin) / 8 {
        return None;
    }
    let force = sites::peek_int(begin + (id & 0xff) as usize * 8, 8, false)? as usize;
    peek_string(force + l.force_name)
}

/// Un champ d'un point d'émission ; valeur illisible : `null`.
fn site_field(f: &mut Vec<(&'static str, Val)>, field: &Field, regs: &[u64; 15], l: &Layout) {
    let value = sites::eval(field.value, regs);
    let val = (|| {
        let v = value?;
        Some(match field.kind {
            Kind::Int => Val::I(v as i64),
            Kind::Num(scale) => Val::F(v as i64 as f64 * scale),
            Kind::Bool => Val::B(v & 0xff != 0),
            Kind::Str => Val::S(peek_bytes(v as usize, sites::eval(field.extra, regs)? as usize)?),
            Kind::Force => Val::S(peek_force_name(v, l)?),
            Kind::Proto(p) => Val::S(peek_proto_name(PROTO_TABLE0 + p as usize, v, l)?),
            Kind::Pos(scale) => {
                let y = sites::eval(field.extra, regs)?;
                Val::P(v as i64 as f64 * scale, y as i64 as f64 * scale)
            }
            Kind::Entity(position_key) => {
                let entity = v as usize;
                let proto = sites::peek_int(entity + l.entity_prototype, 8, false)? as usize;
                let name = peek_string(proto + l.proto_name)?;
                let x = sites::peek_int(entity + l.entity_position, 4, true)? as i64 as f64 / 256.0;
                let y = sites::peek_int(entity + l.entity_position + 4, 4, true)? as i64 as f64 / 256.0;
                f.push((field.key, Val::S(name)));
                f.push((position_key, Val::P(x, y)));
                return None;
            }
        })
    })();
    match val {
        Some(v) => f.push((field.key, v)),
        None if !matches!(field.kind, Kind::Entity(_)) || value.is_none() => f.push((field.key, Val::Null)),
        None => {}
    }
}


/// Données d'un hook spécial ; `None` : pas d'event à émettre.
fn special(kind: Special, a: [usize; 4], at: Instant, l: &Layout) -> Option<Vec<(&'static str, Val)>> {
    let mut f = Vec::new();
    match kind {
        Special::Tick => {
            TICK.store(unsafe { read::<u64>(a[0], l.map_tick) }, Relaxed);
            MAP.store(a[0], Relaxed);
            return None;
        }
        Special::Position => position(&mut f, a[0], a[1], at, l)?,
        Special::ResearchStarted => push_technology(&mut f, a[1], l),
        Special::ResearchFinished => {
            // a1 = researched : faux pour une recherche annulée par script (« reversed »).
            if a[1] & 0xff == 0 {
                return None;
            }
            push_technology(&mut f, a[0], l);
        }
        Special::ResearchQueued | Special::ResearchCancelled => {
            let id = a[1] as u16;
            f.push(("technology", proto_name_by_id(0, id, l).map_or(Val::Null, Val::S)));
            push_player(&mut f, a[2], l);
        }
        Special::AchievementGained => {
            let id = unsafe { read::<u16>(a[1], l.achievement_id) };
            f.push(("achievement", proto_name_by_id(1, id, l).map_or(Val::Null, Val::S)));
            push_player(&mut f, a[2], l);
        }
        Special::PlayerJoined => f.push(("player_name", Val::S(read_string(a[1] + l.join_name)))),
        Special::PlayerDied => {
            push_player(&mut f, a[0], l);
            push_entity(&mut f, "cause", a[2], l, false);
        }
        Special::PlayerRespawned => push_player(&mut f, a[0], l),
        Special::PlayerRemoved => {
            if a[1] == 0 || unsafe { read::<u8>(a[1], l.player_removed) } != 0 {
                return None;
            }
            push_player(&mut f, a[1], l);
        }
        Special::PlayerChangedForce => {
            let old = unsafe { read::<u8>(a[0], l.player_force) };
            if old == a[1] as u8 {
                return None;
            }
            push_player(&mut f, a[0], l);
            f.push(("old_force_id", Val::U(old as u64)));
            f.push(("force_id", Val::U(a[1] as u8 as u64)));
        }
        Special::PlayerKicked | Special::PlayerMuted => {
            let (index, reason) = if kind == Special::PlayerKicked { (a[3] as u16, Some(a[2])) } else { (a[2] as u16, None) };
            let map: usize = unsafe { read(a[0], l.commands_map) };
            let player = if map == 0 { 0 } else { player_by_index(map + l.players, index) };
            if player == 0 {
                f.push(("player", Val::U(index as u64 + 1)));
            } else {
                push_player(&mut f, player, l);
            }
            if let Some(r) = reason {
                f.push(("reason", Val::S(read_string(r))));
            }
        }
        Special::PlayerBanned => {
            f.push(("player_name", Val::S(read_string(a[2]))));
            f.push(("reason", Val::S(read_string(a[3]))));
        }
        Special::PlayerUnbanned => f.push(("player_name", Val::S(read_string(a[2])))),
        Special::EntityDied => {
            let e = a[0];
            let (dying, dmask) = l.dying_flag;
            let (destroyed, xmask) = l.destroyed_flag;
            if e == 0 || unsafe { read::<u8>(e, dying) } & dmask != 0 || unsafe { read::<u8>(e, destroyed) } & xmask != 0 {
                return None;
            }
            push_entity(&mut f, "entity", e, l, true);
            f.push(("cause_force_id", Val::U(a[1] as u8 as u64)));
            if a[2] != 0 {
                push_entity(&mut f, "cause", a[2], l, false);
            }
        }
        Special::RocketLaunchOrdered => {
            if a[0] == 0 || unsafe { read::<usize>(a[0], l.silo_rocket) } == 0 {
                return None;
            }
            push_entity(&mut f, "entity", a[0], l, true);
        }
    }
    Some(f)
}

/// Déplacement d'un personnage contrôlé par un joueur, limité à un envoi par intervalle.
fn position(f: &mut Vec<(&'static str, Val)>, character: usize, pos: usize, at: Instant, l: &Layout) -> Option<()> {
    let interval = POSITION_MS.load(Relaxed);
    if interval == 0 || character == 0 || pos == 0 {
        return None;
    }
    let controller: usize = unsafe { read(character, l.character_controller) };
    if controller == 0 {
        return None;
    }
    let player: usize = unsafe { read(controller, l.controller_player) };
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
    f.push(("player", Val::U(index as u64 + 1)));
    f.push(("x", Val::F(x as f64 / 256.0)));
    f.push(("y", Val::F(y as f64 / 256.0)));
    Some(())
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

    let Resolved { build_id, found, sites, refused } = resolve(&exe, &exclude)?;
    let layout = (build_id == LAYOUT_BUILD).then_some(&LAYOUT_2_1_25);
    if let Some(l) = layout {
        let _ = LAYOUT.set(l);
    }
    let bias = load_bias();
    for (t, addr) in found[HOOKS..].iter().enumerate() {
        if let Some(a) = addr {
            TABLE_ADDR[t].store(bias + *a as usize, Relaxed);
        }
    }

    let (tx, rx) = sync_channel(QUEUE);
    let _ = TX.set(tx);

    let mut active = Vec::new();
    let mut missing = Vec::new();
    for (i, addr) in found[..HOOKS].iter().enumerate() {
        let name = hook_name(i);
        if exclude.iter().any(|e| e == name) {
            continue;
        }
        // Les hooks spéciaux lisent des offsets : seulement sur une build vérifiée.
        if i >= SPECIAL0 && layout.is_none() {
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

    // Points d'émission : seulement sur une build vérifiée (table des ids d'events).
    let mut site_events: Vec<(&'static str, &'static [Field])> = Vec::new();
    let mut site_at = Vec::new();
    if layout.is_some() && !std::is_x86_feature_detected!("xsave") {
        eprintln!("[fmm-probe] processeur sans XSAVE : points d'émission ignorés");
    } else if layout.is_some() {
        for site in &sites {
            site_events.push((site.event, sites::fields_at(site.at)));
            site_at.push(bias + site.at);
        }
    }
    let _ = SITE_EVENTS.set(site_events.clone());
    let mut site_ok = 0;
    for (k, at) in site_at.iter().enumerate() {
        match unsafe { crate::hook::install_site(*at, on_site, k) } {
            Ok(()) => site_ok += 1,
            Err(e) => eprintln!("[fmm-probe] point d'émission {} ({at:#x}) : {e}", site_events[k].0),
        }
    }
    let mut site_names: Vec<&str> = site_events.iter().map(|s| s.0).collect();
    site_names.sort_unstable();
    site_names.dedup();
    for name in site_names.iter().copied() {
        if !active.contains(&name) {
            active.push(name);
        }
    }

    let hello = json!({
        "ev": "probe_hello",
        "pid": std::process::id(),
        "build_id": build_id,
        "layout": layout.is_some(),
        "hooks": active,
        "missing": missing,
        "sites": site_ok,
        "sites_refused": refused,
    })
    .to_string();
    eprintln!(
        "[fmm-probe] {} events écoutés, {} absents, {site_ok} points d'émission (build {build_id}, données détaillées : {})",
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
    if i < SPECIAL0 { EVENTS[i].0 } else { SPECIALS[i - SPECIAL0].0 }
}

fn symbol(i: usize) -> &'static str {
    match i {
        _ if i < SPECIAL0 => EVENTS[i].1,
        _ if i < HOOKS => SPECIALS[i - SPECIAL0].1,
        _ => TABLES[i - HOOKS],
    }
}

struct Resolved {
    build_id: String,
    /// Adresse (non relogée) de chaque symbole voulu.
    found: Vec<Option<u64>>,
    /// Points d'émission retenus (adresses non relogées).
    sites: Vec<crate::sites::Site>,
    /// Points d'émission écartés (saut vers l'intérieur des octets à remplacer…).
    refused: usize,
}

/// Lit le binaire : build ID, symboles voulus, et points d'émission des events qui n'ont pas
/// déjà un hook (ni exclus) en dehors des fonctions déjà détournées.
fn resolve(exe: &Path, exclude: &[String]) -> Result<Resolved, String> {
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
        let wanted: HashMap<&str, usize> = (0..SYMBOLS).map(|i| (symbol(i), i)).collect();
        let mut found = vec![None; SYMBOLS];
        let mut funcs: Vec<(usize, usize)> = Vec::new();
        // Fonctions détournées et event que chacune signale.
        let mut hooked: Vec<(usize, usize, &str)> = Vec::new();
        for sym in obj.symbols() {
            let (addr, size) = (sym.address() as usize, sym.size() as usize);
            if sym.kind() == object::SymbolKind::Text && addr != 0 && size != 0 {
                funcs.push((addr, size));
            }
            if let Ok(name) = sym.name()
                && let Some(&i) = wanted.get(name)
                && addr != 0
            {
                found[i] = Some(addr as u64);
                if i < HOOKS {
                    hooked.push((addr, size, hook_name(i)));
                }
            }
        }
        funcs.sort_unstable();
        funcs.dedup_by_key(|f| f.0);

        let mut sites = Vec::new();
        let mut refused = 0;
        if build_id == LAYOUT_BUILD
            && let Some(text) = obj.section_by_name(".text")
            && let Ok(code) = text.data()
        {
            let (all, r) = crate::sites::scan(code, text.address() as usize, &funcs);
            refused = r;
            // Un point d'émission dans une fonction déjà détournée pour le même event ferait
            // doublon ; ailleurs (ou pour un autre event), c'est une émission de plus. Les events
            // des hooks spécifiques gardent leur seul hook (il porte les données, et le jeu
            // émet parfois l'event un tick après l'appel détourné).
            sites = all
                .into_iter()
                .filter(|s| {
                    s.event != "tick"
                        && !SPECIALS.iter().any(|sp| sp.0 == s.event)
                        && !exclude.iter().any(|e| e == s.event)
                        && !hooked.iter().any(|&(a, n, ev)| ev == s.event && (a..a + n.max(1)).contains(&s.at))
                })
                .collect();
        }
        Ok(Resolved { build_id, found, sites, refused })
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
    let mut o = Map::new();
    o.insert("ev".into(), json!(m.ev));
    o.insert("t".into(), json!(now_ms(m.at)));
    o.insert("tick".into(), json!(m.tick));
    for (k, v) in m.fields {
        let v = match v {
            Val::U(n) => json!(n),
            Val::I(n) => json!(n),
            Val::F(x) => json!(x),
            Val::B(b) => json!(b),
            Val::P(x, y) => json!({ "x": x, "y": y }),
            Val::S(s) => json!(s),
            Val::Null => Value::Null,
        };
        o.insert(k.into(), v);
    }
    Value::Object(o)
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
