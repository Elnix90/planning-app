//! Settings and the rules file, same files as the Python app:
//! `~/.config/epiplan/planning_app.json` (source of truth) and `rules.md` (read by the /planning agent).

use std::fs;
use std::path::PathBuf;

use serde_json::Value;

use crate::client::config_dir;
use crate::rules::{render_rules_md, Settings, GENERATED_MARK};

fn settings_file() -> PathBuf {
    config_dir().join("planning_app.json")
}

fn rules_file() -> PathBuf {
    config_dir().join("rules.md")
}

fn rules_backup() -> PathBuf {
    config_dir().join("rules.md.bak")
}

fn refused_file() -> PathBuf {
    config_dir().join("refused.json")
}

/// Missing keys fall back to the defaults, so older files keep working.
pub fn load() -> Settings {
    let defaults = serde_json::to_value(Settings::default()).expect("defaults serialise");
    let stored: Value = fs::read_to_string(settings_file())
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or(Value::Null);
    let mut merged = defaults;
    if let (Some(base), Some(over)) = (merged.as_object_mut(), stored.as_object()) {
        for (k, v) in over {
            base.insert(k.clone(), v.clone());
        }
    }
    serde_json::from_value(merged).unwrap_or_default()
}

pub fn save(s: &Settings) -> Result<(), String> {
    fs::create_dir_all(config_dir()).map_err(|e| e.to_string())?;
    let json = serde_json::to_string_pretty(s).map_err(|e| e.to_string())?;
    fs::write(settings_file(), json).map_err(|e| e.to_string())?;
    write_rules_md(s)
}

/// Keep the hand-written rules.md once, before the app takes over the file.
fn write_rules_md(s: &Settings) -> Result<(), String> {
    let path = rules_file();
    if let Ok(existing) = fs::read_to_string(&path) {
        if !existing.contains(GENERATED_MARK) && !rules_backup().exists() {
            fs::copy(&path, rules_backup()).map_err(|e| e.to_string())?;
        }
    }
    fs::write(path, render_rules_md(s)).map_err(|e| e.to_string())
}

pub fn load_refused() -> Vec<i64> {
    fs::read_to_string(refused_file())
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default()
}

pub fn save_refused(ids: &[i64]) -> Result<(), String> {
    fs::create_dir_all(config_dir()).map_err(|e| e.to_string())?;
    let mut sorted = ids.to_vec();
    sorted.sort();
    sorted.dedup();
    let json = serde_json::to_string(&sorted).map_err(|e| e.to_string())?;
    fs::write(refused_file(), json).map_err(|e| e.to_string())
}
