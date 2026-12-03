//! "Lancer à l'ouverture de session" on Linux desktops that read XDG autostart entries
//! (GNOME on Ubuntu, KDE, Xfce…): ~/.config/autostart/epiplan.desktop, started with --hidden.
//! Hyprland does not read them: there, an exec-once line in its config does the same.

use std::path::PathBuf;

use serde::Serialize;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Autostart {
    /// False off Linux: the setting is not shown.
    supported: bool,
    enabled: bool,
    /// Hyprland ignores XDG autostart: the settings say so instead of offering the switch.
    hyprland: bool,
}

fn entry() -> Option<PathBuf> {
    let config = std::env::var_os("XDG_CONFIG_HOME")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".config")))?;
    Some(config.join("autostart").join("epiplan.desktop"))
}

#[tauri::command]
pub fn autostart_state() -> Autostart {
    Autostart {
        supported: cfg!(target_os = "linux") && entry().is_some(),
        enabled: entry().is_some_and(|p| p.exists()),
        hyprland: std::env::var_os("HYPRLAND_INSTANCE_SIGNATURE").is_some(),
    }
}

#[tauri::command]
pub fn set_autostart(enabled: bool) -> Result<(), String> {
    let path = entry().ok_or("Dossier de configuration introuvable.")?;
    if !enabled {
        return match std::fs::remove_file(&path) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
            _ => Ok(()),
        };
    }
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    // Same registration switch as this launch: on only if the app was started with it on.
    let writes = if crate::writes_enabled() { "env EPIPLAN_ENABLE_WRITES=1 " } else { "" };
    let desktop = format!(
        "[Desktop Entry]\nType=Application\nName=Epiplan\nComment=Rappels et notifications du planning my.epitech.eu\nExec={writes}\"{}\" --hidden\nIcon=planning-app\nTerminal=false\nX-GNOME-Autostart-enabled=true\n",
        exe.display()
    );
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    std::fs::write(&path, desktop).map_err(|e| e.to_string())
}
