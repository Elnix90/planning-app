//! Rules: what to propose, what to hide. Mirrors `planning/settings.py` and `logic.classify`.

use chrono::{DateTime, Datelike, FixedOffset, Timelike};
use serde::{Deserialize, Serialize};
use unicode_normalization::char::is_combining_mark;
use unicode_normalization::UnicodeNormalization;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    pub always: Vec<String>,
    pub people: Vec<String>,
    pub never: Vec<String>,
    pub no_weekends: bool,
    pub earliest_hour: u32,
    pub latest_hour: u32,
    pub max_optional_per_day: usize,
    pub avoid_overlaps: bool,
    pub alert_days: i64,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            always: vec!["kick-off".into(), "bootcamp".into()],
            people: vec![],
            never: vec!["soutien".into()],
            no_weekends: true,
            earliest_hour: 9,
            latest_hour: 24,
            max_optional_per_day: 2,
            avoid_overlaps: true,
            alert_days: 7,
        }
    }
}

/// Lowercase, no accents, single spaces: 'Potapova' matches 'POTAPOVA' and 'Anastásija'.
pub fn fold(text: &str) -> String {
    let plain: String = text.nfkd().filter(|c| !is_combining_mark(*c)).collect();
    plain.to_lowercase().split_whitespace().collect::<Vec<_>>().join(" ")
}

fn found(title: &str, words: &[String]) -> Vec<String> {
    let title = fold(title);
    words
        .iter()
        .filter(|w| !w.trim().is_empty() && title.contains(&fold(w)))
        .cloned()
        .collect()
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Classification {
    pub hidden: bool,
    pub reason: String,
    pub recommended: bool,
    pub people: Vec<String>,
}

pub fn classify(title: &str, start: DateTime<FixedOffset>, s: &Settings) -> Classification {
    let hidden = |reason: &str| Classification {
        hidden: true,
        reason: reason.into(),
        recommended: false,
        people: vec![],
    };
    if !found(title, &s.never).is_empty() {
        return hidden("Mot-clé exclu");
    }
    if s.no_weekends && start.weekday().num_days_from_monday() >= 5 {
        return hidden("Week-end");
    }
    let hour = start.hour();
    if hour < s.earliest_hour || hour >= s.latest_hour {
        return hidden("Hors plage horaire");
    }
    let people = found(title, &s.people);
    let recommended = !found(title, &s.always).is_empty() || !people.is_empty();
    Classification {
        hidden: false,
        reason: String::new(),
        recommended,
        people,
    }
}

/// The rules file the /planning agent reads, generated from the settings.
pub const GENERATED_MARK: &str = "<!-- Généré par l'app Planning : modifie les règles depuis l'app. -->";

fn keywords(words: &[String]) -> String {
    if words.is_empty() {
        "aucun".into()
    } else {
        words.join(", ")
    }
}

pub fn render_rules_md(s: &Settings) -> String {
    let mut lines: Vec<String> = vec![
        "# Mes règles d'inscription".into(),
        "".into(),
        GENERATED_MARK.into(),
        "".into(),
        "Écris en langage clair ce que l'agent doit faire. Il lit ce fichier à chaque /planning.".into(),
        "".into(),
        "## Toujours proposer".into(),
        format!("- Les activités dont le titre contient : {}.", keywords(&s.always)),
    ];
    if !s.people.is_empty() {
        lines.push(format!(
            "- Les activités où apparaît le nom d'une de ces personnes : {}.",
            keywords(&s.people)
        ));
    }
    lines.push("".into());
    lines.push("## Ne jamais proposer".into());
    lines.push(format!("- Les activités dont le titre contient : {}.", keywords(&s.never)));
    if s.no_weekends {
        lines.push("- Tout ce qui a lieu le week-end.".into());
    }
    let mut hours = vec![];
    if s.earliest_hour > 0 {
        hours.push(format!("avant {:02}h00", s.earliest_hour));
    }
    if s.latest_hour < 24 {
        hours.push(format!("après {:02}h00", s.latest_hour));
    }
    if !hours.is_empty() {
        lines.push(format!("- Tout ce qui commence {}.", hours.join(" ou ")));
    }
    lines.push("".into());
    lines.push("## Préférences".into());
    lines.push(format!(
        "- Au maximum {} activités optionnelles par jour.",
        s.max_optional_per_day
    ));
    if s.avoid_overlaps {
        lines.push("- Ne jamais chevaucher une de mes activités déjà inscrites.".into());
    }
    lines.push("".into());
    lines.push("## Modules".into());
    lines.push(format!(
        "- Me prévenir quand un module n'est pas inscrit et que sa fenêtre se ferme dans moins de {} jours.",
        s.alert_days
    ));
    lines.push("- Modules auxquels l'agent peut m'inscrire : aucun.".into());
    lines.push("".into());
    lines.join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(iso: &str) -> DateTime<FixedOffset> {
        DateTime::parse_from_rfc3339(iso).unwrap()
    }

    #[test]
    fn fold_ignores_case_and_accents() {
        assert_eq!(fold("Anastásija  POTAPOVA"), "anastasija potapova");
    }

    #[test]
    fn people_are_found_and_recommended() {
        let mut s = Settings::default();
        s.people = vec!["Sovann DUFRESNE".into(), "Efe Can Basaran".into()];
        let c = classify("Atelier avec sovann dufresne", at("2026-11-03T10:00:00+01:00"), &s);
        assert!(c.recommended);
        assert_eq!(c.people, vec!["Sovann DUFRESNE".to_string()]);
    }

    #[test]
    fn never_keyword_hides() {
        let s = Settings::default();
        let c = classify("English - Soutien", at("2026-11-03T10:00:00+01:00"), &s);
        assert!(c.hidden);
        assert_eq!(c.reason, "Mot-clé exclu");
    }

    #[test]
    fn weekend_and_early_are_hidden() {
        let s = Settings::default();
        assert_eq!(classify("X", at("2026-11-01T10:00:00+01:00"), &s).reason, "Week-end");
        assert_eq!(classify("X", at("2026-11-03T08:30:00+01:00"), &s).reason, "Hors plage horaire");
    }

    #[test]
    fn rules_md_matches_python_layout() {
        let md = render_rules_md(&Settings::default());
        assert!(md.starts_with("# Mes règles d'inscription"));
        assert!(md.contains("## Toujours proposer\n- Les activités dont le titre contient : kick-off, bootcamp."));
        assert!(md.contains("- Tout ce qui commence avant 09h00."));
    }
}
