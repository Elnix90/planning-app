//! Planning desktop app: Tauri shell over `planning-core`.
//! Every command is a thin wrapper. Network work runs on a blocking thread, one call at a time,
//! so the UI never freezes and the my.epitech.eu client is never used concurrently.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::sync::Mutex;

use chrono::NaiveDate;
use planning_core::advice::Advice;
use planning_core::client::{default_sso_script, Client};
use planning_core::planning::{self, parse_any, ActionResult, EventDetail, EventView, ModuleView};
use planning_core::rules::{self, Classification, Settings};
use planning_core::settings;
use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, Manager, State};

type Shared = Mutex<Option<Client>>;

/// Same reason text as the Python app, so the audit log stays comparable.
const REASON: &str = "Inscription via l'app Planning";

fn parse_date(s: &str) -> Result<NaiveDate, String> {
    NaiveDate::parse_from_str(s, "%Y-%m-%d").map_err(|e| format!("bad date {s}: {e}"))
}

fn with_client<T>(state: &State<'_, Shared>, f: impl FnOnce(&mut Client) -> Result<T, String>) -> Result<T, String> {
    let mut guard = state.lock().map_err(|_| "client lock poisoned".to_string())?;
    if guard.is_none() {
        *guard = Some(Client::new(default_sso_script())?);
    }
    match guard.as_mut() {
        Some(client) => f(client),
        None => Err("client unavailable".into()),
    }
}

/// Runs a planning call on a blocking thread and returns its result to the UI.
async fn run<T, F>(app: AppHandle, f: F) -> Result<T, String>
where
    T: Send + 'static,
    F: FnOnce(&mut Client) -> Result<T, String> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<Shared>();
        with_client(&state, f)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn profile(app: AppHandle) -> Result<Value, String> {
    run(app, planning::profile).await
}

/// One planning activity together with what the rules say about it.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct WeekItem {
    event: EventView,
    rule: Classification,
}

#[tauri::command]
async fn week(app: AppHandle, start: String, end: String) -> Result<Vec<WeekItem>, String> {
    let (start, end) = (parse_date(&start)?, parse_date(&end)?);
    let rules = settings::load();
    run(app, move |c| {
        let events = planning::list_events(c, start, end)?;
        events
            .into_iter()
            .map(|event| {
                let rule = rules::classify(&event.title, parse_any(&event.start)?, &rules);
                Ok(WeekItem { event, rule })
            })
            .collect()
    })
    .await
}

#[tauri::command]
async fn modules(app: AppHandle) -> Result<Vec<ModuleView>, String> {
    run(app, planning::modules).await
}

#[tauri::command]
async fn event_detail(app: AppHandle, id: i64) -> Result<EventDetail, String> {
    run(app, move |c| planning::event_detail(c, id)).await
}

#[tauri::command]
async fn advice(app: AppHandle, start: String) -> Result<Advice, String> {
    let start = parse_date(&start)?;
    let rules = settings::load();
    run(app, move |c| planning_core::advice::gather(c, start, &rules)).await
}

/// `dry_run` is true unless the UI asks for the real write after the user accepted.
#[tauri::command]
async fn register(
    app: AppHandle,
    id: i64,
    slot: Option<i64>,
    dry_run: bool,
    allow_overlap: bool,
) -> Result<ActionResult, String> {
    run(app, move |c| planning::register(c, id, slot, REASON, allow_overlap, dry_run)).await
}

#[tauri::command]
async fn unregister(app: AppHandle, id: i64, dry_run: bool) -> Result<ActionResult, String> {
    run(app, move |c| planning::unregister(c, id, REASON, dry_run)).await
}

#[tauri::command]
fn get_settings() -> Settings {
    settings::load()
}

#[tauri::command]
fn save_settings(new_settings: Settings) -> Result<(), String> {
    settings::save(&new_settings)
}

#[tauri::command]
fn get_refused() -> Vec<i64> {
    settings::load_refused()
}

#[tauri::command]
fn set_refused(ids: Vec<i64>) -> Result<(), String> {
    settings::save_refused(&ids)
}

/// Writes are off unless the app is launched with EPIPLAN_ENABLE_WRITES=1 (the same kill switch as the MCP).
#[tauri::command]
fn writes_enabled() -> bool {
    std::env::var("EPIPLAN_ENABLE_WRITES").ok().as_deref() == Some("1")
}

fn main() {
    tauri::Builder::default()
        // A second launch focuses the existing window instead of opening another one
        // (two windows would poll my.epitech.eu twice and send every notification twice).
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
        }))
        // Remembers size, position and maximised state between launches.
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_notification::init())
        .manage(Mutex::new(None::<Client>))
        .invoke_handler(tauri::generate_handler![
            profile,
            week,
            modules,
            event_detail,
            advice,
            register,
            unregister,
            get_settings,
            save_settings,
            get_refused,
            set_refused,
            writes_enabled,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Planning");
}
