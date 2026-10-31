//! Advice: which activities and modules fit the rules. Port of `~/epiplan/planning/advice.py`.
//! Nothing here writes to my.epitech.eu.

use std::collections::{BTreeMap, HashSet};

use chrono::{DateTime, Duration, NaiveDate, Utc};
use serde::Serialize;

use crate::client::Client;
use crate::planning::{self, parse_any, EventView, ModuleView};
use crate::rules::{classify, Settings};

const HORIZON_DAYS: i64 = 28;
const MAX_PICKS: usize = 15;
const CLOSING_SOON_DAYS: i64 = 2;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Pick {
    pub ev: EventView,
    pub score: i64,
    pub reasons: Vec<String>,
    pub recommended: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SkipCount {
    pub reason: String,
    pub count: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModuleAdvice {
    pub module: ModuleView,
    pub days: i64,
    pub matches: usize,
    pub urgent: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Advice {
    pub picks: Vec<Pick>,
    pub skipped: Vec<SkipCount>,
    pub modules: Vec<ModuleAdvice>,
}

fn at(s: &str) -> DateTime<chrono::FixedOffset> {
    parse_any(s).expect("planning dates are well formed")
}

fn day_key(s: &str) -> NaiveDate {
    at(s).date_naive()
}

pub fn optional_on_day(day: NaiveDate, events: &[EventView], s: &Settings) -> usize {
    events
        .iter()
        .filter(|e| e.registered && day_key(&e.start) == day)
        .filter(|e| !classify(&e.title, at(&e.start), s).recommended)
        .count()
}

pub fn overlapping<'a>(ev: &EventView, others: &'a [EventView]) -> Vec<&'a EventView> {
    let (start, end) = (at(&ev.start), at(&ev.end));
    others
        .iter()
        .filter(|o| o.id != ev.id && at(&o.start) < end && at(&o.end) > start)
        .collect()
}

pub fn advise(events: &[EventView], modules: &[ModuleView], s: &Settings, now: DateTime<Utc>) -> (Vec<Pick>, Vec<SkipCount>) {
    let open_modules: HashSet<i64> = modules
        .iter()
        .filter(|m| m.registered)
        .map(|m| m.unit_instance_id)
        .collect();
    let mine: Vec<EventView> = events.iter().filter(|e| e.registered).cloned().collect();
    let mut skipped: BTreeMap<String, usize> = BTreeMap::new();
    let mut skip = |reason: &str| *skipped.entry(reason.to_string()).or_insert(0) += 1;
    let mut picks = vec![];

    for ev in events {
        if ev.registered {
            continue;
        }
        if ev.is_exam {
            skip("Examens (à faire à la main)");
            continue;
        }
        let info = classify(&ev.title, at(&ev.start), s);
        if info.hidden {
            skip(&info.reason);
            continue;
        }
        if !ev.registration_open {
            skip("Inscriptions fermées");
            continue;
        }
        if ev.seats.full {
            skip("Complet");
            continue;
        }
        if !open_modules.contains(&ev.module.unit_instance_id) {
            skip("Module non inscrit");
            continue;
        }
        if s.avoid_overlaps && !overlapping(ev, &mine).is_empty() {
            skip("Chevauche une inscription");
            continue;
        }
        if !info.recommended && optional_on_day(day_key(&ev.start), events, s) >= s.max_optional_per_day {
            skip("Limite d'optionnelles du jour");
            continue;
        }

        let mut score = 0;
        let mut reasons = vec![];
        if info.recommended {
            score += 100;
            reasons.push("Recommandé par tes règles".to_string());
        }
        if !info.people.is_empty() {
            reasons.push(format!("Avec {}", info.people.join(", ")));
        }
        if let Some(max) = ev.seats.max {
            reasons.push(format!("{} place(s) libre(s)", max - ev.seats.registered));
        }
        let closes_in = (at(&ev.registration_closes_at).with_timezone(&Utc) - now).num_days();
        if closes_in <= CLOSING_SOON_DAYS {
            score += 10;
            reasons.push(format!("Inscriptions fermées dans {} j", closes_in.max(0)));
        }
        picks.push(Pick {
            ev: ev.clone(),
            score,
            reasons,
            recommended: info.recommended,
        });
    }

    picks.sort_by(|a, b| b.score.cmp(&a.score).then_with(|| a.ev.start.cmp(&b.ev.start)));
    picks.truncate(MAX_PICKS);
    let mut skipped: Vec<SkipCount> = skipped
        .into_iter()
        .map(|(reason, count)| SkipCount { reason, count })
        .collect();
    skipped.sort_by_key(|s| std::cmp::Reverse(s.count));
    (picks, skipped)
}

pub fn module_advice(events: &[EventView], modules: &[ModuleView], s: &Settings, now: DateTime<Utc>) -> Vec<ModuleAdvice> {
    let mut out: Vec<ModuleAdvice> = modules
        .iter()
        .filter(|m| !m.registered && m.registration_open)
        .map(|m| {
            let days = (at(&m.registration_closes_at).with_timezone(&Utc) - now).num_days();
            let matches = events
                .iter()
                .filter(|e| {
                    e.module.unit_instance_id == m.unit_instance_id
                        && !e.registered
                        && !classify(&e.title, at(&e.start), s).hidden
                })
                .count();
            ModuleAdvice {
                module: m.clone(),
                days,
                matches,
                urgent: days <= s.alert_days,
            }
        })
        .collect();
    out.sort_by_key(|m| (!m.urgent, m.days));
    out
}

/// Fetch the next weeks and compute the advice.
pub fn gather(c: &mut Client, start: NaiveDate, s: &Settings) -> Result<Advice, String> {
    let end = start + Duration::days(HORIZON_DAYS);
    let now = Utc::now();
    let events = planning::list_events(c, start, end)?;
    let modules = planning::modules(c)?;
    let (picks, skipped) = advise(&events, &modules, s, now);
    let modules = module_advice(&events, &modules, s, now);
    Ok(Advice { picks, skipped, modules })
}
