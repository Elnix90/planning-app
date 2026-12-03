//! Reminder popups: a small borderless window above everything (island, card or centred card),
//! instead of a desktop notification. The page is the app's own (`index.html#reminder`).
//!
//! Placement: on X11, Windows and macOS the window places itself. Wayland lets no app do that:
//! Hyprland places it with window rules matched on the title (see README), and on other Wayland
//! desktops (GNOME on Ubuntu…) `prefer_x11` runs the app through XWayland so placement works.

use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, State, WebviewUrl, WebviewWindowBuilder};

/// Each popup gets a new label (`reminder-1`, `reminder-2`…): a window being destroyed keeps
/// its label a moment, and building the next one under the same label would fail.
pub const LABEL_PREFIX: &str = "reminder-";
static NEXT: AtomicU64 = AtomicU64::new(1);
/// Asks the main window to open an activity sheet (payload: the event id).
pub const OPEN_EVENT: &str = "open-event";

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Reminder {
    /// "island" | "card" | "center"
    pub style: String,
    /// 0 for the settings' preview: "open" then only shows the app.
    pub id: i64,
    pub title: String,
    pub module: String,
    pub start: String,
    pub end: String,
    pub slot: bool,
    /// The "leave now" reminder.
    pub leave: bool,
    /// The app's theme when the reminder was sent (none from `--preview-reminder`: the saved one).
    #[serde(default)]
    pub theme: Option<String>,
}

#[derive(Default)]
pub struct Current(pub Mutex<Option<Reminder>>);

/// Logical size of each style. The island's window has the size of its open state; the pill
/// sits at the top of it and the rest stays transparent.
fn size_of(style: &str) -> (f64, f64) {
    match style {
        "island" => (460.0, 170.0),
        "center" => (420.0, 260.0),
        _ => (360.0, 172.0),
    }
}

/// Window titles: Hyprland rules match on them.
fn title_of(style: &str) -> &'static str {
    match style {
        "island" => "Epiplan rappel île",
        "center" => "Epiplan rappel centre",
        _ => "Epiplan rappel carte",
    }
}

#[tauri::command]
pub fn show_reminder(app: AppHandle, current: State<'_, Current>, reminder: Reminder) -> Result<(), String> {
    show(&app, &current, reminder)
}

/// `planning-app --preview-reminder island|card|center`: shows an example, also in the running
/// app (a second launch only passes its arguments on). Handy to try a style or the window rules.
pub fn preview_from_args(app: &AppHandle, args: &[String]) {
    let Some(i) = args.iter().position(|a| a == "--preview-reminder") else { return };
    let style = args.get(i + 1).cloned().unwrap_or_else(|| "card".into());
    let at = |min: i64| (chrono::Local::now() + chrono::Duration::minutes(min)).format("%Y-%m-%dT%H:%M%:z").to_string();
    let sample = Reminder {
        style,
        id: 0,
        title: "Mid-term ORGANIZED".into(),
        module: "G-PRO-100".into(),
        start: at(5),
        end: at(25),
        slot: true,
        leave: true,
        theme: None,
    };
    let _ = show(app, &app.state::<Current>(), sample);
}

fn show(app: &AppHandle, current: &Current, reminder: Reminder) -> Result<(), String> {
    close_all(app);
    let style = reminder.style.clone();
    *crate::lock(&current.0) = Some(reminder);

    let (w, h) = size_of(&style);
    let label = format!("{LABEL_PREFIX}{}", NEXT.fetch_add(1, Ordering::Relaxed));
    let window = WebviewWindowBuilder::new(app, label, WebviewUrl::App("index.html#reminder".into()))
        .title(title_of(&style))
        .inner_size(w, h)
        // Resizable but pinned: GTK sizes a non-resizable window to what the webview asks for
        // (200 px high) and ignores the island folding into its pill.
        .min_inner_size(w, h)
        .max_inner_size(w, h)
        .decorations(false)
        .resizable(true)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .visible_on_all_workspaces(true)
        .skip_taskbar(true)
        .focused(false)
        .visible(false)
        .build()
        .map_err(|e| e.to_string())?;

    // Top centre, top right or centre of the screen the pointer is on (else the main one).
    let monitor = app
        .cursor_position()
        .ok()
        .and_then(|p| app.monitor_from_point(p.x, p.y).ok().flatten())
        .or_else(|| window.primary_monitor().ok().flatten());
    if let Some(m) = monitor {
        let scale = m.scale_factor();
        let (mw, mh) = (m.size().width as f64, m.size().height as f64);
        let (pw, ph) = (w * scale, h * scale);
        let margin = 16.0 * scale;
        let (x, y) = match style.as_str() {
            "island" => ((mw - pw) / 2.0, 8.0 * scale),
            "center" => ((mw - pw) / 2.0, (mh - ph) / 2.0),
            _ => (mw - pw - margin, 56.0 * scale),
        };
        let origin = m.position();
        let _ = window.set_position(PhysicalPosition::new(origin.x + x as i32, origin.y + y as i32));
    }
    window.show().map_err(|e| e.to_string())
}

/// What the popup page shows (it asks once loaded).
#[tauri::command]
pub fn reminder_data(current: State<'_, Current>) -> Option<Reminder> {
    crate::lock(&current.0).clone()
}

fn close_all(app: &AppHandle) {
    for (label, w) in app.webview_windows() {
        if label.starts_with(LABEL_PREFIX) {
            let _ = w.destroy();
        }
    }
}

#[tauri::command]
pub fn close_reminder(app: AppHandle) {
    close_all(&app);
}

/// "Voir l'activité": closes the popup, brings the app forward on that activity.
#[tauri::command]
pub fn open_from_reminder(app: AppHandle, id: i64) {
    close_reminder(app.clone());
    crate::show_main(&app);
    if id > 0 {
        let _ = app.emit_to("main", OPEN_EVENT, id);
    }
}

/// Marker file: present while a popup style is chosen in the settings (the choice itself lives in
/// the webview's storage, which Rust cannot read before GTK starts).
fn popups_marker() -> std::path::PathBuf {
    planning_core::client::config_dir().join("reminder-popups")
}

/// Settings › Style du rappel: remembers whether popups are on, for `prefer_x11` at the next launch.
#[tauri::command]
pub fn set_popups_enabled(enabled: bool) -> Result<(), String> {
    let path = popups_marker();
    if enabled {
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
        }
        std::fs::write(&path, b"").map_err(|e| e.to_string())
    } else {
        match std::fs::remove_file(&path) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
            _ => Ok(()),
        }
    }
}

/// Island folded into its pill: the window shrinks to the pill's height. A transparent window
/// still takes clicks on X11, so the full-size window would block the top of the screen until
/// the activity starts. Only the height changes: the pill stays centred without moving the window
/// (Hyprland ignores an app's own moves).
#[tauri::command]
pub fn fold_reminder(window: tauri::WebviewWindow, folded: bool) -> Result<(), String> {
    if !window.label().starts_with(LABEL_PREFIX) {
        return Ok(());
    }
    let (w, h) = size_of("island");
    let height = if folded { ISLAND_FOLDED_HEIGHT } else { h };
    // Its minimum and maximum are pinned to its size (see `show`): move them with it.
    let size = tauri::LogicalSize::new(w, height);
    window.set_min_size(Some(size)).map_err(|e| e.to_string())?;
    window.set_max_size(Some(size)).map_err(|e| e.to_string())?;
    window.set_size(size).map_err(|e| e.to_string())
}

/// The pill (40 px) and the 4 px above it.
const ISLAND_FOLDED_HEIGHT: f64 = 48.0;

/// Wayland gives apps no way to place their windows. Hyprland places the popup with its window
/// rules; elsewhere (GNOME, KDE…) the app runs through XWayland, where it can, but only once a
/// popup style is chosen (or for `--preview-reminder`): otherwise the app stays native Wayland.
/// Must run before Tauri starts GTK. An explicit GDK_BACKEND always wins.
pub fn prefer_x11() {
    #[cfg(target_os = "linux")]
    {
        let wayland = std::env::var_os("WAYLAND_DISPLAY").is_some();
        let hyprland = std::env::var_os("HYPRLAND_INSTANCE_SIGNATURE").is_some();
        let popups = popups_marker().exists() || std::env::args().any(|a| a == "--preview-reminder");
        if wayland && !hyprland && popups && std::env::var_os("GDK_BACKEND").is_none() {
            std::env::set_var("GDK_BACKEND", "x11");
        }
    }
}
