//! The Spinneret desktop app: a window around the editor.
//!
//! The app carries its own Node and the editor's files. On start it runs the same local server
//! `npm run dev` runs (desktop/server.mjs), waits for it, and opens the editor in the window.
//! The server stops whenever the app closes, and before an update installs.

use std::fs::File;
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::webview::NewWindowResponse;
use tauri::{Manager, RunEvent, WebviewUrl, WebviewWindowBuilder};

/// The running server, so it can be stopped.
struct Server(Mutex<Option<Child>>);

fn stop(app: &tauri::AppHandle) {
    if let Some(server) = app.try_state::<Server>() {
        if let Some(mut child) = server.0.lock().unwrap().take() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

/// Called by the editor just before an update installs (the installer replaces Node, so it must not be running).
#[tauri::command]
fn stop_server(app: tauri::AppHandle) {
    stop(&app);
}

/// The app's version, for the update pop-up.
#[tauri::command]
fn app_version(app: tauri::AppHandle) -> String {
    app.package_info().version.to_string()
}

/// Opens a web address in the computer's own browser.
fn open_in_browser(url: &str) {
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return;
    }
    #[cfg(windows)]
    let r = {
        use std::os::windows::process::CommandExt;
        Command::new("rundll32").args(["url.dll,FileProtocolHandler", url]).creation_flags(0x0800_0000).spawn()
    };
    #[cfg(target_os = "macos")]
    let r = Command::new("open").arg(url).spawn();
    #[cfg(all(unix, not(target_os = "macos")))]
    let r = Command::new("xdg-open").arg(url).spawn();
    let _ = r;
}

fn free_port() -> u16 {
    TcpListener::bind("127.0.0.1:0").and_then(|l| l.local_addr()).map(|a| a.port()).unwrap_or(5173)
}

/// Node sits next to the app's own program (Tauri puts it there).
fn node_path() -> PathBuf {
    let exe = std::env::current_exe().expect("where the app is");
    let dir = exe.parent().expect("the app's folder");
    let name = if cfg!(windows) { "node.exe" } else { "node" };
    dir.join(name)
}

/// Windows hands out paths like `\\?\C:\Users\…`, which Node and Vite don't understand: drop the `\\?\`.
fn plain(p: &Path) -> PathBuf {
    let s = p.to_string_lossy();
    match s.strip_prefix(r"\\?\") {
        Some(rest) if !rest.starts_with("UNC\\") => PathBuf::from(rest),
        _ => p.to_path_buf(),
    }
}

/// Where the server's messages go, so a start-up problem can be read afterwards.
fn log_path(app: &tauri::App) -> PathBuf {
    let dir = app.path().app_log_dir().unwrap_or_else(|_| std::env::temp_dir());
    let _ = std::fs::create_dir_all(&dir);
    plain(&dir.join("server.log"))
}

fn start_server(app: &tauri::App, port: u16, log: &Path) -> Result<Child, String> {
    let files = plain(&app.path().resource_dir().map_err(|e| e.to_string())?.join("app"));
    // Documents/Spinneret Projects (the home folder's Documents if the system doesn't name one).
    let documents = app
        .path()
        .document_dir()
        .or_else(|_| app.path().home_dir().map(|h| h.join("Documents")))
        .map_err(|e| e.to_string())?;
    let projects = plain(&documents.join("Spinneret Projects"));
    let cache = plain(&app.path().app_cache_dir().map_err(|e| e.to_string())?);
    let config = plain(&app.path().app_config_dir().map_err(|e| e.to_string())?);
    std::fs::create_dir_all(&projects).map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&config).map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&cache).map_err(|e| e.to_string())?;
    let out = File::create(log).map_err(|e| format!("couldn't write {}: {e}", log.display()))?;
    let err = out.try_clone().map_err(|e| e.to_string())?;
    let mut cmd = Command::new(node_path());
    cmd.arg(files.join("desktop").join("server.mjs"))
        .arg(port.to_string())
        .current_dir(&files)
        .env("ENGINE_PROJECTS_DIR", &projects)
        .env("SPINNERET_CACHE", &cache)
        .env("SPINNERET_CONFIG", &config) // the GitHub sign-in is kept here
        .stdin(Stdio::piped()) // the server quits when this closes, so it never outlives the app
        .stdout(Stdio::from(out))
        .stderr(Stdio::from(err));
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // no console window
    }
    cmd.spawn().map_err(|e| format!("couldn't start the editor's server: {e}"))
}

/// Waits until the server answers. Gives up early if it stopped (it crashed), or after `limit`.
fn wait_for(app: &tauri::AppHandle, port: u16, limit: Duration) -> Result<(), String> {
    let start = Instant::now();
    while start.elapsed() < limit {
        if TcpStream::connect(("127.0.0.1", port)).is_ok() {
            return Ok(());
        }
        if let Some(server) = app.try_state::<Server>() {
            if let Some(child) = server.0.lock().unwrap().as_mut() {
                if let Ok(Some(status)) = child.try_wait() {
                    return Err(format!("the editor's server stopped ({status})"));
                }
            }
        }
        std::thread::sleep(Duration::from_millis(150));
    }
    Err(format!("the editor's server didn't answer in {} seconds", limit.as_secs()))
}

/// The last lines of the log, for the error screen.
fn tail(log: &Path, lines: usize) -> String {
    let text = std::fs::read_to_string(log).unwrap_or_default();
    let all: Vec<&str> = text.lines().collect();
    all[all.len().saturating_sub(lines)..].join("\n")
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .invoke_handler(tauri::generate_handler![stop_server, app_version])
        .setup(|app| {
            let port = free_port();
            let log = log_path(app);
            let child = start_server(app, port, &log)?;
            app.manage(Server(Mutex::new(Some(child))));
            let handle = app.handle().clone();
            let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("Spinneret")
                .inner_size(1440.0, 900.0)
                .min_inner_size(900.0, 600.0)
                .center()
                // Play opens the game in its own window (window.open): one Play window, reused each time.
                .on_new_window(move |url, features| {
                    // Links to the web (GitHub pages, Help links) open in the computer's browser.
                    if url.host_str() != Some("127.0.0.1") {
                        open_in_browser(url.as_str());
                        return NewWindowResponse::Deny;
                    }
                    if let Some(play) = handle.get_webview_window("play") {
                        let _ = play.navigate(url);
                        let _ = play.set_focus();
                        return NewWindowResponse::Deny;
                    }
                    match WebviewWindowBuilder::new(&handle, "play", WebviewUrl::External("about:blank".parse().unwrap()))
                        .window_features(features)
                        .title("Spinneret — Play")
                        .inner_size(1280.0, 800.0)
                        .on_document_title_changed(|w, title| {
                            let _ = w.set_title(&title);
                        })
                        .build()
                    {
                        Ok(window) => NewWindowResponse::Create { window },
                        Err(_) => NewWindowResponse::Allow,
                    }
                })
                .build()?;
            let app_handle = app.handle().clone();
            std::thread::spawn(move || match wait_for(&app_handle, port, Duration::from_secs(180)) {
                Ok(()) => {
                    let url = format!("http://127.0.0.1:{port}/").parse().expect("a good address");
                    let _ = window.navigate(url);
                }
                Err(why) => {
                    // Show why, the end of the log and where the log is, so it can be sent to Claude.
                    let details = serde_json::json!({
                        "why": why,
                        "log": tail(&log, 25),
                        "path": log.display().to_string(),
                    });
                    let _ = window.eval(&format!("window.showFailure({details})"));
                }
            });
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("couldn't start Spinneret")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                stop(app);
            }
        });
}
