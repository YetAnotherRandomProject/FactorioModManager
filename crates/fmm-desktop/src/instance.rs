//! Instance unique : un fichier verrouillé tant que l'app tourne (le système le libère à la
//! fermeture, même en cas de plantage). Une seconde instance remet la fenêtre existante au
//! premier plan puis quitte.

use anyhow::{Context, Result};
use std::fs;
use std::path::Path;
use std::time::{Duration, Instant};

pub enum Instance {
    /// Cette instance est la seule : garder le fichier ouvert jusqu'à la fin.
    Primary(fs::File),
    /// Une instance tourne déjà et sa fenêtre a été remise au premier plan.
    Activated,
    /// Une instance tourne déjà, mais sa fenêtre n'a pas pu être affichée.
    Running,
}

/// Fichier par lequel une seconde instance transmet un lien `fmm://` à l'instance ouverte.
const PENDING_LINK: &str = "pending-url";
/// Un lien plus ancien est ignoré (instance principale fermée entre-temps).
const LINK_TTL: Duration = Duration::from_secs(120);
const MAX_LINK: usize = 4096;

/// Lien `fmm://` passé en argument : accepté seulement s'il est l'unique argument.
pub fn link_arg() -> Option<String> {
    link_from(std::env::args().skip(1))
}

fn link_from(mut args: impl Iterator<Item = String>) -> Option<String> {
    let first = args.next()?;
    if args.next().is_some() || !is_link(&first) {
        return None;
    }
    Some(first)
}

fn is_link(s: &str) -> bool {
    s.len() <= MAX_LINK && s.get(..6).is_some_and(|p| p.eq_ignore_ascii_case("fmm://")) && !s.chars().any(char::is_control)
}

/// Dépose un lien pour l'instance principale (lu par son minuteur de 2 s).
pub fn post_link(data: &Path, link: &str) -> Result<()> {
    let tmp = data.join(format!("{PENDING_LINK}.{}", std::process::id()));
    fs::write(&tmp, link).context("transmission du lien fmm://")?;
    fs::rename(&tmp, data.join(PENDING_LINK)).context("transmission du lien fmm://")
}

/// Lien déposé par une autre instance, s'il y en a un récent ; le fichier est consommé.
pub fn take_link(data: &Path) -> Option<String> {
    let path = data.join(PENDING_LINK);
    let fresh = fs::metadata(&path).ok()?.modified().ok()?.elapsed().map(|age| age < LINK_TTL).unwrap_or(true);
    let text = fs::read_to_string(&path).ok();
    let _ = fs::remove_file(&path);
    let link = text?.trim().to_string();
    (fresh && is_link(&link)).then_some(link)
}

pub fn acquire(data: &Path) -> Result<Instance> {
    let lock = data.join("instance.lock");
    let pid_file = data.join("instance.pid");
    let file = fs::OpenOptions::new()
        .create(true)
        .truncate(false)
        .write(true)
        .open(&lock)
        .context("ouverture du verrou d'instance")?;
    // Après une mise à jour, la nouvelle version peut démarrer avant la fin de l'ancienne
    // (fenêtre déjà fermée) : on attend alors quelques secondes que le verrou se libère.
    let deadline = Instant::now() + Duration::from_secs(5);
    let mut tried_activate = false;
    loop {
        match file.try_lock() {
            Ok(()) => {
                let _ = fs::write(&pid_file, std::process::id().to_string());
                return Ok(Instance::Primary(file));
            }
            Err(fs::TryLockError::WouldBlock) => {
                if !tried_activate {
                    tried_activate = true;
                    let pid = fs::read_to_string(&pid_file).ok().and_then(|s| s.trim().parse::<u32>().ok());
                    if pid.is_some_and(activate) {
                        return Ok(Instance::Activated);
                    }
                }
                if Instant::now() >= deadline {
                    return Ok(Instance::Running);
                }
                std::thread::sleep(Duration::from_millis(250));
            }
            Err(fs::TryLockError::Error(e)) => return Err(e).context("verrou d'instance"),
        }
    }
}

/// Restaure et passe au premier plan la fenêtre principale du processus `pid`.
#[cfg(windows)]
pub fn activate(pid: u32) -> bool {
    win::activate(pid)
}

#[cfg(not(windows))]
pub fn activate(_pid: u32) -> bool {
    false
}

#[cfg(windows)]
mod win {
    use std::ffi::c_void;

    type Hwnd = *mut c_void;
    type Bool = i32;
    type Lparam = isize;

    const GW_OWNER: u32 = 4;
    const SW_RESTORE: i32 = 9;
    const SW_SHOW: i32 = 5;

    #[link(name = "user32")]
    unsafe extern "system" {
        fn EnumWindows(cb: unsafe extern "system" fn(Hwnd, Lparam) -> Bool, lparam: Lparam) -> Bool;
        fn GetWindowThreadProcessId(hwnd: Hwnd, pid: *mut u32) -> u32;
        fn IsWindowVisible(hwnd: Hwnd) -> Bool;
        fn GetWindow(hwnd: Hwnd, cmd: u32) -> Hwnd;
        fn IsIconic(hwnd: Hwnd) -> Bool;
        fn GetWindowTextLengthW(hwnd: Hwnd) -> i32;
        fn ShowWindow(hwnd: Hwnd, cmd: i32) -> Bool;
        fn SetForegroundWindow(hwnd: Hwnd) -> Bool;
    }

    struct Search {
        pid: u32,
        found: Hwnd,
    }

    /// Fenêtre principale du processus cherché : visible, sans propriétaire et titrée
    /// (winit crée aussi une fenêtre technique « visible » mais sans titre).
    unsafe extern "system" fn find(hwnd: Hwnd, lparam: Lparam) -> Bool {
        // SAFETY : `lparam` pointe sur la `Search` de `activate`, vivante pendant `EnumWindows`.
        unsafe {
            let search = &mut *(lparam as *mut Search);
            let mut pid = 0;
            GetWindowThreadProcessId(hwnd, &mut pid);
            if pid == search.pid
                && IsWindowVisible(hwnd) != 0
                && GetWindow(hwnd, GW_OWNER).is_null()
                && GetWindowTextLengthW(hwnd) > 0
            {
                search.found = hwnd;
                return 0;
            }
        }
        1
    }

    pub fn activate(pid: u32) -> bool {
        let mut search = Search { pid, found: std::ptr::null_mut() };
        // SAFETY : appels Win32 sur des handles fournis par EnumWindows ; `search` survit à l'appel.
        unsafe {
            EnumWindows(find, &mut search as *mut Search as Lparam);
            if search.found.is_null() {
                return false;
            }
            let hwnd = search.found;
            ShowWindow(hwnd, if IsIconic(hwnd) != 0 { SW_RESTORE } else { SW_SHOW });
            // Autorisé : ce processus vient d'être lancé par l'utilisateur, il a la main sur le premier plan.
            SetForegroundWindow(hwnd);
        }
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(v: &[&str]) -> Option<String> {
        link_from(v.iter().map(|s| s.to_string()))
    }

    #[test]
    fn single_fmm_argument_only() {
        assert_eq!(args(&["fmm://join?v=1&url=x"]), Some("fmm://join?v=1&url=x".into()));
        assert_eq!(args(&["FMM://join?v=1"]), Some("FMM://join?v=1".into()));
        assert_eq!(args(&[]), None);
        assert_eq!(args(&["fmm://join", "--autre"]), None);
        assert_eq!(args(&["--x", "fmm://join"]), None);
        assert_eq!(args(&["http://localhost"]), None);
        assert_eq!(args(&["fmm://a
b"]), None);
    }

    #[test]
    fn link_roundtrip() {
        let dir = std::env::temp_dir().join(format!("fmm-link-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        assert_eq!(take_link(&dir), None);
        post_link(&dir, "fmm://join?v=1&url=x").unwrap();
        assert_eq!(take_link(&dir).as_deref(), Some("fmm://join?v=1&url=x"));
        assert_eq!(take_link(&dir), None);
        fs::write(dir.join(PENDING_LINK), "http://pas-un-lien").unwrap();
        assert_eq!(take_link(&dir), None);
        let _ = fs::remove_dir_all(&dir);
    }
}
