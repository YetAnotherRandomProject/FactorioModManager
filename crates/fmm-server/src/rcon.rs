//! Client RCON (protocole Source) minimal. Le spike a vérifié que Factorio répond en un seul
//! paquet, même pour de longues sorties.

use anyhow::{Result, bail};
use std::time::Duration;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;

const AUTH: i32 = 3;
const EXEC: i32 = 2;
const MAX_PACKET: usize = 8 << 20;

async fn send(s: &mut TcpStream, id: i32, kind: i32, body: &str) -> Result<()> {
    let len = 4 + 4 + body.len() + 2;
    let mut buf = Vec::with_capacity(len + 4);
    buf.extend_from_slice(&(len as i32).to_le_bytes());
    buf.extend_from_slice(&id.to_le_bytes());
    buf.extend_from_slice(&kind.to_le_bytes());
    buf.extend_from_slice(body.as_bytes());
    buf.extend_from_slice(&[0, 0]);
    s.write_all(&buf).await?;
    Ok(())
}

async fn recv(s: &mut TcpStream) -> Result<(i32, String)> {
    let len = s.read_i32_le().await? as usize;
    if !(10..=MAX_PACKET).contains(&len) {
        bail!("paquet RCON invalide ({len} octets)");
    }
    let mut buf = vec![0u8; len];
    s.read_exact(&mut buf).await?;
    let id = i32::from_le_bytes([buf[0], buf[1], buf[2], buf[3]]);
    let body = String::from_utf8_lossy(&buf[8..len - 2]).to_string();
    Ok((id, body))
}

/// Envoie une commande et renvoie la réponse.
pub async fn exec(port: u16, password: &str, command: &str) -> Result<String> {
    let run = async {
        let mut s = TcpStream::connect(("127.0.0.1", port)).await?;
        send(&mut s, 1, AUTH, password).await?;
        // Le serveur peut envoyer une réponse vide avant le résultat d'authentification.
        loop {
            let (id, _) = recv(&mut s).await?;
            if id == -1 {
                bail!("authentification RCON refusée");
            }
            if id == 1 {
                break;
            }
        }
        send(&mut s, 2, EXEC, command).await?;
        loop {
            let (id, body) = recv(&mut s).await?;
            if id == 2 {
                return Ok(body);
            }
        }
    };
    tokio::time::timeout(Duration::from_secs(30), run).await.unwrap_or_else(|_| bail!("RCON : pas de réponse"))
}
