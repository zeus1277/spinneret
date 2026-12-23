//! The Spinneret desktop app: a window around the editor.
//!
//! The app carries its own Node and the editor's files. On start it runs the same local server
//! `npm run dev` runs (desktop/server.mjs), waits for it, and opens the editor in the window.
//! The server stops whenever the app closes, and before an update installs.

use std::io::{BufRead, BufReader};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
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

fn start_server(app: &tauri::App, port: u16) -> Result<Child, String> {
    let files = app.path().resource_dir().map_err(|e| e.to_string())?.join("app");
    // Documents/Spinneret Projects (the home folder's Documents if the system doesn't name one).
    let documents = app
        .path()
        .document_dir()
        .or_else(|_| app.path().home_dir().map(|h| h.join("Documents")))
        .map_err(|e| e.to_string())?;
    let projects = documents.join("Spinneret Projects");
    let cache = app.path().app_cache_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&projects).map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&cache).map_err(|e| e.to_string())?;
    let mut cmd = Command::new(node_path());
    cmd.arg(files.join("desktop").join("server.mjs"))
        .arg(port.to_string())
        .current_dir(&files)
        .env("ENGINE_PROJECTS_DIR", &projects)
        .env("SPINNERET_CACHE", &cache)
        .stdin(Stdio::piped()) // the server quits when this closes, so it never outlives the app
        .stdout(Stdio::piped())
        .stderr(Stdio::inherit());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // no console window
    }
    let mut child = cmd.spawn().map_err(|e| format!("couldn't start the editor's server: {e}"))?;
    // Pass the server's messages on (useful when the app is started from a terminal).
    if let Some(out) = child.stdout.take() {
        std::thread::spawn(move || {
            for line in BufReader::new(out).lines().map_while(Result::ok) {
                println!("[server] {line}");
            }
        });
    }
    Ok(child)
}

fn wait_for(port: u16, limit: Duration) -> bool {
    let start = Instant::now();
    while start.elapsed() < limit {
        if TcpStream::connect(("127.0.0.1", port)).is_ok() {
            return true;
        }
        std::thread::sleep(Duration::from_millis(150));
    }
    false
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .invoke_handler(tauri::generate_handler![stop_server, app_version])
        .setup(|app| {
            let port = free_port();
            let child = start_server(app, port)?;
            app.manage(Server(Mutex::new(Some(child))));
            let handle = app.handle().clone();
            let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("Spinneret")
                .inner_size(1440.0, 900.0)
                .min_inner_size(900.0, 600.0)
                .center()
                // Play opens the game in its own window (window.open): one Play window, reused each time.
                .on_new_window(move |url, features| {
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
            std::thread::spawn(move || {
                if wait_for(port, Duration::from_secs(90)) {
                    let url = format!("http://127.0.0.1:{port}/").parse().expect("a good address");
                    let _ = window.navigate(url);
                } else {
                    let _ = window.eval("document.body.classList.add('failed')");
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
