//! HTTP client for my.epitech.eu: Bearer auth, refresh on 401, SSO fallback.
//! Same behaviour and token file as the Python client (`~/epiplan/client.py`).

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Duration;

use reqwest::blocking::Client as Http;
use reqwest::Method;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

const BASE: &str = "https://my.epitech.eu/api";

pub fn config_dir() -> PathBuf {
    dirs::home_dir()
        .expect("no home directory")
        .join(".config")
        .join("epiplan")
}

#[derive(Debug)]
pub enum ApiError {
    Status(u16, String),
    Transport(String),
}

impl std::fmt::Display for ApiError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            ApiError::Status(code, body) => write!(f, "HTTP {code}: {body}"),
            ApiError::Transport(msg) => write!(f, "{msg}"),
        }
    }
}

#[derive(Serialize, Deserialize, Default)]
struct Tokens {
    access_token: Option<String>,
    refresh_token: Option<String>,
}

pub struct Client {
    http: Http,
    access: Option<String>,
    refresh: Option<String>,
    profile: Option<Value>,
    sso_script: PathBuf,
}

impl Client {
    /// Loads the tokens; if there are none, runs the SSO login once.
    pub fn new(sso_script: PathBuf) -> Result<Self, String> {
        let http = Http::builder()
            .timeout(Duration::from_secs(20))
            .build()
            .map_err(|e| e.to_string())?;
        let mut client = Client {
            http,
            access: None,
            refresh: None,
            profile: None,
            sso_script,
        };
        client.load();
        if client.access.is_none() && client.refresh.is_none() {
            client.sso_login("no tokens")?;
        }
        Ok(client)
    }

    fn tokens_path() -> PathBuf {
        config_dir().join("tokens.json")
    }

    fn load(&mut self) {
        if let Ok(text) = fs::read_to_string(Self::tokens_path()) {
            if let Ok(t) = serde_json::from_str::<Tokens>(&text) {
                self.access = t.access_token;
                self.refresh = t.refresh_token;
            }
        }
    }

    fn save(&self) -> Result<(), String> {
        let path = Self::tokens_path();
        if let Some(dir) = path.parent() {
            fs::create_dir_all(dir).map_err(|e| e.to_string())?;
        }
        let text = serde_json::to_string(&Tokens {
            access_token: self.access.clone(),
            refresh_token: self.refresh.clone(),
        })
        .map_err(|e| e.to_string())?;
        write_private(&path, &text)
    }

    fn raw(
        &self,
        method: Method,
        path: &str,
        query: &[(&str, String)],
        body: Option<&Value>,
        auth: bool,
    ) -> Result<Value, ApiError> {
        let mut req = self
            .http
            .request(method, format!("{BASE}{path}"))
            .header("Accept", "application/json")
            .query(query);
        if auth {
            if let Some(token) = &self.access {
                req = req.bearer_auth(token);
            }
        }
        if let Some(body) = body {
            req = req.json(body);
        }
        let resp = req.send().map_err(|e| ApiError::Transport(e.to_string()))?;
        let status = resp.status();
        let text = resp.text().map_err(|e| ApiError::Transport(e.to_string()))?;
        if !status.is_success() {
            let body: String = text.chars().take(500).collect();
            return Err(ApiError::Status(status.as_u16(), body));
        }
        if text.trim().is_empty() {
            return Ok(Value::Null);
        }
        serde_json::from_str(&text).map_err(|e| ApiError::Transport(e.to_string()))
    }

    /// Authenticated call. On 401: refresh the token once and retry.
    pub fn call(
        &mut self,
        method: Method,
        path: &str,
        query: &[(&str, String)],
        body: Option<&Value>,
    ) -> Result<Value, ApiError> {
        match self.raw(method.clone(), path, query, body, true) {
            Err(ApiError::Status(401, _)) => {
                self.refresh_tokens()?;
                self.raw(method, path, query, body, true)
            }
            other => other,
        }
    }

    pub fn get(&mut self, path: &str, query: &[(&str, String)]) -> Result<Value, ApiError> {
        self.call(Method::GET, path, query, None)
    }

    fn refresh_tokens(&mut self) -> Result<(), ApiError> {
        // Another process may have refreshed already.
        self.load();
        let refresh = match self.refresh.clone() {
            Some(r) => r,
            None => {
                return self
                    .sso_login("no refresh token")
                    .map_err(ApiError::Transport)
            }
        };
        match self.raw(
            Method::POST,
            "/auth/refresh",
            &[],
            Some(&json!({ "refresh_token": refresh })),
            false,
        ) {
            Ok(t) => {
                self.access = t["access_token"].as_str().map(str::to_owned);
                self.refresh = t["refresh_token"].as_str().map(str::to_owned);
                self.save().map_err(ApiError::Transport)
            }
            Err(e) => self.sso_login(&e.to_string()).map_err(ApiError::Transport),
        }
    }

    /// Refresh is dead: silent Microsoft SSO through epilogin.py, which rewrites tokens.json.
    fn sso_login(&mut self, reason: &str) -> Result<(), String> {
        let python = python_for(&self.sso_script);
        let out = Command::new(python)
            .arg(&self.sso_script)
            .arg("refresh")
            .output()
            .map_err(|e| format!("SSO fallback could not start: {e}"))?;
        if !out.status.success() {
            let msg = String::from_utf8_lossy(&out.stdout).to_string()
                + &String::from_utf8_lossy(&out.stderr);
            let msg: String = msg.trim().chars().take(300).collect();
            return Err(format!("Login failed ({reason}); SSO fallback: {msg}"));
        }
        self.load();
        Ok(())
    }

    /// Who am I (cached): login, cursus, semester, school year...
    pub fn profile(&mut self) -> Result<Value, String> {
        if self.profile.is_none() {
            let p = self.get("/auth/verify", &[]).map_err(|e| e.to_string())?;
            self.profile = Some(p);
        }
        Ok(self.profile.clone().unwrap_or(Value::Null))
    }
}

/// The SSO fallback script shipped with the Python tools (`~/epiplan/epilogin.py`).
pub fn default_sso_script() -> PathBuf {
    dirs::home_dir()
        .expect("no home directory")
        .join("epiplan")
        .join("epilogin.py")
}

/// Python of the script's virtualenv if there is one, else the system interpreter.
/// Layout and names differ on Windows (`.venv\Scripts\python.exe`, `python`).
fn python_for(script: &Path) -> PathBuf {
    let venv = if cfg!(windows) { ".venv/Scripts/python.exe" } else { ".venv/bin/python" };
    match script.parent().map(|d| d.join(venv)) {
        Some(p) if p.exists() => p,
        _ => PathBuf::from(if cfg!(windows) { "python" } else { "python3" }),
    }
}

/// Writes a secret file readable by the user only (0600 on Unix).
/// On Windows the file inherits the ACL of the user's profile folder, which is already private.
fn write_private(path: &Path, text: &str) -> Result<(), String> {
    let mut options = fs::OpenOptions::new();
    options.write(true).create(true).truncate(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut file = options.open(path).map_err(|e| e.to_string())?;
    file.write_all(text.as_bytes()).map_err(|e| e.to_string())
}
