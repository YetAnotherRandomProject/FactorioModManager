//! Client du serveur manager ([FactorioServerManager](https://github.com/YetAnotherRandomProject/FactorioServerManager)) : liens `fmm://join`, modpack public de la partie en
//! cours (`/api/public/modpack`) et téléchargement des zips qu'il sert, SHA-1 vérifié.
//!
//! Version minimale du §7 de docs/PLAN.md du dépôt FactorioServerManager : pas encore de signature ed25519
//! (le serveur ne la fournit pas). Tout ce qui vient du manager est validé avant usage.

use anyhow::{Context, Result, anyhow, bail};
use serde::Deserialize;
use sha1::{Digest, Sha1};
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::time::Duration;

use crate::portal::urlencode;
use crate::version::Version;

/// Taille maximale acceptée pour le manifeste.
const MAX_MANIFEST: u64 = 4 << 20;
/// Taille maximale acceptée pour un zip servi par le manager.
const MAX_ZIP: u64 = 2 << 30;
const MAX_MODS: usize = 5_000;

/// Un mod du modpack publié par le manager, validé.
#[derive(Debug, Clone, PartialEq)]
pub struct ManifestMod {
    pub name: String,
    pub version: Version,
    /// SHA-1 en minuscules (40 caractères hexadécimaux).
    pub sha1: String,
    pub size: u64,
    /// Chemin relatif au manager (`/api/public/mods/…`), absent pour un mod non distribué.
    pub url: Option<String>,
}

/// Modpack de la partie en cours, tel que publié par le manager, validé.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct PublicManifest {
    /// Une partie tourne : sinon `mods` est vide.
    pub running: bool,
    /// Nom du serveur (réglages du manager).
    pub server: String,
    pub game_version: Option<String>,
    pub mods: Vec<ManifestMod>,
    /// Mods intégrés (base, DLC) et leur état.
    pub builtins: Vec<(String, bool)>,
}

/// Nom de mod acceptable : 1 à 100 caractères, lettres et chiffres ASCII, `-`, `_` et espace.
pub fn valid_mod_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 100
        && name.trim() == name
        && name.chars().all(|c| c.is_ascii_alphanumeric() || "-_ ".contains(c))
}

/// Version stricte « x.y.z » : trois entiers décimaux sans signe, espace ni zéro superflu.
pub fn parse_version_strict(s: &str) -> Option<Version> {
    let parts: Vec<&str> = s.split('.').collect();
    if parts.len() != 3 {
        return None;
    }
    let mut out = [0u32; 3];
    for (i, p) in parts.iter().enumerate() {
        if p.is_empty() || p.len() > 5 || !p.bytes().all(|b| b.is_ascii_digit()) || (p.len() > 1 && p.starts_with('0')) {
            return None;
        }
        out[i] = p.parse().ok()?;
        if out[i] > u16::MAX as u32 {
            return None;
        }
    }
    Some(Version(out[0], out[1], out[2]))
}

/// Chemin relatif sûr, à résoudre sur l'adresse du manager : commence par un seul `/`, sans
/// schéma, hôte, `..`, `\`, requête, fragment ni caractère de contrôle.
pub fn valid_relative_url(u: &str) -> bool {
    u.starts_with('/')
        && !u.starts_with("//")
        && u.len() <= 512
        && !u.contains("..")
        && !u.contains("://")
        && !u.chars().any(|c| c == '\\' || c == '?' || c == '#' || c == '%' || c.is_control())
}

/// Adresse de base d'un manager : `http(s)://hôte[:port][/préfixe]`, sans identifiants, requête
/// ni fragment, sans `/` final.
pub fn normalize_base(input: &str) -> Result<String> {
    let s = input.trim();
    let (scheme, rest) = s.split_once("://").ok_or_else(|| anyhow!("adresse du manager invalide : {s}"))?;
    let scheme = scheme.to_ascii_lowercase();
    if scheme != "http" && scheme != "https" {
        bail!("adresse du manager invalide (http ou https attendu) : {s}");
    }
    if rest.contains(['?', '#', '\\', '@']) || rest.chars().any(|c| c.is_whitespace() || c.is_control()) {
        bail!("adresse du manager invalide : {s}");
    }
    let rest = rest.trim_end_matches('/');
    let host = rest.split('/').next().unwrap_or("");
    if host.is_empty() {
        bail!("adresse du manager sans hôte : {s}");
    }
    if rest.split('/').skip(1).any(|seg| seg.is_empty() || seg == "." || seg == "..") {
        bail!("adresse du manager invalide : {s}");
    }
    Ok(format!("{scheme}://{rest}"))
}

/// Hôte (avec port) d'une adresse de base normalisée, à afficher dans les confirmations.
pub fn host_of(base: &str) -> &str {
    let rest = base.split_once("://").map(|(_, r)| r).unwrap_or(base);
    rest.split('/').next().unwrap_or(rest)
}

/// La saisie de l'utilisateur désigne-t-elle un manager (et pas une partie du matchmaking) ?
pub fn is_manager_input(input: &str) -> bool {
    let s = input.trim().to_ascii_lowercase();
    if s.starts_with("fmm://") {
        return true;
    }
    let Some(rest) = s.strip_prefix("http://").or_else(|| s.strip_prefix("https://")) else { return false };
    let host = rest.split('/').next().unwrap_or("");
    let host = host.rsplit_once(':').filter(|(h, _)| !h.ends_with(']') || h.starts_with('[')).map_or(host, |(h, _)| h);
    !(host == "factorio.com" || host.ends_with(".factorio.com"))
}

fn percent_decode(s: &str) -> Result<String> {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        match b[i] {
            b'%' => {
                let hex = s.get(i + 1..i + 3).ok_or_else(|| anyhow!("encodage invalide"))?;
                out.push(u8::from_str_radix(hex, 16).map_err(|_| anyhow!("encodage invalide"))?);
                i += 3;
            }
            b'+' => {
                out.push(b' ');
                i += 1;
            }
            c => {
                out.push(c);
                i += 1;
            }
        }
    }
    String::from_utf8(out).map_err(|_| anyhow!("encodage invalide"))
}

/// Lien `fmm://join?v=1&url=<adresse du manager encodée>` : renvoie l'adresse de base du manager.
pub fn parse_join_url(link: &str) -> Result<String> {
    let s = link.trim();
    let rest = s
        .get(..6)
        .filter(|p| p.eq_ignore_ascii_case("fmm://"))
        .map(|_| &s[6..])
        .ok_or_else(|| anyhow!("lien fmm:// attendu"))?;
    let Some((action, query)) = rest.split_once('?') else {
        if rest.starts_with("join/") {
            // Forme courte « fmm://join/<hôte du jeu> » : demande la découverte du manager (§7), pas encore faite.
            bail!("lien court fmm://join/<hôte> pas encore pris en charge : utilise le lien complet du manager");
        }
        bail!("lien fmm:// incomplet");
    };
    if action.trim_end_matches('/') != "join" {
        bail!("action fmm:// inconnue : {action}");
    }
    let (mut v, mut url) = (None, None);
    for pair in query.split('&').filter(|p| !p.is_empty()) {
        let (k, val) = pair.split_once('=').unwrap_or((pair, ""));
        match k {
            "v" => v = Some(val.to_string()),
            "url" => url = Some(percent_decode(val)?),
            _ => {} // paramètres futurs : ignorés
        }
    }
    match v.as_deref() {
        Some("1") => {}
        Some(other) => bail!("version de lien fmm:// non prise en charge : {other}"),
        None => bail!("lien fmm:// sans version"),
    }
    normalize_base(&url.ok_or_else(|| anyhow!("lien fmm:// sans adresse de manager"))?)
}

#[derive(Deserialize)]
struct RawMod {
    name: String,
    version: String,
    #[serde(default)]
    sha1: Option<String>,
    #[serde(default)]
    size: Option<u64>,
    #[serde(default)]
    url: Option<String>,
}

#[derive(Deserialize)]
struct RawBuiltin {
    name: String,
    #[serde(default)]
    enabled: bool,
}

#[derive(Deserialize)]
struct RawManifest {
    running: bool,
    #[serde(default)]
    server: String,
    #[serde(default)]
    game_version: Option<String>,
    #[serde(default)]
    mods: Vec<RawMod>,
    #[serde(default)]
    builtins: Vec<RawBuiltin>,
}

/// Lit et valide le manifeste : nom de mod, version stricte, SHA-1, url relative uniquement.
/// La moindre entrée invalide rejette tout le manifeste.
pub fn parse_manifest(bytes: &[u8]) -> Result<PublicManifest> {
    let raw: RawManifest = serde_json::from_slice(bytes).context("réponse du manager illisible")?;
    if raw.mods.len() > MAX_MODS || raw.builtins.len() > 100 {
        bail!("manifeste du manager trop grand");
    }
    let mut mods = Vec::with_capacity(raw.mods.len());
    for m in raw.mods {
        if !valid_mod_name(&m.name) {
            bail!("nom de mod invalide dans le manifeste : {:?}", m.name);
        }
        let version = parse_version_strict(&m.version)
            .ok_or_else(|| anyhow!("version invalide pour {} : {:?}", m.name, m.version))?;
        let sha1 = m
            .sha1
            .filter(|h| h.len() == 40 && h.bytes().all(|b| b.is_ascii_hexdigit()))
            .ok_or_else(|| anyhow!("SHA-1 absent ou invalide pour {} {}", m.name, m.version))?
            .to_ascii_lowercase();
        let size = m.size.filter(|s| *s > 0 && *s <= MAX_ZIP).ok_or_else(|| anyhow!("taille invalide pour {}", m.name))?;
        if let Some(u) = &m.url
            && !valid_relative_url(u)
        {
            bail!("adresse de téléchargement refusée pour {} : {u:?} (chemin relatif attendu)", m.name);
        }
        if mods.iter().any(|x: &ManifestMod| x.name == m.name) {
            bail!("mod en double dans le manifeste : {}", m.name);
        }
        mods.push(ManifestMod { name: m.name, version, sha1, size, url: m.url });
    }
    let mut builtins = Vec::new();
    for b in raw.builtins {
        if !valid_mod_name(&b.name) {
            bail!("nom de mod intégré invalide : {:?}", b.name);
        }
        builtins.push((b.name, b.enabled));
    }
    let game_version = raw.game_version.filter(|v| parse_version_strict(v).is_some());
    let server: String = raw.server.chars().filter(|c| !c.is_control()).take(200).collect();
    Ok(PublicManifest { running: raw.running, server, game_version, mods, builtins })
}

/// Adresse complète d'un chemin relatif du manifeste (déjà validé), espaces encodés.
pub fn resolve(base: &str, rel: &str) -> String {
    let encoded: Vec<String> = rel.split('/').map(urlencode).collect();
    format!("{base}{}", encoded.join("/"))
}

fn client() -> Result<reqwest::blocking::Client> {
    Ok(reqwest::blocking::Client::builder()
        .user_agent(concat!("FactorioModManager/", env!("CARGO_PKG_VERSION")))
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(600))
        // Pas de redirection : le manager doit servir lui-même ce qu'il annonce.
        .redirect(reqwest::redirect::Policy::none())
        .build()?)
}

/// Modpack public de la partie en cours du manager `base` (adresse normalisée).
pub fn fetch_manifest(base: &str) -> Result<PublicManifest> {
    let url = format!("{base}/api/public/modpack");
    let resp = client()?.get(&url).send().with_context(|| format!("manager injoignable ({url})"))?;
    if !resp.status().is_success() {
        bail!("le manager a répondu {} pour {url}", resp.status());
    }
    let mut body = Vec::new();
    resp.take(MAX_MANIFEST + 1).read_to_end(&mut body).context("lecture du manifeste")?;
    if body.len() as u64 > MAX_MANIFEST {
        bail!("manifeste du manager trop grand");
    }
    parse_manifest(&body)
}

pub fn sha1_hex(bytes: impl AsRef<[u8]>) -> String {
    Sha1::digest(bytes).iter().map(|b| format!("{b:02x}")).collect()
}

/// SHA-1 d'un fichier.
pub fn sha1_file(path: &Path) -> Result<String> {
    let mut f = fs::File::open(path)?;
    let mut h = Sha1::new();
    let mut buf = vec![0u8; 64 * 1024];
    loop {
        let n = f.read(&mut buf)?;
        if n == 0 {
            break;
        }
        h.update(&buf[..n]);
    }
    Ok(h.finalize().iter().map(|b| format!("{b:02x}")).collect())
}

/// Télécharge le zip d'un mod servi par le manager dans `dest_dir`. Le SHA-1 et la taille annoncés
/// sont obligatoires et vérifiés, puis l'info.json du zip doit porter le nom et la version annoncés.
pub fn download(base: &str, m: &ManifestMod, dest_dir: &Path, mut progress: impl FnMut(u64, u64)) -> Result<PathBuf> {
    let rel = m.url.as_deref().ok_or_else(|| anyhow!("{} n'est pas distribué par le manager", m.name))?;
    if !valid_relative_url(rel) {
        bail!("adresse de téléchargement refusée pour {}", m.name);
    }
    fs::create_dir_all(dest_dir)?;
    let url = resolve(base, rel);
    let mut resp = client()?.get(&url).send().with_context(|| format!("téléchargement de {}", m.name))?;
    if !resp.status().is_success() {
        bail!("le manager a répondu {} pour {}", resp.status(), m.name);
    }
    let file_name = format!("{}_{}.zip", m.name, m.version);
    let tmp = dest_dir.join(format!("{file_name}.manager.part"));
    let result = (|| -> Result<()> {
        let mut file = fs::File::create(&tmp)?;
        let mut hasher = Sha1::new();
        let mut buf = vec![0u8; 64 * 1024];
        let mut done = 0u64;
        loop {
            let n = resp.read(&mut buf)?;
            if n == 0 {
                break;
            }
            done += n as u64;
            if done > m.size {
                bail!("{} : fichier plus gros qu'annoncé", m.name);
            }
            hasher.update(&buf[..n]);
            file.write_all(&buf[..n])?;
            progress(done, m.size);
        }
        if done != m.size {
            bail!("{} : taille reçue {done} au lieu de {}", m.name, m.size);
        }
        let digest: String = hasher.finalize().iter().map(|b| format!("{b:02x}")).collect();
        if digest != m.sha1 {
            bail!("{} : somme SHA-1 invalide (reçu {digest}, attendu {})", m.name, m.sha1);
        }
        drop(file);
        let (info, _) = crate::store::read_zip(&tmp, false)?;
        if info.name != m.name || info.version != m.version {
            bail!("{} : le zip contient {} {} au lieu de {} {}", file_name, info.name, info.version, m.name, m.version);
        }
        Ok(())
    })();
    if let Err(e) = result {
        let _ = fs::remove_file(&tmp);
        return Err(e);
    }
    let dest = dest_dir.join(&file_name);
    fs::rename(&tmp, &dest)?;
    Ok(dest)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn join_urls() {
        assert_eq!(parse_join_url("fmm://join?v=1&url=http%3A%2F%2Flocalhost%3A18080").unwrap(), "http://localhost:18080");
        assert_eq!(parse_join_url("FMM://join/?url=https%3A%2F%2Fexemple.fr%2Ffactorio%2F&v=1").unwrap(), "https://exemple.fr/factorio");
        assert_eq!(parse_join_url("fmm://join?v=1&url=http://1.2.3.4:8080&x=y").unwrap(), "http://1.2.3.4:8080");
        assert!(parse_join_url("fmm://join?v=2&url=http%3A%2F%2Fa").is_err());
        assert!(parse_join_url("fmm://join?url=http%3A%2F%2Fa").is_err());
        assert!(parse_join_url("fmm://open?v=1&url=http%3A%2F%2Fa").is_err());
        assert!(parse_join_url("fmm://join?v=1").is_err());
        assert!(parse_join_url("fmm://join?v=1&url=file%3A%2F%2F%2Fetc").is_err());
        assert!(parse_join_url("fmm://join?v=1&url=javascript%3Aalert(1)").is_err());
        assert!(parse_join_url("fmm://join?v=1&url=http%3A%2F%2Fuser%3Apw%40evil").is_err());
        assert!(parse_join_url("fmm://join?v=1&url=http%3A%2F%2Fa%2F..%2Fb").is_err());
        assert!(parse_join_url("fmm://join?v=1&url=%ZZ").is_err());
        assert!(parse_join_url("http://localhost").is_err());
        assert!(parse_join_url("fmm://join/serveur.fr:34197").unwrap_err().to_string().contains("court"));
    }

    #[test]
    fn manager_inputs() {
        assert!(is_manager_input("http://localhost:18080"));
        assert!(is_manager_input(" https://srv.fr/factorio "));
        assert!(is_manager_input("fmm://join?v=1&url=x"));
        assert!(!is_manager_input("https://factorio.com/game/view/42"));
        assert!(!is_manager_input("https://www.factorio.com:443/game/view/42"));
        assert!(!is_manager_input("serveur.fr:34197"));
        assert!(!is_manager_input("1234567"));
        assert_eq!(host_of("http://[::1]:8080/x"), "[::1]:8080");
    }

    #[test]
    fn strict_versions() {
        assert_eq!(parse_version_strict("1.2.3"), Some(Version(1, 2, 3)));
        assert_eq!(parse_version_strict("0.18.0"), Some(Version(0, 18, 0)));
        for bad in ["1.2", "1.2.3.4", "1.02.3", " 1.2.3", "1.2.+3", "1.2.-3", "a.b.c", "1..3", "1.2.65536", ""] {
            assert_eq!(parse_version_strict(bad), None, "{bad}");
        }
    }

    #[test]
    fn names_and_urls() {
        assert!(valid_mod_name("Krastorio2"));
        assert!(valid_mod_name("my-mod_2 extra"));
        for bad in ["", " lead", "a/b", "../x", "a\\b", "é", "a.b", &"x".repeat(101)] {
            assert!(!valid_mod_name(bad), "{bad}");
        }
        assert!(valid_relative_url("/api/public/mods/a_1.0.0.zip"));
        for bad in [
            "http://evil/x.zip",
            "//evil/x.zip",
            "api/x.zip",
            "/api/../secret",
            "/a\\b",
            "/a?x=1",
            "/a#f",
            "/a%2e%2e/b",
            "/a\nb",
        ] {
            assert!(!valid_relative_url(bad), "{bad}");
        }
        assert_eq!(resolve("http://h:1/p", "/api/public/mods/my mod_1.0.0.zip"), "http://h:1/p/api/public/mods/my%20mod_1.0.0.zip");
    }

    const SHA: &str = "0123456789abcdef0123456789ABCDEF01234567";

    fn manifest(mods: &str) -> String {
        format!(r#"{{"running":true,"server":"Test","game_version":"2.0.72","mods":[{mods}],"builtins":[{{"name":"base","enabled":true}}]}}"#)
    }

    #[test]
    fn manifest_validation() {
        let ok = manifest(&format!(
            r#"{{"name":"a","version":"1.0.0","sha1":"{SHA}","size":10,"url":"/api/public/mods/a_1.0.0.zip"}},
               {{"name":"b","version":"2.1.3","sha1":"{SHA}","size":5,"url":null}}"#
        ));
        let m = parse_manifest(ok.as_bytes()).unwrap();
        assert!(m.running);
        assert_eq!(m.game_version.as_deref(), Some("2.0.72"));
        assert_eq!(m.mods.len(), 2);
        assert_eq!(m.mods[0].sha1, SHA.to_ascii_lowercase());
        assert_eq!(m.mods[1].url, None);
        assert_eq!(m.builtins, vec![("base".to_string(), true)]);

        let not_running = parse_manifest(br#"{"running":false,"server":"x"}"#).unwrap();
        assert!(!not_running.running && not_running.mods.is_empty());

        for bad in [
            format!(r#"{{"name":"../a","version":"1.0.0","sha1":"{SHA}","size":1,"url":null}}"#),
            format!(r#"{{"name":"a","version":"1.0","sha1":"{SHA}","size":1,"url":null}}"#),
            format!(r#"{{"name":"a","version":"1.0.0","sha1":"xyz","size":1,"url":null}}"#),
            format!(r#"{{"name":"a","version":"1.0.0","size":1,"url":null}}"#),
            format!(r#"{{"name":"a","version":"1.0.0","sha1":"{SHA}","url":null}}"#),
            format!(r#"{{"name":"a","version":"1.0.0","sha1":"{SHA}","size":0,"url":null}}"#),
            format!(r#"{{"name":"a","version":"1.0.0","sha1":"{SHA}","size":1,"url":"https://evil/a.zip"}}"#),
            format!(r#"{{"name":"a","version":"1.0.0","sha1":"{SHA}","size":1,"url":"//evil/a.zip"}}"#),
            format!(
                r#"{{"name":"a","version":"1.0.0","sha1":"{SHA}","size":1,"url":null}},{{"name":"a","version":"1.0.1","sha1":"{SHA}","size":1,"url":null}}"#
            ),
        ] {
            assert!(parse_manifest(manifest(&bad).as_bytes()).is_err(), "{bad}");
        }
        assert!(parse_manifest(b"not json").is_err());
    }

    #[test]
    fn sha1_of_bytes() {
        assert_eq!(sha1_hex(b"abc"), "a9993e364706816aba3e25717850c26c9cd0d89d");
    }
}
