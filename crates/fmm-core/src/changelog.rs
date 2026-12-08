//! Mise en forme des changelogs (format Factorio) : versions, catégories, entrées, et
//! repérage des changements qui méritent l'attention avant de mettre à jour une partie.

use crate::version::Version;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind {
    /// Texte hors de toute version (message, remarque).
    Note,
    /// « Version: x.y.z ».
    Version,
    Category,
    ImportantCategory,
    Entry,
    ImportantEntry,
}

#[derive(Clone, Debug)]
pub struct Line {
    pub text: String,
    pub kind: Kind,
    /// Version dont fait partie la ligne.
    pub version: Option<Version>,
}

/// Catégories signalées en entier (noms libres en plus des catégories standard).
const IMPORTANT_CATEGORIES: &[&str] =
    &["breaking", "migration", "incompatib", "important", "warning", "balanc", "removed", "removal", "save"];

/// Mots qui signalent une entrée importante, quelle que soit sa catégorie.
const IMPORTANT_WORDS: &[&str] = &[
    "breaking",
    "migrat",
    "incompatib",
    "no longer",
    "new game",
    "new save",
    "existing save",
    "old save",
    "savegame",
    "save game",
    "deprecated",
    "obsolete",
    "renamed",
    "removed",
    "nouvelle partie",
    "sauvegarde",
    "supprimé",
    "renommé",
];

fn has_any(text: &str, words: &[&str]) -> bool {
    let t = text.to_lowercase();
    words.iter().any(|w| t.contains(w))
}

/// Découpe un changelog en lignes typées (les lignes « Date: » et les séparateurs sont omis).
pub fn lines(text: &str) -> Vec<Line> {
    let mut out: Vec<Line> = Vec::new();
    let mut version: Option<Version> = None;
    let mut cat_important = false;
    let mut entry_important = false;
    for raw in text.lines() {
        let line = raw.trim_end();
        let t = line.trim();
        if t.is_empty() || (t.chars().all(|c| c == '-') && t.len() >= 3) || t.starts_with("Date:") {
            continue;
        }
        if let Some(v) = t.strip_prefix("Version:") {
            version = v.trim().parse().ok();
            cat_important = false;
            entry_important = false;
            out.push(Line { text: t.to_string(), kind: Kind::Version, version });
            continue;
        }
        if version.is_none() {
            out.push(Line { text: t.to_string(), kind: Kind::Note, version: None });
            continue;
        }
        let indent = line.len() - line.trim_start().len();
        let kind = if t.ends_with(':') && !t.starts_with('-') && indent <= 2 {
            cat_important = has_any(t, IMPORTANT_CATEGORIES);
            entry_important = false;
            if cat_important { Kind::ImportantCategory } else { Kind::Category }
        } else {
            if t.starts_with('-') {
                entry_important = cat_important || has_any(t, IMPORTANT_WORDS);
            } else {
                // Suite d'une entrée sur plusieurs lignes.
                entry_important |= has_any(t, IMPORTANT_WORDS);
            }
            if entry_important { Kind::ImportantEntry } else { Kind::Entry }
        };
        let text = if matches!(kind, Kind::Entry | Kind::ImportantEntry) { format!("    {t}") } else { t.to_string() };
        out.push(Line { text, kind, version });
    }
    out
}

pub fn has_important(lines: &[Line]) -> bool {
    lines.iter().any(|l| matches!(l.kind, Kind::ImportantCategory | Kind::ImportantEntry))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classifies_lines() {
        let text = "---------------------------------------------------------------------------------------------------
Version: 2.0.0
Date: 2026-11-01
  Breaking changes:
    - Les recettes ont changé
  Bugfixes:
    - Correction d'un plantage
    - Removed the old furnace, existing saves are migrated
      automatically on load
  Features:
    - Nouveau bâtiment
";
        let l = lines(text);
        let kinds: Vec<Kind> = l.iter().map(|x| x.kind).collect();
        assert_eq!(
            kinds,
            vec![
                Kind::Version,
                Kind::ImportantCategory,
                Kind::ImportantEntry,
                Kind::Category,
                Kind::Entry,
                Kind::ImportantEntry,
                Kind::ImportantEntry,
                Kind::Category,
                Kind::Entry,
            ]
        );
        assert_eq!(l[0].version, Some(Version(2, 0, 0)));
        assert!(has_important(&l));
    }
}
