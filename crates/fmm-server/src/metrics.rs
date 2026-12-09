//! Historique des ressources pour les graphiques 24 h / 7 jours : un échantillon par minute
//! (CPU de l'hôte et du jeu, RAM du jeu, joueurs, disque libre), 7 jours gardés dans
//! `metrics.json` pour survivre aux redémarrages.

use serde::{Deserialize, Serialize};
use std::collections::VecDeque;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::Duration;

use crate::game;
use crate::state::{App, now};

const KEEP_S: u64 = 7 * 24 * 3600;
const STEP_S: u64 = 60;

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
pub struct Sample {
    pub at: u64,
    /// CPU de l'hôte (%).
    pub cpu: f32,
    /// CPU du jeu (% de l'hôte).
    pub cpu_game: f32,
    pub ram: u64,
    pub players: u32,
    pub disk_free: u64,
}

static HISTORY: Mutex<VecDeque<Sample>> = Mutex::new(VecDeque::new());

fn file(app: &App) -> PathBuf {
    app.cfg.data.join("metrics.json")
}

/// Temps CPU cumulé de l'hôte (total, inactif), en ticks, lu dans /proc/stat.
fn host_cpu() -> Option<(u64, u64)> {
    let stat = std::fs::read_to_string("/proc/stat").ok()?;
    let f: Vec<u64> = stat.lines().next()?.split_whitespace().skip(1).filter_map(|v| v.parse().ok()).collect();
    let idle = f.get(3)? + f.get(4).unwrap_or(&0);
    Some((f.iter().take(8).sum(), idle))
}

fn disk_free(path: &std::path::Path) -> u64 {
    use std::os::unix::ffi::OsStrExt;
    let Ok(c) = std::ffi::CString::new(path.as_os_str().as_bytes()) else { return 0 };
    let mut s: libc::statvfs = unsafe { std::mem::zeroed() };
    if unsafe { libc::statvfs(c.as_ptr(), &mut s) } != 0 {
        return 0;
    }
    s.f_bavail as u64 * s.f_frsize as u64
}

pub fn spawn(app: App) {
    if let Ok(b) = std::fs::read(file(&app))
        && let Ok(v) = serde_json::from_slice::<Vec<Sample>>(&b)
    {
        let cut = now().saturating_sub(KEEP_S);
        HISTORY.lock().unwrap().extend(v.into_iter().filter(|s| s.at >= cut));
    }
    tokio::spawn(async move {
        let mut tick = tokio::time::interval(Duration::from_secs(STEP_S));
        let mut prev_host = host_cpu();
        let mut prev_game: Option<(u32, f64)> = None;
        let mut n = 0u32;
        loop {
            tick.tick().await;
            let host = host_cpu();
            let cpu = match (prev_host, host) {
                (Some((t0, i0)), Some((t1, i1))) if t1 > t0 => 100.0 * (1.0 - (i1 - i0) as f32 / (t1 - t0) as f32),
                _ => 0.0,
            };
            prev_host = host;
            let (_, cores) = game::host_stats();
            let stats = game::pid(&app).and_then(|pid| game::proc_stats(pid).map(|s| (pid, s)));
            let cpu_game = match (prev_game, &stats) {
                (Some((p0, c0)), Some((p1, (c1, _)))) if p0 == *p1 && *c1 >= c0 => {
                    ((c1 - c0) / STEP_S as f64 / cores.max(1) as f64 * 100.0) as f32
                }
                _ => 0.0,
            };
            prev_game = stats.as_ref().map(|(pid, (c, _))| (*pid, *c));
            let sample = Sample {
                at: now(),
                cpu: cpu.clamp(0.0, 100.0),
                cpu_game: cpu_game.clamp(0.0, 100.0),
                ram: stats.map(|(_, (_, rss))| rss).unwrap_or(0),
                players: app.game.state().players.len() as u32,
                disk_free: disk_free(&app.cfg.data),
            };
            let snapshot = {
                let mut h = HISTORY.lock().unwrap();
                h.push_back(sample);
                let cut = now().saturating_sub(KEEP_S);
                while h.front().is_some_and(|s| s.at < cut) {
                    h.pop_front();
                }
                n += 1;
                (n % 10 == 0).then(|| h.iter().cloned().collect::<Vec<_>>())
            };
            if let Some(all) = snapshot {
                let path = file(&app);
                let tmp = path.with_extension("json.tmp");
                if let Err(e) = serde_json::to_vec(&all)
                    .map_err(anyhow::Error::from)
                    .and_then(|b| Ok(std::fs::write(&tmp, b)?))
                    .and_then(|_| Ok(std::fs::rename(&tmp, &path)?))
                {
                    tracing::warn!("écriture de metrics.json : {e:#}");
                }
            }
        }
    });
}

/// Moyennes par tranche : 24 h par 5 min, 7 jours par 30 min. Les tranches sans mesure sont omises.
pub fn history(range: &str) -> Vec<Sample> {
    let (span, bucket) = if range == "week" { (KEEP_S, 1800) } else { (24 * 3600, 300) };
    let samples: Vec<Sample> = HISTORY.lock().unwrap().iter().cloned().collect();
    aggregate(&samples, now().saturating_sub(span), bucket)
}

fn aggregate(samples: &[Sample], from: u64, bucket: u64) -> Vec<Sample> {
    let mut out: Vec<(Sample, u32)> = Vec::new();
    for s in samples.iter().filter(|s| s.at >= from) {
        let start = s.at - s.at % bucket;
        match out.last_mut() {
            Some((acc, k)) if acc.at == start => {
                acc.cpu += s.cpu;
                acc.cpu_game += s.cpu_game;
                acc.ram += s.ram;
                acc.players = acc.players.max(s.players);
                acc.disk_free = s.disk_free;
                *k += 1;
            }
            _ => out.push((Sample { at: start, ..s.clone() }, 1)),
        }
    }
    out.into_iter()
        .map(|(mut s, k)| {
            s.cpu /= k as f32;
            s.cpu_game /= k as f32;
            s.ram /= k as u64;
            s
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn aggregates_by_bucket() {
        let s = |at, cpu: f32, players| Sample { at, cpu, cpu_game: cpu / 2.0, ram: 100, players, disk_free: at };
        let out = aggregate(&[s(1000, 10.0, 1), s(1100, 30.0, 3), s(1300, 50.0, 0), s(2000, 1.0, 0)], 1050, 300);
        // 1000 est avant le début ; 1100 seul dans [900, 1200) ; 1300 dans [1200, 1500) ; 2000 dans [1800, 2100).
        assert_eq!(out.len(), 3);
        assert_eq!((out[0].at, out[0].cpu, out[0].players), (900, 30.0, 3));
        assert_eq!((out[1].at, out[1].cpu), (1200, 50.0));
        let out = aggregate(&[s(1200, 10.0, 1), s(1260, 30.0, 4)], 0, 300);
        assert_eq!(out.len(), 1);
        assert_eq!((out[0].cpu, out[0].cpu_game, out[0].players, out[0].disk_free), (20.0, 10.0, 4, 1260));
    }
}
