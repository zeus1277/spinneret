# Spinneret desktop app (Tauri) — design

## Intent
Zeus wants Spinneret as a real desktop app he downloads from the GitHub repo's Releases, on his Windows PC (the main one) and his Mac. Every time we ship an update, the app shows a "new update available" pop-up, downloads it and restarts.

## Goals
- Windows installer and Mac app, built by GitHub Actions and attached to a GitHub Release whenever a version tag (`v0.2.0`) is pushed.
- The app works exactly like `npm run dev`: editor, play, Loom, plugins, Silk and TypeScript scripts, Help.
- In-app updates: check on start, pop-up with "Update now / Later", download and install, restart. Updates are signed.
- Projects live in `Documents/Spinneret Projects`.

## Non-goals
- Code-signing certificates (Windows and Mac warn once at install).
- Linux builds, a slimmer app without Node (later, maybe).

## Approach (Zeus picked A)
- **A (chosen):** ship Node inside the app as a Tauri sidecar. It runs the same Vite server the editor uses today on a free local port, and the window opens it. About 100–150 MB.
- B: move file saving to Rust and compile scripts in the page. Smaller, but a big rewrite. Not now.

## How it works
- `desktop/` holds the Tauri app (`src-tauri/`), a `server.mjs` that starts Vite with the editor's config, and a `stage.mjs` that gathers what the app ships (packages, plugins, examples, and the node_modules the server needs at run time).
- Rust: on start, picks a free port, starts `node server.mjs`, waits until it answers, then points the window at it. It stops Node whenever the app exits (also before an update installs).
- Updater: `tauri-plugin-updater` reads `latest.json` from the newest GitHub release. The editor (only inside the desktop app) calls it on start and shows the pop-up. `tauri-plugin-process` restarts the app.
- Version: one number in `desktop/src-tauri/tauri.conf.json`; `npm run release <version>` sets it everywhere, commits and tags it. Pushing the tag builds the release.
- Signing key: Claude makes the key pair; the public key goes in the config, and Zeus pastes the private key into the repo's Actions secrets (`TAURI_SIGNING_PRIVATE_KEY`).
- Mac build is for Apple-silicon Macs (macos-latest runners).

## Left to the builder
Window size and title, pop-up styling (uses the editor's look), port choice, Help recipe wording.
