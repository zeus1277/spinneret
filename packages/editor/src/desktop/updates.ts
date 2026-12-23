// Updates for the desktop app: on start the editor asks GitHub whether there's a newer Spinneret,
// and if so shows a pop-up that downloads it, installs it and restarts the app.
// None of this runs in the browser (`npm run dev`): only inside the desktop app.

/** A newer version found on GitHub. */
export interface FoundUpdate {
  version: string;
  notes?: string;
  /** Download it; `progress(bytesSoFar, totalBytes)` (total may be 0 when unknown). */
  download(progress: (done: number, total: number) => void): Promise<void>;
  /** Install what was downloaded. */
  install(): Promise<void>;
}

/** What the editor needs from the desktop app (the real one talks to Tauri; tests pass a fake). */
export interface DesktopApi {
  version(): Promise<string>;
  check(): Promise<FoundUpdate | null>;
  /** Stop the editor's server, so the installer can replace it. */
  stopServer(): Promise<void>;
  relaunch(): Promise<void>;
}

/** What the pop-up shows and does. */
export interface UpdateOffer {
  current: string;
  next: string;
  notes: string;
  /** Download, install and restart. `progress` gets 0–1 (or -1 when the size isn't known). */
  update(progress: (done: number) => void): Promise<void>;
}

/** True inside the desktop app. */
export function isDesktop(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/** A newer version to offer, or null when up to date (or GitHub can't be reached). */
export async function checkForUpdate(api: DesktopApi): Promise<UpdateOffer | null> {
  let found: FoundUpdate | null;
  let current: string;
  try {
    [found, current] = await Promise.all([api.check(), api.version()]);
  } catch {
    return null; // offline, or no release yet: try again next time
  }
  if (!found) return null;
  const update = found;
  return {
    current,
    next: update.version,
    notes: update.notes ?? "",
    async update(progress) {
      await update.download((done, total) => progress(total > 0 ? done / total : -1));
      await api.stopServer();
      await update.install();
      await api.relaunch();
    },
  };
}

/** The real thing: Tauri's updater and process plugins. */
export async function tauriApi(): Promise<DesktopApi> {
  const [{ check }, { relaunch }, { invoke }] = await Promise.all([
    import("@tauri-apps/plugin-updater"),
    import("@tauri-apps/plugin-process"),
    import("@tauri-apps/api/core"),
  ]);
  return {
    version: () => invoke<string>("app_version"),
    async check() {
      const u = await check();
      if (!u) return null;
      let done = 0;
      let total = 0;
      return {
        version: u.version,
        notes: u.body?.split("Download the installer")[0].trim(), // just the what's-new part of the release notes
        download: (progress) =>
          u.download((e) => {
            if (e.event === "Started") total = e.data.contentLength ?? 0;
            else if (e.event === "Progress") done += e.data.chunkLength;
            progress(done, total);
          }),
        install: () => u.install(),
      };
    },
    stopServer: () => invoke("stop_server"),
    relaunch: () => relaunch(),
  };
}
