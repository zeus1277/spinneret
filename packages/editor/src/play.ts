import { runPlayer, DEBUG_CHANNEL, engineTooOld, ProjectFiles, type DebugPort } from "@engine/runtime";
import { fileUrl, scriptLoader, useDevServerResources } from "./project";
import { loadEnabledPlugins } from "./plugins/plugins";
import { OUTPUT_CHANNEL, formatArgs, type LogLevel, type OutputMessage } from "./bottom/output";

// Send everything the game prints to the editor's Output panel.
const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(OUTPUT_CHANNEL) : null;
const send = (level: LogLevel, text: string) => channel?.postMessage({ level, text } satisfies OutputMessage);
for (const level of ["log", "warn", "error"] as const) {
  const original = console[level].bind(console);
  console[level] = (...args: unknown[]) => {
    original(...args);
    send(level, formatArgs(args));
  };
}
window.addEventListener("error", (e) => send("error", e.error ? formatArgs([e.error]) : e.message));
window.addEventListener("unhandledrejection", (e) => send("error", formatArgs([e.reason])));

const errorsBox = document.getElementById("errors")!;
const showError = (msg: string) => {
  const d = document.createElement("div");
  d.textContent = msg;
  errorsBox.appendChild(d);
};

async function main() {
  useDevServerResources();
  const scene = new URLSearchParams(location.search).get("scene") ?? "scenes/main.scene.json";
  document.title = `Playing ${scene}`;
  send("log", `▶ Started ${scene}`);
  const info = await (await fetch("/__project/info")).json();
  // A game made for a newer Spinneret: one clear message instead of a page of errors.
  const tooOld = engineTooOld(info.project?.engine);
  if (tooOld) {
    console.error(tooOld);
    errorsBox.style.cssText += ";font-size:18px;padding:18px;background:#2a1418;";
    showError("⚠ " + tooOld);
    return;
  }
  // Played from the editor: the game may save files into its project (ProjectFiles).
  ProjectFiles.setBackend({
    readText: async (p) => {
      const r = await fetch(fileUrl(p));
      return r.ok ? r.text() : null;
    },
    writeText: async (p, text) => {
      const r = await fetch(fileUrl(p), { method: "PUT", body: text });
      if (!r.ok) throw new Error(`Couldn't save ${p}: ${await r.text()}`);
    },
  });
  // Plugins that are on, before the first scene (it may use their node types).
  await loadEnabledPlugins(scriptLoader(info.root));
  const player = await runPlayer({
    canvas: document.getElementById("game") as HTMLCanvasElement,
    scenePath: scene,
    fetchJSON: async (p) => {
      const r = await fetch(fileUrl(p));
      return r.ok ? r.json() : null;
    },
    loadScript: scriptLoader(info.root),
    input: info.project?.input,
    display: info.project?.display,
    autoload: info.project?.autoload,
    theme: info.project?.theme,
    styles: info.project?.styles,
    fetchText: async (p) => {
      const r = await fetch(fileUrl(p));
      return r.ok ? r.text() : null;
    },
    name: info.project?.name,
    debug: true,
    // The editor's Debugger panel listens on this.
    debugPort: typeof BroadcastChannel !== "undefined" ? (new BroadcastChannel(DEBUG_CHANNEL) as unknown as DebugPort) : undefined,
  });
  // Show script errors on screen so they're not hidden in the console.
  let shown = 0;
  setInterval(() => {
    for (; shown < player.tree.errors.length; shown++) {
      const { path, error } = player.tree.errors[shown];
      showError(`${path}: ${error instanceof Error ? error.message : String(error)} (script stopped)`);
    }
  }, 500);
}

main().catch((e) => showError(String(e)));
