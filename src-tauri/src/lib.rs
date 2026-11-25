use std::{
    collections::HashMap,
    io::{Read, Write},
    sync::Arc,
};

use base64::{engine::general_purpose::STANDARD, Engine};
use parking_lot::Mutex;
use portable_pty::{native_pty_system, CommandBuilder, MasterPty, PtySize};
use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

struct Session {
    master: Box<dyn MasterPty + Send>,
    writer: Box<dyn Write + Send>,
    child: Box<dyn portable_pty::Child + Send + Sync>,
}

#[derive(Default)]
struct Sessions(Arc<Mutex<HashMap<String, Session>>>);

#[derive(Serialize, Clone)]
struct DataEvent {
    id: String,
    data: String,
}

#[derive(Serialize, Clone)]
struct ExitEvent {
    id: String,
}

fn size(cols: u16, rows: u16) -> PtySize {
    PtySize { rows: rows.max(1), cols: cols.max(1), pixel_width: 0, pixel_height: 0 }
}

#[tauri::command]
fn pty_spawn(
    app: AppHandle,
    sessions: State<'_, Sessions>,
    id: String,
    cols: u16,
    rows: u16,
    path: Option<String>,
    env: HashMap<String, String>,
    command: Option<String>,
    args: Option<Vec<String>>,
    setup: Option<String>,
) -> Result<(), String> {
    let pair = native_pty_system().openpty(size(cols, rows)).map_err(|e| e.to_string())?;

    let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/zsh".into());
    let mut cmd = CommandBuilder::new(&shell);
    // `setup` (e.g. git checkout) runs first. If it fails the agent is not
    // started. Afterwards the user lands in the interactive login shell
    // (exec, so there is no extra process left).
    let quote = |s: &str| format!("'{}'", s.replace('\'', "'\\''"));
    let run_agent = command.as_ref().map(|c| {
        let mut line = quote(c);
        for a in args.iter().flatten() {
            line.push(' ');
            line.push_str(&quote(a));
        }
        line
    });
    let script = match (&setup, &run_agent) {
        (Some(s), Some(a)) => format!("if {s}; then {a}; else echo 'Setup failed, agent not started.'; fi; exec \"$0\" -l"),
        (Some(s), None) => format!("{s}; exec \"$0\" -l"),
        (None, Some(a)) => format!("{a}; exec \"$0\" -l"),
        (None, None) => "ls -lah; exec \"$0\" -l".to_string(),
    };
    cmd.args(["-l", "-c", script.as_str(), &shell]);
    cmd.env("CLICOLOR", "1");
    cmd.env("TERM", "xterm-256color");
    cmd.env("COLORTERM", "truecolor");
    let home = std::env::var("HOME").unwrap_or_default();
    for (k, v) in &env {
        cmd.env(k, v);
    }
    let dir = match path.as_deref() {
        Some(p) => match p.strip_prefix("~") {
            Some(rest) => format!("{home}{rest}"),
            None => p.to_string(),
        },
        None => home.clone(),
    };
    // Fall back to $HOME if the folder has been deleted or moved.
    cmd.cwd(if std::path::Path::new(&dir).is_dir() { dir } else { home });

    let child = pair.slave.spawn_command(cmd).map_err(|e| e.to_string())?;
    drop(pair.slave);

    let mut reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
    let writer = pair.master.take_writer().map_err(|e| e.to_string())?;

    sessions
        .0
        .lock()
        .insert(id.clone(), Session { master: pair.master, writer, child });

    std::thread::spawn(move || {
        let mut buf = [0u8; 8192];
        loop {
            match reader.read(&mut buf) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    let _ = app.emit(
                        "pty-data",
                        DataEvent { id: id.clone(), data: STANDARD.encode(&buf[..n]) },
                    );
                }
            }
        }
        let _ = app.emit("pty-exit", ExitEvent { id });
    });

    Ok(())
}

#[tauri::command]
fn pty_write(sessions: State<'_, Sessions>, id: String, data: String) -> Result<(), String> {
    if let Some(s) = sessions.0.lock().get_mut(&id) {
        s.writer.write_all(data.as_bytes()).map_err(|e| e.to_string())?;
        s.writer.flush().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn pty_resize(sessions: State<'_, Sessions>, id: String, cols: u16, rows: u16) -> Result<(), String> {
    if let Some(s) = sessions.0.lock().get(&id) {
        s.master.resize(size(cols, rows)).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn pty_kill(sessions: State<'_, Sessions>, id: String) {
    if let Some(mut s) = sessions.0.lock().remove(&id) {
        let _ = s.child.kill();
    }
}

#[derive(Serialize, Clone)]
struct Agent {
    id: String,
    name: String,
    path: String,
}

const AGENTS: &[(&str, &str)] = &[
    ("claude", "Claude Code"),
    ("codex", "Codex"),
    ("gemini", "Gemini CLI"),
    ("opencode", "OpenCode"),
    ("aider", "Aider"),
    ("amp", "Amp"),
    ("cursor-agent", "Cursor Agent"),
];

/// Looks the known agent CLIs up the way the user's own shell would
/// (interactive login shell, so nvm/Homebrew/etc. paths are included).
#[tauri::command]
async fn detect_agents() -> Vec<Agent> {
    tauri::async_runtime::spawn_blocking(|| {
        let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/zsh".into());
        let names: Vec<&str> = AGENTS.iter().map(|a| a.0).collect();
        let script = format!(
            "for c in {}; do p=$(command -v \"$c\" 2>/dev/null) && echo \"NF_AGENT:$c=$p\"; done",
            names.join(" ")
        );
        let out = std::process::Command::new(&shell)
            .args(["-l", "-i", "-c", &script])
            .stdin(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .output();
        let Ok(out) = out else { return vec![] };
        let text = String::from_utf8_lossy(&out.stdout);
        let mut found = vec![];
        for line in text.lines() {
            let Some(rest) = line.trim().strip_prefix("NF_AGENT:") else { continue };
            let Some((id, path)) = rest.split_once('=') else { continue };
            // An alias/function resolves to a word, not a path: skip those.
            if !path.starts_with('/') {
                continue;
            }
            if let Some((_, name)) = AGENTS.iter().find(|a| a.0 == id) {
                found.push(Agent { id: id.into(), name: (*name).into(), path: path.into() });
            }
        }
        found
    })
    .await
    .unwrap_or_default()
}

fn store_file(app: &AppHandle, key: &str) -> Result<std::path::PathBuf, String> {
    use tauri::Manager;
    if !key.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.') || key.contains("..") {
        return Err("invalid key".into());
    }
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join(format!("{key}.json")))
}

/// Settings live in a file in the app config dir; the webview's
/// localStorage is not reliable (lost when the app is killed or the dev
/// origin changes).
#[tauri::command]
fn store_read(app: AppHandle, key: String) -> Result<Option<String>, String> {
    let f = store_file(&app, &key)?;
    Ok(std::fs::read_to_string(f).ok())
}

#[tauri::command]
fn store_write(app: AppHandle, key: String, data: String) -> Result<(), String> {
    let f = store_file(&app, &key)?;
    let tmp = f.with_extension("tmp");
    std::fs::write(&tmp, data).map_err(|e| e.to_string())?;
    std::fs::rename(tmp, f).map_err(|e| e.to_string())
}

#[derive(Serialize)]
struct GitStatus {
    is_repo: bool,
    /// `git status --porcelain` lines for tracked files that have changes.
    dirty: Vec<String>,
}

fn git(dir: &str, args: &[&str]) -> Result<std::process::Output, String> {
    std::process::Command::new("git").arg("-C").arg(dir).args(args).output().map_err(|e| e.to_string())
}

/// Are there local changes that would block a checkout?
#[tauri::command]
async fn git_status(dir: String) -> Result<GitStatus, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let out = git(&dir, &["status", "--porcelain", "--untracked-files=no"])?;
        if !out.status.success() {
            return Ok(GitStatus { is_repo: false, dirty: vec![] });
        }
        let dirty = String::from_utf8_lossy(&out.stdout).lines().map(|l| l.to_string()).collect();
        Ok(GitStatus { is_repo: true, dirty })
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Parks local changes in a stash (recoverable with `git stash pop`).
#[tauri::command]
async fn git_stash(dir: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let out = git(&dir, &["stash", "push", "-m", "Nova Factory: before ticket takeover"])?;
        if out.status.success() {
            Ok(())
        } else {
            Err(String::from_utf8_lossy(&out.stderr).trim().to_string())
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn open_path(path: String) -> Result<(), String> {
    std::process::Command::new("open").arg(path).spawn().map(|_| ()).map_err(|e| e.to_string())
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .manage(Sessions::default())
        .invoke_handler(tauri::generate_handler![pty_spawn, pty_write, pty_resize, pty_kill, open_path, detect_agents, store_read, store_write, git_status, git_stash])
        .run(tauri::generate_context!())
        .expect("error while running Nova Factory");
}
