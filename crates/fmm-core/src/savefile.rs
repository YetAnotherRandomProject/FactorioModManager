//! Lecture des mods d'une sauvegarde Factorio (en-tête de `level.dat0`, à défaut `level-init.dat`).
//!
//! L'en-tête commence par la version du jeu (4 × u16), puis des champs qui changent selon
//! les versions, puis la liste des mods : nombre, puis pour chacun nom, version et CRC.
//! Plutôt que de décoder chaque champ intermédiaire, on cherche la liste des mods : elle
//! contient toujours `base` (en tête depuis 1.1, triée par nom avant) et doit se relire
//! entièrement sans erreur.

use anyhow::{Context, Result, anyhow};
use std::fs;
use std::io::Read;
use std::path::Path;

use crate::version::Version;

#[derive(Debug, Clone)]
pub struct SaveMods {
    /// Version du jeu qui a écrit la sauvegarde (ex. "2.0.43").
    pub game_version: String,
    /// Mods de la partie, mods intégrés compris (base, DLC).
    pub mods: Vec<(String, Version)>,
    /// CRC de chaque mod, dans l'ordre de `mods` (calculé par le jeu sur settings*.lua et data*.lua).
    pub crcs: Vec<u32>,
}

/// Octets lus au maximum : la liste des mods tient largement dedans.
const HEADER_MAX: usize = 1 << 20;

pub fn read(path: &Path) -> Result<SaveMods> {
    let file = fs::File::open(path).with_context(|| format!("ouverture de {}", path.display()))?;
    let mut zip = zip::ZipArchive::new(file).with_context(|| format!("{} n'est pas une sauvegarde (zip invalide)", path.display()))?;
    let pick = |suffix: &str, zip: &zip::ZipArchive<fs::File>| {
        zip.file_names()
            .filter(|n| n.ends_with(suffix) && n.matches('/').count() <= 1)
            .min_by_key(|n| n.len())
            .map(|s| s.to_string())
    };
    // level.dat0 reflète la dernière sauvegarde ; level-init.dat garde l'état de la création
    // (mods d'origine) et peut être périmé : il ne sert qu'en dernier recours.
    let entry = pick("/level.dat0", &zip)
        .or_else(|| pick("/level-init.dat", &zip))
        .or_else(|| pick("/level.dat", &zip))
        .ok_or_else(|| anyhow!("{} ne ressemble pas à une sauvegarde Factorio", path.display()))?;
    let mut raw = Vec::new();
    zip.by_name(&entry)?.take(HEADER_MAX as u64 * 4).read_to_end(&mut raw)?;
    parse(&inflate(raw))
}

/// Les fichiers `level.dat*` sont compressés en zlib depuis Factorio 1.1 ; `level-init.dat` non.
fn inflate(mut raw: Vec<u8>) -> Vec<u8> {
    if raw.first() == Some(&0x78) {
        let mut out = Vec::new();
        let mut dec = flate2::read::ZlibDecoder::new(&raw[..]).take(HEADER_MAX as u64);
        if dec.read_to_end(&mut out).is_ok() || !out.is_empty() {
            return out;
        }
    }
    raw.truncate(HEADER_MAX);
    raw
}

pub fn parse(data: &[u8]) -> Result<SaveMods> {
    if data.len() < 8 {
        return Err(anyhow!("en-tête de sauvegarde trop court"));
    }
    let u16_at = |i: usize| u16::from_le_bytes([data[i], data[i + 1]]);
    let game_version = format!("{}.{}.{}", u16_at(0), u16_at(2), u16_at(4));
    // Premier emplacement d'où se relit une liste de mods complète contenant `base`.
    let search_end = data.len().min(64 * 1024);
    for at in 8..search_end {
        if let Some((mods, crcs)) = read_mod_list(data, at) {
            return Ok(SaveMods { game_version, mods, crcs });
        }
    }
    Err(anyhow!("liste des mods introuvable dans la sauvegarde (format non reconnu)"))
}

fn read_mod_list(data: &[u8], at: usize) -> Option<(Vec<(String, Version)>, Vec<u32>)> {
    let mut r = Reader { data, pos: at };
    let count = r.opt_u32()? as usize;
    if count == 0 || count > 10_000 {
        return None;
    }
    let mut mods = Vec::with_capacity(count);
    let mut crcs = Vec::with_capacity(count);
    for _ in 0..count {
        let name = r.string()?;
        let valid = !name.is_empty()
            && name.len() <= 100
            && name.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | ' ' | '.'));
        if !valid {
            return None;
        }
        let v = Version(r.opt_u16()? as u32, r.opt_u16()? as u32, r.opt_u16()? as u32);
        let crc = r.take(4).map(|b| u32::from_le_bytes([b[0], b[1], b[2], b[3]]))?;
        mods.push((name, v));
        crcs.push(crc);
    }
    mods.iter().any(|(n, _)| n == "base").then_some((mods, crcs))
}

struct Reader<'a> {
    data: &'a [u8],
    pos: usize,
}

impl Reader<'_> {
    fn take(&mut self, n: usize) -> Option<&[u8]> {
        let s = self.data.get(self.pos..self.pos + n)?;
        self.pos += n;
        Some(s)
    }
    fn u8(&mut self) -> Option<u8> {
        self.take(1).map(|b| b[0])
    }
    fn opt_u16(&mut self) -> Option<u16> {
        match self.u8()? {
            0xFF => self.take(2).map(|b| u16::from_le_bytes([b[0], b[1]])),
            b => Some(b as u16),
        }
    }
    fn opt_u32(&mut self) -> Option<u32> {
        match self.u8()? {
            0xFF => self.take(4).map(|b| u32::from_le_bytes([b[0], b[1], b[2], b[3]])),
            b => Some(b as u32),
        }
    }
    fn string(&mut self) -> Option<String> {
        let n = self.opt_u32()? as usize;
        self.take(n).and_then(|b| std::str::from_utf8(b).ok()).map(str::to_string)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(out: &mut Vec<u8>, name: &str, v: (u8, u8, u8)) {
        out.push(name.len() as u8);
        out.extend_from_slice(name.as_bytes());
        out.extend_from_slice(&[v.0, v.1, v.2, 1, 2, 3, 4]);
    }

    #[test]
    fn parses_2_0_header() {
        // En-tête réel de Factorio 2.0.43, raccourci à trois mods.
        let mut d: Vec<u8> = vec![2, 0, 0, 0, 43, 0, 3, 0, 0, 0, 8];
        d.extend_from_slice(b"freeplay\x04base\x01\x00\x00\x00\x00\x00\x00\x01\x02\x00+\xf3@\x01\x00\x01\x00\x00\xa0\x00");
        d.push(3);
        entry(&mut d, "base", (2, 0, 43));
        entry(&mut d, "belt-visualizer", (2, 0, 2));
        entry(&mut d, "space-age", (2, 0, 43));
        d.extend_from_slice(&[0xde, 0xad]);
        let s = parse(&d).unwrap();
        assert_eq!(s.game_version, "2.0.43");
        assert_eq!(s.mods.len(), 3);
        assert_eq!(s.mods[1], ("belt-visualizer".to_string(), Version(2, 0, 2)));
    }

    #[test]
    fn parses_old_sorted_header() {
        // Anciennes versions : mods triés par nom, `base` au milieu.
        let mut d: Vec<u8> = vec![1, 0, 1, 0, 57, 0, 1, 0, 0, 0, 8];
        d.extend_from_slice(b"freeplay\x04base\x01\x00\x00\x00\x00\x00\x00\x01\x01\x019\xe6\xe8\x01");
        d.push(3);
        entry(&mut d, "AutoDeconstruct", (0, 3, 1));
        entry(&mut d, "base", (1, 1, 57));
        entry(&mut d, "WideChests", (1, 0, 2));
        let s = parse(&d).unwrap();
        assert_eq!(s.game_version, "1.1.57");
        assert_eq!(s.mods.len(), 3);
        assert_eq!(s.mods[2].0, "WideChests");
    }

    fn fixture(rel: &str) -> std::path::PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../tools/spike/fixtures/saves").join(rel)
    }

    /// Saves créées par le spike avec un vrai headless : level-init.dat garde fmm-spike-plain
    /// 1.0.0, level.dat0 (dernière sauvegarde) a 1.1.0.
    #[test]
    fn reads_level_dat0_not_stale_level_init() {
        for v in ["2.0.77", "2.1.25"] {
            let s = read(&fixture(&format!("{v}/save-stale-level-init.zip"))).unwrap();
            assert_eq!(s.game_version, v);
            let plain = s.mods.iter().find(|(n, _)| n == "fmm-spike-plain").unwrap();
            assert_eq!(plain.1, Version(1, 1, 0), "{v}");
            assert_eq!(s.crcs.len(), s.mods.len());
        }
    }

    #[test]
    fn reads_crcs() {
        let s = read(&fixture("2.1.25/save-custom-sa.zip")).unwrap();
        let crc = |name: &str| s.crcs[s.mods.iter().position(|(n, _)| n == name).unwrap()];
        // Valeurs relevées sur les lignes « Checksum of » du headless 2.1.25.
        assert_eq!(crc("fmm-spike-settings"), 610067999);
        assert_eq!(crc("fmm-spike-dep"), 4029908934);
        assert!(s.mods.iter().any(|(n, _)| n == "space-age"));
    }

    /// Lit une vraie sauvegarde : `FMM_TEST_SAVE=chemin cargo test -- --ignored real_save`.
    #[test]
    #[ignore]
    fn real_save() {
        let path = std::env::var("FMM_TEST_SAVE").expect("FMM_TEST_SAVE");
        let s = read(Path::new(&path)).unwrap();
        println!("Factorio {} : {} mods", s.game_version, s.mods.len());
        for (n, v) in &s.mods {
            println!("  {n} {v}");
        }
        assert!(s.mods.iter().any(|(n, _)| n == "base"));
    }
}
