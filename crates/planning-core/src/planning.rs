//! Planning reads and guarded writes. Port of `~/epiplan/tools.py`, same checks and same guardrails:
//! dry run by default, EPIPLAN_ENABLE_WRITES kill switch, write budget, JSONL audit log.

use std::collections::HashSet;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::sync::atomic::{AtomicU32, Ordering};

use chrono::{DateTime, Duration, FixedOffset, NaiveDate, TimeZone, Utc};
use chrono_tz::Europe::Paris;
use reqwest::Method;
use serde::Serialize;
use serde_json::{json, Value};

use crate::client::{config_dir, Client};

const WINDOW_DAYS: i64 = 44; // API limit is 45
static WRITES_DONE: AtomicU32 = AtomicU32::new(0);

// ---------- time helpers ----------

/// API dates ("...Z" or with an offset) and the local "2026-10-27T13:00+01:00" form both parse.
pub fn parse_any(s: &str) -> Result<DateTime<FixedOffset>, String> {
    DateTime::parse_from_rfc3339(s)
        .or_else(|_| DateTime::parse_from_str(s, "%Y-%m-%dT%H:%M%:z"))
        .map_err(|e| format!("bad date {s}: {e}"))
}

fn local(dt: DateTime<FixedOffset>) -> String {
    dt.with_timezone(&Paris).format("%Y-%m-%dT%H:%M%:z").to_string()
}

fn api_time(dt: DateTime<Utc>) -> String {
    dt.format("%Y-%m-%dT%H:%M:%S.000Z").to_string()
}

/// Paris midnight of a calendar day, in UTC.
pub fn paris_midnight(day: NaiveDate) -> DateTime<Utc> {
    let midnight = day.and_hms_opt(0, 0, 0).expect("valid time");
    Paris
        .from_local_datetime(&midnight)
        .earliest()
        .expect("Paris midnight exists")
        .with_timezone(&Utc)
}

fn str_field(v: &Value, key: &str) -> String {
    match &v[key] {
        Value::String(s) => s.clone(),
        Value::Null => String::new(),
        other => other.to_string(),
    }
}

fn profile_field(profile: &Value, key: &str) -> String {
    str_field(profile, key)
}

fn array(v: Value) -> Vec<Value> {
    match v {
        Value::Array(items) => items,
        _ => vec![],
    }
}

// ---------- views sent to the UI ----------

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModuleRef {
    pub unit_instance_id: i64,
    pub code: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Seats {
    pub registered: i64,
    pub max: Option<i64>,
    pub full: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EventView {
    pub id: i64,
    pub title: String,
    pub module: ModuleRef,
    pub start: String,
    pub end: String,
    pub registered: bool,
    pub registration_closes_at: String,
    pub registration_open: bool,
    pub seats: Seats,
    pub uses_slots: bool,
    pub slots_count: i64,
    pub is_exam: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModuleView {
    pub unit_instance_id: i64,
    pub unit_code: String,
    pub name: String,
    pub registered: bool,
    pub registration_closes_at: String,
    pub registration_open: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SlotView {
    pub id: i64,
    pub start: String,
    pub end: String,
    pub taken: bool,
    pub mine: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EventDetail {
    pub event: EventView,
    pub description: String,
    pub slots: Vec<SlotView>,
    pub module_registered: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Conflict {
    pub id: i64,
    pub title: String,
    pub start: String,
}

/// Result of a write (or of its dry run), shaped like the Python tools.
#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ActionResult {
    pub ok: bool,
    pub dry_run: bool,
    pub error: Option<String>,
    pub conflicts: Option<Vec<Conflict>>,
    pub would: Option<Value>,
    pub done: Option<Value>,
}

impl ActionResult {
    fn fail(error: impl Into<String>) -> Self {
        ActionResult {
            ok: false,
            error: Some(error.into()),
            ..Default::default()
        }
    }
}

pub fn profile(c: &mut Client) -> Result<Value, String> {
    let p = c.profile()?;
    let keys = [
        "login", "firstname", "lastname", "cursus", "semester", "tekYear", "promotion", "cursusSchoolYear",
    ];
    let mut out = serde_json::Map::new();
    for k in keys {
        out.insert(k.into(), p[k].clone());
    }
    Ok(Value::Object(out))
}

// ---------- raw API helpers ----------

fn fetch_events(c: &mut Client, start: DateTime<Utc>, end: DateTime<Utc>) -> Result<Vec<Value>, String> {
    let p = c.profile()?;
    let (cursus, semester) = (profile_field(&p, "cursus"), profile_field(&p, "semester"));
    let mut seen: HashSet<i64> = HashSet::new();
    let mut out = vec![];
    let mut cur = start;
    while cur < end {
        let next = std::cmp::min(cur + Duration::days(WINDOW_DAYS), end);
        let items = c
            .get(
                "/events",
                &[
                    ("startDate", api_time(cur)),
                    ("endDate", api_time(next)),
                    ("cursus", cursus.clone()),
                    ("semester", semester.clone()),
                ],
            )
            .map_err(|e| e.to_string())?;
        for ev in array(items) {
            let id = ev["id"].as_i64().unwrap_or_default();
            let calendar = ev["isCalendarEvent"].as_bool().unwrap_or(false);
            let has_activity = !ev["activityInstanceId"].is_null();
            if !calendar && has_activity && seen.insert(id) {
                out.push(ev);
            }
        }
        cur = next;
    }
    Ok(out)
}

fn my_event_ids(c: &mut Client, start: DateTime<Utc>, end: DateTime<Utc>) -> Result<HashSet<i64>, String> {
    let p = c.profile()?;
    let (cursus, semester) = (profile_field(&p, "cursus"), profile_field(&p, "semester"));
    let mut ids = HashSet::new();
    let mut cur = start;
    while cur < end {
        let next = std::cmp::min(cur + Duration::days(WINDOW_DAYS), end);
        let items = c
            .get(
                "/events",
                &[
                    ("startDate", api_time(cur)),
                    ("endDate", api_time(next)),
                    ("registered", "me".into()),
                    ("cursus", cursus.clone()),
                    ("semester", semester.clone()),
                ],
            )
            .map_err(|e| e.to_string())?;
        for ev in array(items) {
            if let Some(id) = ev["id"].as_i64() {
                ids.insert(id);
            }
        }
        cur = next;
    }
    Ok(ids)
}

fn raw_modules(c: &mut Client) -> Result<Vec<Value>, String> {
    let p = c.profile()?;
    let year = profile_field(&p, "cursusSchoolYear");
    let resp = c
        .get("/units/instances", &[("schoolYear", year), ("limit", "100".into())])
        .map_err(|e| e.to_string())?;
    Ok(array(resp["data"].clone()))
}

fn slim(ev: &Value, mine: &HashSet<i64>, now: DateTime<Utc>) -> Result<EventView, String> {
    let id = ev["id"].as_i64().ok_or("event without id")?;
    let start = parse_any(ev["startDate"].as_str().unwrap_or_default())?;
    let end = parse_any(ev["endDate"].as_str().unwrap_or_default())?;
    let deadline_hours = ev["registrationDeadlineHours"].as_i64().unwrap_or(0);
    let closes = start - Duration::hours(deadline_hours);
    let count = ev["registrationsCount"].as_i64().unwrap_or(0);
    let max = ev["maxCapacity"].as_i64().filter(|m| *m != 0);
    let full = max.is_some_and(|m| count >= m);
    let title = ["fullTitle", "activityName", "title"]
        .iter()
        .map(|k| str_field(ev, k))
        .find(|t| !t.is_empty())
        .unwrap_or_default();
    Ok(EventView {
        id,
        title,
        module: ModuleRef {
            unit_instance_id: ev["unitInstanceId"].as_i64().unwrap_or_default(),
            code: str_field(ev, "unitCode"),
            name: str_field(ev, "unitName"),
        },
        start: local(start),
        end: local(end),
        registered: mine.contains(&id),
        registration_closes_at: local(closes),
        registration_open: closes.with_timezone(&Utc) > now
            && end.with_timezone(&Utc) > now
            && !full,
        seats: Seats {
            registered: count,
            max,
            full,
        },
        uses_slots: ev["activitySlotsEnabled"].as_bool().unwrap_or(false),
        slots_count: ev["slotsCount"].as_i64().unwrap_or(0),
        is_exam: ev["isExam"].as_bool().unwrap_or(false),
    })
}

fn slot_view(s: &Value, login: &str) -> Result<SlotView, String> {
    let reg = &s["registration"];
    let taken = !reg.is_null();
    let mine = taken && reg["student"]["login"].as_str() == Some(login);
    Ok(SlotView {
        id: s["id"].as_i64().unwrap_or_default(),
        start: local(parse_any(s["startDate"].as_str().unwrap_or_default())?),
        end: local(parse_any(s["endDate"].as_str().unwrap_or_default())?),
        taken,
        mine,
    })
}

fn find_event(c: &mut Client, event_id: i64) -> Result<Option<Value>, String> {
    let raw = c
        .get(&format!("/events/{event_id}"), &[])
        .map_err(|e| e.to_string())?;
    let start = parse_any(raw["startDate"].as_str().unwrap_or_default())?.with_timezone(&Utc);
    for (before, after) in [(1, 2), (7, 8)] {
        let events = fetch_events(
            c,
            start - Duration::days(before),
            start + Duration::days(after),
        )?;
        if let Some(ev) = events.into_iter().find(|e| e["id"].as_i64() == Some(event_id)) {
            return Ok(Some(ev));
        }
    }
    Ok(None)
}

// ---------- reads ----------

pub fn list_events(c: &mut Client, start: NaiveDate, end: NaiveDate) -> Result<Vec<EventView>, String> {
    let (from, to) = (paris_midnight(start), paris_midnight(end));
    let mine = my_event_ids(c, from, to)?;
    let now = Utc::now();
    let mut raw = fetch_events(c, from, to)?;
    raw.sort_by_key(|ev| ev["startDate"].as_str().unwrap_or_default().to_string());
    raw.iter().map(|ev| slim(ev, &mine, now)).collect()
}

pub fn modules(c: &mut Client) -> Result<Vec<ModuleView>, String> {
    let now = Utc::now();
    raw_modules(c)?
        .iter()
        .map(|m| {
            let closes = parse_any(m["endRegistrationDate"].as_str().unwrap_or_default())?;
            Ok(ModuleView {
                unit_instance_id: m["id"].as_i64().unwrap_or_default(),
                unit_code: str_field(m, "unitCode"),
                name: str_field(m, "name"),
                registered: m["isRegistered"].as_bool().unwrap_or(false),
                registration_closes_at: local(closes),
                registration_open: closes.with_timezone(&Utc) > now,
            })
        })
        .collect()
}

pub fn event_detail(c: &mut Client, event_id: i64) -> Result<EventDetail, String> {
    let ev = find_event(c, event_id)?.ok_or("Cette activité n'est pas dans ton planning.")?;
    let login = profile_field(&c.profile()?, "login");
    let me = c
        .get(&format!("/events/{event_id}/registrations/me"), &[])
        .map_err(|e| e.to_string())?;
    let mut mine = HashSet::new();
    if !me.is_null() {
        mine.insert(event_id);
    }
    let mut event = slim(&ev, &mine, Utc::now())?;

    let module_registered = raw_modules(c)?
        .iter()
        .any(|m| m["id"].as_i64() == Some(event.module.unit_instance_id) && m["isRegistered"].as_bool() == Some(true));

    let mut slots = vec![];
    if event.uses_slots {
        let raw_slots = c
            .get(&format!("/events/{event_id}/slots"), &[])
            .map_err(|e| e.to_string())?;
        slots = array(raw_slots)
            .iter()
            .map(|s| slot_view(s, &login))
            .collect::<Result<Vec<_>, _>>()?;
        if slots.iter().any(|s| s.mine) {
            event.registered = true;
        }
    }

    let description: String = str_field(&ev, "activityDescription").chars().take(500).collect();
    Ok(EventDetail {
        event,
        description,
        slots,
        module_registered,
    })
}

// ---------- guarded writes ----------

fn audit(entry: Value) {
    let path = config_dir().join("audit.jsonl");
    let mut record = entry;
    record["at"] = json!(Utc::now().with_timezone(&Paris).format("%Y-%m-%dT%H:%M:%S%:z").to_string());
    let _ = fs::create_dir_all(config_dir());
    if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(path) {
        let _ = writeln!(file, "{record}");
    }
}

// Single gate of every write (dry run, kill switch, budget, audit): kept flat on purpose.
#[allow(clippy::too_many_arguments)]
fn guarded_write(
    c: &mut Client,
    action: &str,
    target: i64,
    reason: &str,
    dry_run: bool,
    plan: Value,
    method: Method,
    path: &str,
) -> ActionResult {
    if dry_run {
        audit(json!({ "action": action, "target": target, "reason": reason, "dry_run": true }));
        return ActionResult {
            ok: true,
            dry_run: true,
            would: Some(plan),
            ..Default::default()
        };
    }
    if std::env::var("EPIPLAN_ENABLE_WRITES").ok().as_deref() != Some("1") {
        return ActionResult::fail("Writes are disabled (set EPIPLAN_ENABLE_WRITES=1 on the server).");
    }
    let max: u32 = std::env::var("EPIPLAN_MAX_WRITES")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(5);
    if WRITES_DONE.load(Ordering::SeqCst) >= max {
        return ActionResult::fail("Write budget for this run exhausted.");
    }
    match c.call(method, path, &[], None) {
        Ok(_) => {
            WRITES_DONE.fetch_add(1, Ordering::SeqCst);
            audit(json!({ "action": action, "target": target, "reason": reason, "ok": true }));
            ActionResult {
                ok: true,
                dry_run: false,
                done: Some(plan),
                ..Default::default()
            }
        }
        Err(e) => {
            let msg = e.to_string();
            audit(json!({ "action": action, "target": target, "reason": reason, "ok": false, "error": msg }));
            ActionResult::fail(msg)
        }
    }
}

pub fn register(
    c: &mut Client,
    event_id: i64,
    slot_id: Option<i64>,
    reason: &str,
    allow_overlap: bool,
    dry_run: bool,
) -> Result<ActionResult, String> {
    let Some(ev) = find_event(c, event_id)? else {
        return Ok(ActionResult::fail("Event not found in my planning"));
    };
    let now = Utc::now();
    let unit = ev["unitInstanceId"].as_i64().unwrap_or_default();
    let registered_units: HashSet<i64> = raw_modules(c)?
        .iter()
        .filter(|m| m["isRegistered"].as_bool() == Some(true))
        .filter_map(|m| m["id"].as_i64())
        .collect();
    if !registered_units.contains(&unit) {
        let code = str_field(&ev, "unitCode");
        return Ok(ActionResult::fail(format!(
            "Not registered to module {code} (register the module first)."
        )));
    }
    if ev["isExam"].as_bool() == Some(true) {
        return Ok(ActionResult::fail("Exam: refused, register by hand."));
    }
    let end = parse_any(ev["endDate"].as_str().unwrap_or_default())?.with_timezone(&Utc);
    let start = parse_any(ev["startDate"].as_str().unwrap_or_default())?.with_timezone(&Utc);
    let deadline = start - Duration::hours(ev["registrationDeadlineHours"].as_i64().unwrap_or(0));
    if end <= now || deadline <= now {
        return Ok(ActionResult::fail(format!(
            "Registration closed since {}.",
            local(deadline.fixed_offset())
        )));
    }
    let count = ev["registrationsCount"].as_i64().unwrap_or(0);
    if let Some(max) = ev["maxCapacity"].as_i64().filter(|m| *m != 0) {
        if count >= max {
            return Ok(ActionResult::fail("Event is full."));
        }
    }
    let uses_slots = ev["activitySlotsEnabled"].as_bool().unwrap_or(false);
    if uses_slots && slot_id.is_none() {
        return Ok(ActionResult::fail("This activity uses slots: pick a slot first."));
    }
    if !uses_slots && slot_id.is_some() {
        return Ok(ActionResult::fail("This event has no slots."));
    }
    let already = c
        .get(&format!("/events/{event_id}/registrations/me"), &[])
        .map_err(|e| e.to_string())?;
    if !already.is_null() {
        return Ok(ActionResult::fail("Already registered."));
    }

    let (slot_start, slot_end) = if uses_slots {
        let wanted = slot_id.unwrap_or_default();
        let slots = array(
            c.get(&format!("/events/{event_id}/slots"), &[])
                .map_err(|e| e.to_string())?,
        );
        let Some(slot) = slots.iter().find(|s| s["id"].as_i64() == Some(wanted)) else {
            return Ok(ActionResult::fail("Slot does not exist or is taken."));
        };
        if !slot["registration"].is_null() {
            return Ok(ActionResult::fail("Slot does not exist or is taken."));
        }
        (
            parse_any(slot["startDate"].as_str().unwrap_or_default())?.with_timezone(&Utc),
            parse_any(slot["endDate"].as_str().unwrap_or_default())?.with_timezone(&Utc),
        )
    } else {
        (start, end)
    };

    if !allow_overlap {
        let (from, to) = (slot_start - Duration::days(1), slot_end + Duration::days(1));
        let mine = my_event_ids(c, from, to)?;
        let clashes: Vec<Conflict> = fetch_events(c, from, to)?
            .iter()
            .filter(|e| {
                let id = e["id"].as_i64().unwrap_or_default();
                let s = parse_any(e["startDate"].as_str().unwrap_or_default()).map(|d| d.with_timezone(&Utc));
                let en = parse_any(e["endDate"].as_str().unwrap_or_default()).map(|d| d.with_timezone(&Utc));
                match (s, en) {
                    (Ok(s), Ok(en)) => mine.contains(&id) && id != event_id && s < slot_end && en > slot_start,
                    _ => false,
                }
            })
            .map(|e| Conflict {
                id: e["id"].as_i64().unwrap_or_default(),
                title: str_field(e, "fullTitle"),
                start: str_field(e, "startDate"),
            })
            .collect();
        if !clashes.is_empty() {
            return Ok(ActionResult {
                error: Some("Overlaps with my events.".into()),
                conflicts: Some(clashes),
                ..Default::default()
            });
        }
    }

    let path = match slot_id {
        Some(slot) if uses_slots => format!("/events/{event_id}/slots/{slot}/registrations"),
        _ => format!("/events/{event_id}/registrations"),
    };
    let plan = json!({
        "register": str_field(&ev, "fullTitle"),
        "event_id": event_id,
        "slot_id": slot_id,
        "start": local(slot_start.fixed_offset()),
    });
    Ok(guarded_write(c, "register_event", event_id, reason, dry_run, plan, Method::POST, &path))
}

pub fn unregister(c: &mut Client, event_id: i64, reason: &str, dry_run: bool) -> Result<ActionResult, String> {
    let Some(ev) = find_event(c, event_id)? else {
        return Ok(ActionResult::fail("Event not found in my planning"));
    };
    let end = parse_any(ev["endDate"].as_str().unwrap_or_default())?.with_timezone(&Utc);
    let start = parse_any(ev["startDate"].as_str().unwrap_or_default())?.with_timezone(&Utc);
    let deadline = start - Duration::hours(ev["registrationDeadlineHours"].as_i64().unwrap_or(0));
    if deadline <= Utc::now() || end <= Utc::now() {
        return Ok(ActionResult::fail("Unregistration window closed."));
    }
    let login = profile_field(&c.profile()?, "login");
    let mut path = format!("/events/{event_id}/registrations");
    if ev["activitySlotsEnabled"].as_bool() == Some(true) {
        let slots = array(
            c.get(&format!("/events/{event_id}/slots"), &[])
                .map_err(|e| e.to_string())?,
        );
        let mine = slots
            .iter()
            .find(|s| slot_view(s, &login).map(|v| v.mine).unwrap_or(false));
        let Some(mine) = mine else {
            return Ok(ActionResult::fail("I have no slot on this event."));
        };
        path = format!(
            "/events/{event_id}/slots/{}/registrations",
            mine["id"].as_i64().unwrap_or_default()
        );
    } else {
        let me = c
            .get(&format!("/events/{event_id}/registrations/me"), &[])
            .map_err(|e| e.to_string())?;
        if me.is_null() {
            return Ok(ActionResult::fail("Not registered."));
        }
    }
    let plan = json!({ "unregister": str_field(&ev, "fullTitle"), "event_id": event_id });
    Ok(guarded_write(c, "unregister_event", event_id, reason, dry_run, plan, Method::DELETE, &path))
}
