//! Liste des mods d'un serveur multijoueur, sans lancer le jeu.
//!
//! Par adresse : interrogation directe du serveur en UDP (serveurs listés ou non), avec repli sur
//! l'API publique d'un serveur manager du même hôte (elle répond pendant le démarrage du jeu), puis
//! sur l'API du matchmaking (multiplayer.factorio.com). Par ID de partie : API du matchmaking.

use anyhow::{Context, Result, anyhow, bail};
use serde::Deserialize;
use std::net::{SocketAddr, ToSocketAddrs};
use std::sync::mpsc;
use std::time::{Duration, Instant};

use crate::version::Version;
use fmm_core::manager;

const MATCHMAKING: &str = "https://multiplayer.factorio.com";
pub const DEFAULT_PORT: u16 = 34197;

/// Mods d'un serveur (mods intégrés compris : base, DLC).
#[derive(Debug, Clone, Default)]
pub struct ServerInfo {
    pub name: String,
    pub address: String,
    /// Version du jeu du serveur (ex. "2.0.72"), si connue.
    pub game_version: Option<String>,
    pub mods: Vec<(String, Version)>,
    /// Serveur manager (fmm-server) : SHA-1 attendus et zips qu'il sert.
    pub manager: Option<ManagerSource>,
}

/// Mods publiés par un serveur manager pour la partie en cours.
#[derive(Debug, Clone, Default)]
pub struct ManagerSource {
    /// Adresse de base normalisée (`http(s)://hôte[:port][/préfixe]`).
    pub base: String,
    pub mods: Vec<manager::ManifestMod>,
}

impl ManagerSource {
    pub fn get(&self, name: &str) -> Option<&manager::ManifestMod> {
        self.mods.iter().find(|m| m.name == name)
    }
}

/// Mods de la partie en cours d'un serveur manager (`base` normalisée).
pub fn query_manager(base: &str) -> Result<ServerInfo> {
    from_manifest(base, manager::fetch_manifest(base)?)
}

fn from_manifest(base: &str, m: manager::PublicManifest) -> Result<ServerInfo> {
    if !m.running {
        bail!("aucune partie en cours sur le serveur manager {}", manager::host_of(base));
    }
    let game = m.game_version.as_deref().and_then(|v| v.parse::<Version>().ok()).unwrap_or_default();
    let mut mods: Vec<(String, Version)> =
        m.builtins.iter().filter(|(_, on)| *on).map(|(n, _)| (n.clone(), game)).collect();
    mods.extend(m.mods.iter().map(|x| (x.name.clone(), x.version)));
    let host = manager::host_of(base).to_string();
    Ok(ServerInfo {
        name: if m.server.trim().is_empty() { host } else { m.server },
        address: base.to_string(),
        game_version: m.game_version,
        mods,
        manager: Some(ManagerSource { base: base.to_string(), mods: m.mods }),
    })
}

/// Délai total accordé à la recherche d'un serveur manager.
const DISCOVER_TIMEOUT: Duration = Duration::from_secs(12);

/// Adresses où chercher le serveur manager d'un hôte de jeu, par préférence : derrière un proxy
/// HTTPS, ou sur le port par défaut de fmm-server.
fn manager_candidates(host: &str) -> Vec<String> {
    let host = if host.contains(':') { format!("[{host}]") } else { host.to_string() };
    vec![format!("https://{host}"), format!("http://{host}:8080")]
}

/// Interroge les adresses en parallèle et garde la première, par ordre de préférence, où un serveur
/// manager répond. `None` : aucun manager ; `Some(Err)` : manager trouvé, mais sans partie en cours.
fn discover_manager(bases: Vec<String>) -> Option<Result<ServerInfo>> {
    let deadline = Instant::now() + DISCOVER_TIMEOUT;
    let pending: Vec<_> = bases
        .into_iter()
        .map(|base| {
            let (tx, rx) = mpsc::channel();
            std::thread::spawn(move || {
                let found = manager::fetch_manifest(&base).ok().map(|m| from_manifest(&base, m));
                let _ = tx.send(found);
            });
            rx
        })
        .collect();
    pending.into_iter().find_map(|rx| rx.recv_timeout(deadline.saturating_duration_since(Instant::now())).ok().flatten())
}

/// Ce que l'utilisateur a saisi : un ID de partie du matchmaking ou une adresse.
#[derive(Debug, PartialEq)]
pub enum Target {
    GameId(u64),
    Address(String, u16),
}

/// Analyse la saisie : « 1234567 », « https://factorio.com/game/view/1234567 »,
/// « serveur.fr », « serveur.fr:34200 », « 1.2.3.4:34197 », « [::1]:34197 ».
pub fn parse_target(input: &str) -> Result<Target> {
    let s = input.trim().trim_end_matches('/');
    if s.is_empty() {
        bail!("adresse vide");
    }
    let s = s.split_once("://").map(|(_, rest)| rest).unwrap_or(s);
    if let Some(id) = s.rsplit('/').next().filter(|_| s.contains('/')).and_then(|t| t.parse().ok()) {
        return Ok(Target::GameId(id));
    }
    if s.contains('/') {
        bail!("adresse non reconnue : {input}");
    }
    if let Ok(id) = s.parse::<u64>() {
        return Ok(Target::GameId(id));
    }
    if let Ok(sa) = s.parse::<SocketAddr>() {
        return Ok(Target::Address(sa.ip().to_string(), sa.port()));
    }
    if let Some(ip) = s.strip_prefix('[').and_then(|r| r.strip_suffix(']')) {
        return Ok(Target::Address(ip.to_string(), DEFAULT_PORT));
    }
    match s.rsplit_once(':') {
        Some((host, port)) if !host.contains(':') => {
            let port = port.parse().map_err(|_| anyhow!("port invalide : {port}"))?;
            Ok(Target::Address(host.to_string(), port))
        }
        _ => Ok(Target::Address(s.to_string(), DEFAULT_PORT)),
    }
}

#[derive(Deserialize)]
struct AppVersion {
    #[serde(default)]
    game_version: String,
}

#[derive(Deserialize)]
struct GameSummary {
    game_id: u64,
    #[serde(default)]
    host_address: String,
}

#[derive(Deserialize)]
struct ModRef {
    name: String,
    #[serde(default)]
    version: String,
}

#[derive(Deserialize)]
struct GameDetails {
    #[serde(default)]
    name: String,
    #[serde(default)]
    host_address: String,
    #[serde(default)]
    application_version: Option<AppVersion>,
    #[serde(default)]
    mods: Option<Vec<ModRef>>,
}

fn client() -> Result<reqwest::blocking::Client> {
    Ok(reqwest::blocking::Client::builder()
        .user_agent(concat!("FactorioModManager/", env!("CARGO_PKG_VERSION")))
        .timeout(Duration::from_secs(60))
        .build()?)
}

fn resolve(host: &str, port: u16) -> Result<Vec<SocketAddr>> {
    let addrs: Vec<SocketAddr> =
        (host, port).to_socket_addrs().with_context(|| format!("impossible de résoudre {host}"))?.collect();
    if addrs.is_empty() {
        bail!("impossible de résoudre {host}");
    }
    Ok(addrs)
}

/// Cherche une partie publique par adresse dans la liste du matchmaking (identifiants requis).
fn find_public(client: &reqwest::blocking::Client, addrs: &[SocketAddr], creds: &(String, String)) -> Result<Option<u64>> {
    let resp = client
        .get(format!("{MATCHMAKING}/get-games"))
        .query(&[("username", creds.0.as_str()), ("token", creds.1.as_str())])
        .send()
        .context("liste des parties publiques")?;
    if !resp.status().is_success() {
        bail!("le matchmaking a répondu {} (identifiants du portail invalides ?)", resp.status());
    }
    let games: Vec<GameSummary> = resp.json().context("liste des parties publiques")?;
    Ok(games
        .iter()
        .find(|g| g.host_address.parse::<SocketAddr>().is_ok_and(|a| addrs.contains(&a)))
        .map(|g| g.game_id))
}

fn details(client: &reqwest::blocking::Client, id: u64) -> Result<ServerInfo> {
    let resp = client.get(format!("{MATCHMAKING}/get-game-details/{id}")).send().context("détails de la partie")?;
    if resp.status() == reqwest::StatusCode::NOT_FOUND {
        bail!("partie {id} introuvable (serveur arrêté ?)");
    }
    if !resp.status().is_success() {
        bail!("le matchmaking a répondu {} pour la partie {id}", resp.status());
    }
    let d: GameDetails = resp.json().context("détails de la partie")?;
    let mods = d
        .mods
        .unwrap_or_default()
        .into_iter()
        .filter_map(|m| m.version.parse().ok().map(|v| (m.name, v)))
        .collect();
    Ok(ServerInfo {
        name: d.name,
        address: d.host_address,
        game_version: d.application_version.map(|a| a.game_version).filter(|v| !v.is_empty()),
        mods,
        manager: None,
    })
}

/// Mods du serveur désigné par `input` (ID de partie ou adresse).
///
/// Par adresse, le serveur est interrogé directement (fonctionne aussi pour les serveurs non listés) ;
/// en cas d'échec (jeu en démarrage, par exemple), on lit l'API publique du serveur manager du même
/// hôte s'il y en a un, puis on cherche la partie dans la liste publique du matchmaking.
///
/// `game` : version et build du jeu installé, annoncés au serveur (une version récente du protocole
/// reste probablement compatible avec les clients de la même version).
pub fn query(input: &str, creds: Option<&(String, String)>, game: Option<(Version, u32)>) -> Result<ServerInfo> {
    if manager::is_manager_input(input) {
        let base = if input.trim().to_ascii_lowercase().starts_with("fmm://") {
            manager::parse_join_url(input)?
        } else {
            manager::normalize_base(input)?
        };
        return query_manager(&base);
    }
    match parse_target(input)? {
        Target::GameId(id) => details(&client()?, id),
        Target::Address(host, port) => {
            let addrs = resolve(&host, port)?;
            let direct_err = match direct::query(&addrs, game.unwrap_or(direct::FALLBACK_VERSION)) {
                Ok(info) => return Ok(ServerInfo { address: format!("{host}:{port}"), ..info }),
                Err(e) => e,
            };
            let direct_err = match discover_manager(manager_candidates(&host)) {
                // L'adresse du jeu reste celle du modpack : l'UDP sera réessayé la prochaine fois.
                Some(Ok(info)) => return Ok(ServerInfo { address: format!("{host}:{port}"), ..info }),
                Some(Err(stopped)) => stopped,
                None => direct_err,
            };
            let Some(creds) = creds else {
                return Err(direct_err.context(format!("{host}:{port} n'a pas répondu")));
            };
            let client = client()?;
            match find_public(&client, &addrs, creds) {
                Ok(Some(id)) => details(&client, id),
                Ok(None) => Err(direct_err.context(format!("{host}:{port} n'a pas répondu et n'est pas dans la liste publique"))),
                Err(e) => Err(direct_err.context(format!("{host}:{port} n'a pas répondu ({e:#})"))),
            }
        }
    }
}

/// Interrogation directe d'un serveur via le protocole UDP du jeu (non documenté, rétro-ingénierie
/// sur Factorio 2.1) : on entame une connexion en annonçant zéro mod. Le serveur refuse la connexion
/// et joint à son refus sa liste de mods complète, comme pour la synchronisation des mods du jeu.
/// Aucune authentification n'est nécessaire et le serveur répond quelle que soit la version annoncée.
mod direct {
    use super::*;
    use std::collections::BTreeMap;
    use std::net::UdpSocket;

    const CONNECTION_REQUEST: u8 = 2;
    const CONNECTION_REQUEST_REPLY: u8 = 3;
    const CONNECTION_REQUEST_REPLY_CONFIRM: u8 = 4;
    const CONNECTION_ACCEPT_OR_DENY: u8 = 5;
    const TYPE_MASK: u8 = 0x1f;
    const FRAGMENTED: u8 = 0x40;
    const LAST_FRAGMENT: u8 = 0x80;
    const HAS_CONFIRM: u16 = 0x8000;
    /// Version annoncée si celle du jeu installé est inconnue (le serveur répond même si elle ne
    /// correspond pas à la sienne).
    pub const FALLBACK_VERSION: (Version, u32) = (Version(2, 1, 25), 88022);
    const ATTEMPTS: usize = 3;
    const TIMEOUT: Duration = Duration::from_secs(4);

    /// Lecteur des types du protocole (entiers « optimisés » : 1 octet, ou 0xFF suivi de la valeur).
    pub(super) struct Reader<'a> {
        pub b: &'a [u8],
        pub i: usize,
    }

    impl<'a> Reader<'a> {
        pub fn new(b: &'a [u8]) -> Self {
            Reader { b, i: 0 }
        }
        fn take(&mut self, n: usize) -> Result<&'a [u8]> {
            let s = self.b.get(self.i..self.i + n).ok_or_else(|| anyhow!("message tronqué"))?;
            self.i += n;
            Ok(s)
        }
        pub fn u8(&mut self) -> Result<u8> {
            Ok(self.take(1)?[0])
        }
        pub fn u16(&mut self) -> Result<u16> {
            Ok(u16::from_le_bytes(self.take(2)?.try_into()?))
        }
        pub fn u32(&mut self) -> Result<u32> {
            Ok(u32::from_le_bytes(self.take(4)?.try_into()?))
        }
        pub fn opt_u16(&mut self) -> Result<u16> {
            match self.u8()? {
                0xff => self.u16(),
                v => Ok(v as u16),
            }
        }
        pub fn opt_u32(&mut self) -> Result<u32> {
            match self.u8()? {
                0xff => self.u32(),
                v => Ok(v as u32),
            }
        }
        pub fn string(&mut self) -> Result<String> {
            let n = self.opt_u32()? as usize;
            Ok(String::from_utf8_lossy(self.take(n)?).into_owned())
        }
    }

    /// En-tête d'un paquet : type, numéro de fragment, dernier fragment, contenu.
    struct Packet<'a> {
        kind: u8,
        fragment: u16,
        last: bool,
        body: &'a [u8],
    }

    fn packet(b: &[u8]) -> Result<Packet<'_>> {
        let mut r = Reader::new(b);
        let flags = r.u8()?;
        let kind = flags & TYPE_MASK;
        if flags & FRAGMENTED == 0 {
            return Ok(Packet { kind, fragment: 0, last: true, body: &b[1..] });
        }
        let id = r.u16()?;
        let fragment = r.opt_u16()?;
        if id & HAS_CONFIRM != 0 {
            let n = r.u8()? as usize;
            r.take(4 * n)?;
        }
        Ok(Packet { kind, fragment, last: flags & LAST_FRAGMENT != 0, body: &b[r.i..] })
    }

    fn opt_string(out: &mut Vec<u8>, s: &str) {
        out.push(s.len() as u8);
        out.extend_from_slice(s.as_bytes());
    }

    /// Liste de mods : nombre puis (nom, version x.y.z, CRC). Doit commencer par « base ».
    pub(super) fn parse_mods(r: &mut Reader) -> Result<Vec<(String, Version)>> {
        let n = r.opt_u32()? as usize;
        if n == 0 || n > 10_000 {
            bail!("nombre de mods invalide");
        }
        let mut mods = Vec::with_capacity(n);
        for _ in 0..n {
            let name = r.string()?;
            let v = Version(r.opt_u16()? as u32, r.opt_u16()? as u32, r.opt_u16()? as u32);
            r.u32()?; // CRC
            if name.is_empty() || !name.chars().all(|c| c.is_ascii_alphanumeric() || "-_ ".contains(c)) {
                bail!("nom de mod invalide");
            }
            mods.push((name, v));
        }
        if mods[0].0 != "base" {
            bail!("liste de mods inattendue");
        }
        Ok(mods)
    }

    /// Repère la liste de mods dans le refus de connexion : sa position dépend des champs qui la
    /// précèdent (nom du serveur, joueurs…), on la cherche donc à partir de l'entrée « base ».
    pub(super) fn find_mods(msg: &[u8]) -> Result<Vec<(String, Version)>> {
        let needle = b"\x04base";
        let mut from = 0;
        while let Some(pos) = msg[from..].windows(needle.len()).position(|w| w == needle).map(|p| p + from) {
            for start in [pos.checked_sub(5), pos.checked_sub(1)].into_iter().flatten() {
                let mut r = Reader { b: msg, i: start };
                if let Ok(mods) = parse_mods(&mut r) {
                    return Ok(mods);
                }
            }
            from = pos + 1;
        }
        bail!("liste de mods absente de la réponse du serveur")
    }

    fn opt_u16(out: &mut Vec<u8>, v: u32) {
        let v = v.min(u16::MAX as u32) as u16;
        if v < 0xff {
            out.push(v as u8);
        } else {
            out.push(0xff);
            out.extend_from_slice(&v.to_le_bytes());
        }
    }

    fn attempt(sock: &UdpSocket, (version, build): (Version, u32)) -> Result<ServerInfo> {
        let client_id: u32 = rand_u32();
        let mut req = vec![CONNECTION_REQUEST, 0, 0];
        for part in [version.0, version.1, version.2] {
            opt_u16(&mut req, part);
        }
        req.extend_from_slice(&build.to_le_bytes());
        req.extend_from_slice(&client_id.to_le_bytes());
        sock.send(&req)?;

        let mut buf = [0u8; 2048];
        let deadline = Instant::now() + TIMEOUT;
        // Réponse : version du serveur, identifiants de la demande.
        let (game_version, server_id) = loop {
            if Instant::now() > deadline {
                bail!("pas de réponse du serveur");
            }
            let n = sock.recv(&mut buf).context("pas de réponse du serveur")?;
            let p = packet(&buf[..n])?;
            if p.kind != CONNECTION_REQUEST_REPLY {
                continue;
            }
            let mut r = Reader::new(p.body);
            let v = format!("{}.{}.{}", r.opt_u16()?, r.opt_u16()?, r.opt_u16()?);
            r.u32()?; // build
            if r.u32()? != client_id {
                continue;
            }
            break (v, r.u32()?);
        };

        // Confirmation : zéro mod, aucun paramètre de démarrage, sans authentification.
        let mut msg = Vec::new();
        msg.extend_from_slice(&client_id.to_le_bytes());
        msg.extend_from_slice(&server_id.to_le_bytes());
        msg.extend_from_slice(&rand_u32().to_le_bytes()); // identifiant d'instance
        opt_string(&mut msg, "FactorioModManager");
        opt_string(&mut msg, ""); // mot de passe
        opt_string(&mut msg, ""); // clé de vérification
        opt_string(&mut msg, ""); // horodatage de la clé
        msg.extend_from_slice(&[0; 8]); // sommes de contrôle
        msg.push(0); // mods
        msg.extend_from_slice(&[5, 0, 0, 0, 0, 0]); // paramètres : dictionnaire vide
        let mut pkt = vec![CONNECTION_REQUEST_REPLY_CONFIRM | FRAGMENTED | LAST_FRAGMENT, 2, 0, 0];
        pkt.extend_from_slice(&msg);
        sock.send(&pkt)?;

        // Refus (ou acceptation) fragmenté contenant les mods du serveur.
        let mut frags: BTreeMap<u16, Vec<u8>> = BTreeMap::new();
        let mut last: Option<u16> = None;
        while last.is_none_or(|l| frags.len() < l as usize + 1) {
            if Instant::now() > deadline {
                bail!("réponse du serveur incomplète ({} fragment(s) reçu(s))", frags.len());
            }
            let n = sock.recv(&mut buf).context("réponse du serveur incomplète")?;
            let p = packet(&buf[..n])?;
            if p.kind != CONNECTION_ACCEPT_OR_DENY {
                continue;
            }
            frags.insert(p.fragment, p.body.to_vec());
            if p.last {
                last = Some(p.fragment);
            }
        }
        let data: Vec<u8> = frags.into_values().flatten().collect();
        let mut r = Reader::new(&data);
        if r.u32()? != client_id {
            bail!("réponse inattendue du serveur");
        }
        r.u8()?;
        let name = r.string().ok().filter(|n| !n.chars().any(char::is_control)).unwrap_or_default();
        let mods = find_mods(&data)?;
        Ok(ServerInfo { name, address: sock.peer_addr()?.to_string(), game_version: Some(game_version), mods, manager: None })
    }

    fn rand_u32() -> u32 {
        use std::hash::{BuildHasher, Hasher};
        let mut h = std::collections::hash_map::RandomState::new().build_hasher();
        h.write_u128(std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_nanos());
        h.finish() as u32
    }

    pub fn query(addrs: &[SocketAddr], game: (Version, u32)) -> Result<ServerInfo> {
        let mut last_err = anyhow!("aucune adresse");
        for addr in addrs {
            let bind = if addr.is_ipv4() { "0.0.0.0:0" } else { "[::]:0" };
            let sock = UdpSocket::bind(bind)?;
            sock.connect(addr)?;
            sock.set_read_timeout(Some(Duration::from_millis(1500)))?;
            for _ in 0..ATTEMPTS {
                match attempt(&sock, game) {
                    Ok(info) => return Ok(info),
                    Err(e) => last_err = e,
                }
            }
        }
        Err(last_err)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_targets() {
        assert_eq!(parse_target("1961675").unwrap(), Target::GameId(1961675));
        assert_eq!(parse_target("https://factorio.com/game/view/42/").unwrap(), Target::GameId(42));
        assert_eq!(parse_target("serveur.fr").unwrap(), Target::Address("serveur.fr".into(), DEFAULT_PORT));
        assert_eq!(parse_target(" serveur.fr:34200 ").unwrap(), Target::Address("serveur.fr".into(), 34200));
        assert_eq!(parse_target("1.2.3.4:5").unwrap(), Target::Address("1.2.3.4".into(), 5));
        assert_eq!(parse_target("[::1]:34197").unwrap(), Target::Address("::1".into(), 34197));
        assert_eq!(parse_target("[::1]").unwrap(), Target::Address("::1".into(), DEFAULT_PORT));
        assert!(parse_target("serveur.fr:abc").is_err());
        assert!(parse_target("").is_err());
    }

    #[test]
    fn manager_addresses() {
        assert_eq!(manager_candidates("serveur.fr"), ["https://serveur.fr", "http://serveur.fr:8080"]);
        assert_eq!(manager_candidates("::1"), ["https://[::1]", "http://[::1]:8080"]);
    }

    /// Petit serveur HTTP local qui donne toujours la même réponse ; renvoie son adresse de base.
    fn http_stub(status: &'static str, body: &'static str) -> String {
        use std::io::{Read, Write};
        let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://{}", l.local_addr().unwrap());
        std::thread::spawn(move || {
            for mut s in l.incoming().flatten() {
                let _ = s.read(&mut [0u8; 4096]);
                let _ = write!(s, "HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
            }
        });
        base
    }

    #[test]
    fn discovers_manager() {
        let other = http_stub("404 Not Found", "<html>");
        let site = http_stub("200 OK", "<html>");
        let stopped = http_stub("200 OK", r#"{"running":false,"server":"x"}"#);
        let up = http_stub(
            "200 OK",
            r#"{"running":true,"server":"Test","game_version":"2.1.28","builtins":[{"name":"base","enabled":true}],
                "mods":[{"name":"a","version":"1.2.3","sha1":"0123456789abcdef0123456789abcdef01234567","size":1,"url":null}]}"#,
        );
        assert!(discover_manager(vec![other.clone(), site.clone()]).is_none());
        let info = discover_manager(vec![other, site, up.clone()]).unwrap().unwrap();
        assert_eq!(info.manager.unwrap().base, up);
        assert_eq!(info.mods, vec![("base".into(), Version(2, 1, 28)), ("a".into(), Version(1, 2, 3))]);
        let err = discover_manager(vec![stopped]).unwrap().unwrap_err();
        assert!(err.to_string().contains("aucune partie en cours"));
    }

    #[test]
    fn finds_mods_in_deny_message() {
        let mut msg = vec![1, 2, 3, 4, 8, 3, b'a', b'b', b'c', 0x20, 0xff, 0, 0];
        msg.extend_from_slice(&[0xff, 2, 0, 0, 0]);
        msg.extend_from_slice(b"base");
        msg.extend_from_slice(&[2, 1, 25, 1, 2, 3, 4]);
        msg.extend_from_slice(b"My_mod-name");
        msg.extend_from_slice(&[0xff, 0xea, 0x07, 11, 1, 0, 0, 0, 0]);
        msg.extend_from_slice(&[5, 0, 0, 0, 0, 0]);
        let mods = direct::find_mods(&msg).unwrap();
        assert_eq!(mods, vec![("base".into(), Version(2, 1, 25)), ("My_mod-name".into(), Version(2026, 11, 1))]);
        assert!(direct::find_mods(b"base").is_err());
    }
}

#[cfg(test)]
mod live_manager {
    /// `FMM_MANAGER=http://localhost:18080 cargo test -p factorio-mod-manager -- --ignored live_manager`
    /// (fmm-server local avec une partie lancée) : lit le modpack public et télécharge les zips servis.
    #[test]
    #[ignore]
    fn live_manager() {
        let base = std::env::var("FMM_MANAGER").unwrap_or_else(|_| "http://localhost:18080".into());
        let link = format!("fmm://join?v=1&url={}", crate::portal::urlencode(&base));
        let info = super::query(&link, None, None).unwrap();
        let src = info.manager.clone().unwrap();
        println!("{} @ {} ({:?}) : {} mods", info.name, info.address, info.game_version, info.mods.len());
        let dir = std::env::temp_dir().join(format!("fmm-live-manager-{}", std::process::id()));
        let store = fmm_core::store::Store::new(dir.join("store"), dir.join("icons")).unwrap();
        for m in src.mods.iter().filter(|m| m.url.is_some()) {
            let zip = fmm_core::manager::download(&src.base, m, &dir.join("dl"), |_, _| {}).unwrap();
            let added = store.add_file(&zip, fmm_core::store::AddMode::Move).unwrap();
            assert_eq!(fmm_core::manager::sha1_file(&added.path).unwrap(), m.sha1);
            println!("  {} {} : téléchargé, SHA-1 vérifié", m.name, m.version);
        }
        let _ = std::fs::remove_dir_all(&dir);
    }
}

#[cfg(test)]
mod live {
    /// Jeu muet (port UDP sans serveur, comme pendant un démarrage) : la liste vient de l'API publique
    /// du serveur manager du même hôte. `cargo test -- --ignored live_starting` (réseau).
    #[test]
    #[ignore]
    fn live_starting() {
        let host = std::env::var("FMM_SERVER").unwrap_or_else(|_| "factorio.ftnl.fr".into());
        let target = format!("{host}:34999");
        let info = super::query(&target, None, None).unwrap();
        println!("{} @ {} ({:?}) : {} mods", info.name, info.address, info.game_version, info.mods.len());
        assert_eq!(info.address, target);
        assert!(info.manager.is_some() && !info.mods.is_empty());
    }

    /// `cargo test -- --ignored live_query` (réseau + identifiants du portail).
    #[test]
    #[ignore]
    fn live_query() {
        let dir = crate::factorio::default_user_dir().unwrap();
        let creds = crate::factorio::read_credentials(&dir);
        let target = std::env::var("FMM_SERVER").unwrap_or_else(|_| "factorio.ftnl.fr".into());
        let addrs = match super::parse_target(&target).unwrap() {
            super::Target::Address(h, p) => super::resolve(&h, p).unwrap(),
            super::Target::GameId(_) => panic!("adresse attendue"),
        };
        let direct = super::direct::query(&addrs, super::direct::FALLBACK_VERSION).unwrap();
        println!("UDP : {} ({:?}) : {} mods", direct.name, direct.game_version, direct.mods.len());
        let info = super::query(&target, creds.as_ref(), None).unwrap();
        assert_eq!(info.mods, direct.mods);
        println!("{} @ {} ({:?}) : {} mods", info.name, info.address, info.game_version, info.mods.len());
        for (n, v) in info.mods.iter().take(10) {
            println!("  {n} {v}");
        }
        assert!(!info.mods.is_empty());
    }
}
