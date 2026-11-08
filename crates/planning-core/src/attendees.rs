//! Who is registered to an event, for the desktop app only.
//!
//! These are other students' names: the MCP server and the /planning agent must not receive them
//! (see docs/API.md). Only the Tauri app calls this module, to show the list to the user and to
//! highlight the people they follow.

use serde::Serialize;
use serde_json::Value;

use crate::client::Client;
use crate::planning::{local, parse_any};
use crate::rules::fold;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Person {
    pub firstname: String,
    pub lastname: String,
    pub login: String,
    /// Start of the person's slot, for activities with slots.
    pub slot: Option<String>,
    pub me: bool,
    /// One of the people listed in the "follow" rules.
    pub followed: bool,
}

/// True when `name` (as written in the rules, any order, any case, accents ignored) is this person.
pub fn is_followed(p: &Person, followed: &[String]) -> bool {
    let first = fold(&p.firstname);
    let last = fold(&p.lastname);
    let a = format!("{first} {last}");
    let b = format!("{last} {first}");
    followed.iter().map(|n| fold(n)).any(|n| !n.is_empty() && (n == a || n == b))
}

fn person(student: &Value, slot: Option<String>, my_login: &str, followed: &[String]) -> Option<Person> {
    let login = student["login"].as_str()?.to_string();
    let mut p = Person {
        firstname: student["firstname"].as_str().unwrap_or_default().trim().to_string(),
        lastname: student["lastname"].as_str().unwrap_or_default().trim().to_string(),
        me: login == my_login,
        login,
        slot,
        followed: false,
    };
    p.followed = is_followed(&p, followed);
    Some(p)
}

/// Everyone registered to an event: from its registrations, or from its slots when it uses slots.
/// Followed people first, then alphabetical by last name.
pub fn attendees(c: &Client, event_id: i64, followed: &[String]) -> Result<Vec<Person>, String> {
    let my_login = c.profile()?["login"].as_str().unwrap_or_default().to_string();
    let regs = c
        .get(&format!("/events/{event_id}/registrations"), &[])
        .map_err(|e| e.to_string())?;
    let mut people: Vec<Person> = regs
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|r| person(&r["student"], None, &my_login, followed))
        .collect();

    if people.is_empty() {
        let slots = c
            .get(&format!("/events/{event_id}/slots"), &[])
            .map_err(|e| e.to_string())?;
        for s in slots.as_array().into_iter().flatten() {
            let reg = &s["registration"];
            if reg.is_null() {
                continue;
            }
            let start = s["startDate"].as_str().and_then(|d| parse_any(d).ok()).map(local);
            // Group projects list every member in registeredStudents; solo slots only have `student`.
            let group = reg["registeredStudents"].as_array().filter(|g| !g.is_empty());
            match group {
                Some(members) => people.extend(
                    members
                        .iter()
                        .filter_map(|m| person(m.get("student").unwrap_or(m), start.clone(), &my_login, followed)),
                ),
                None => people.extend(person(&reg["student"], start, &my_login, followed)),
            }
        }
    }

    people.sort_by(|a, b| {
        (!a.followed, fold(&a.lastname), fold(&a.firstname)).cmp(&(!b.followed, fold(&b.lastname), fold(&b.firstname)))
    });
    people.dedup_by(|a, b| a.login == b.login);
    Ok(people)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn p(first: &str, last: &str) -> Person {
        Person { firstname: first.into(), lastname: last.into(), login: "x".into(), slot: None, me: false, followed: false }
    }

    #[test]
    fn followed_names_ignore_case_accents_and_order() {
        let rules = vec!["Sovann DUFRESNE".to_string(), "Anastasija POTAPOVA".to_string()];
        assert!(is_followed(&p("Sovann", "Dufresne"), &rules));
        assert!(is_followed(&p("ANASTÁSIJA", "potapova"), &rules));
        assert!(is_followed(&p("Dufresne", "Sovann"), &["dufresne sovann".into()]));
        assert!(!is_followed(&p("Sovann", "Martin"), &rules));
        assert!(!is_followed(&p("", ""), &["".into()]));
    }
}
