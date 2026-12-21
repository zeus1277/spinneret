/**
 * The editor half of the debugger: what the running game last told us, the breakpoints set in the code
 * editor (remembered between sessions), and the commands sent back to the game.
 */
import { DEBUG_CHANNEL, type DebugCommand, type DebugError, type DebugEvent, type DebugHit, type DebugPort, type DebugTreeNode } from "@engine/runtime";

export type DebugState = {
  /** Heard from a Play tab since the editor opened. */
  connected: boolean;
  paused: boolean;
  scene: string;
  tree: DebugTreeNode | null;
  inspecting: string | null;
  props: Record<string, unknown>;
  fields: Record<string, unknown>;
  hits: DebugHit[];
  errors: DebugError[];
  breakpoints: Record<string, number[]>;
  /** A line the code editor should show (from clicking an error or a hit). */
  reveal: { file: string; line: number; n: number; at: number } | null;
};

type Storage = { getItem(k: string): string | null; setItem(k: string, v: string): void };
const KEY = "spinneret.breakpoints";

export function createDebugStore(port: DebugPort | null, storage: Storage | null) {
  let breakpoints: Record<string, number[]> = {};
  try {
    breakpoints = JSON.parse(storage?.getItem(KEY) ?? "{}") ?? {};
  } catch {
    breakpoints = {};
  }
  let state: DebugState = { connected: false, paused: false, scene: "", tree: null, inspecting: null, props: {}, fields: {}, hits: [], errors: [], breakpoints, reveal: null };
  const listeners = new Set<() => void>();
  const set = (patch: Partial<DebugState>) => {
    state = { ...state, ...patch };
    listeners.forEach((f) => f());
  };
  const send = (c: DebugCommand) => port?.postMessage(c);
  const list = () => Object.entries(state.breakpoints).flatMap(([file, lines]) => lines.map((l) => `${file}:${l}`));

  if (port)
    port.onmessage = (e) => {
      const m = e.data as DebugEvent;
      switch (m?.t) {
        case "state":
          // A new Play tab (or a reload) hears our breakpoints straight away.
          if (!state.connected) send({ t: "breakpoints", list: list() });
          if (!state.connected && state.inspecting) send({ t: "inspect", path: state.inspecting });
          return set({ connected: true, paused: m.paused, scene: m.scene, tree: m.tree });
        case "props":
          if (m.path === state.inspecting) set({ props: m.props, fields: m.fields });
          return;
        case "hit":
          return set({ hits: [m.hit, ...state.hits].slice(0, 50), paused: true });
        case "error":
          return set({ errors: [...state.errors, m.error].slice(-50) });
      }
    };

  return {
    get: () => state,
    subscribe(f: () => void) {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    /** Ask any running game to say hello (when the Debugger tab opens). */
    hello: () => send({ t: "hello" }),
    pause: () => send({ t: "pause" }),
    resume: () => send({ t: "resume" }),
    step: () => send({ t: "step" }),
    inspect(path: string | null) {
      set({ inspecting: path, props: {}, fields: {} });
      send({ t: "inspect", path });
    },
    toggleBreakpoint(file: string, line: number) {
      const lines = new Set(state.breakpoints[file] ?? []);
      if (lines.has(line)) lines.delete(line);
      else lines.add(line);
      const next = { ...state.breakpoints, [file]: [...lines].sort((a, b) => a - b) };
      if (!next[file].length) delete next[file];
      set({ breakpoints: next });
      try {
        storage?.setItem(KEY, JSON.stringify(next));
      } catch {
        /* not remembered, still works */
      }
      send({ t: "breakpoints", list: list() });
    },
    breakpointsIn: (file: string) => state.breakpoints[file] ?? [],
    reveal(file: string, line: number) {
      set({ reveal: { file, line, n: (state.reveal?.n ?? 0) + 1, at: Date.now() } });
    },
    clear: () => set({ hits: [], errors: [] }),
  };
}

export type DebugStore = ReturnType<typeof createDebugStore>;

/** The editor's one debugger, talking to Play tabs over a BroadcastChannel. */
let shared: DebugStore | null = null;
export function debugStore(): DebugStore {
  if (!shared) {
    const port = typeof BroadcastChannel !== "undefined" ? (new BroadcastChannel(DEBUG_CHANNEL) as unknown as DebugPort) : null;
    shared = createDebugStore(port, typeof localStorage !== "undefined" ? localStorage : null);
  }
  return shared;
}
