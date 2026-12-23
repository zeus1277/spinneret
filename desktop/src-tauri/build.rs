fn main() {
    // The editor runs from the app's local server (a "remote" page to Tauri), so the app's own
    // commands need permissions of their own (allow-app-version, allow-stop-server).
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(&["app_version", "stop_server"])),
    )
    .expect("couldn't build the app");
}
