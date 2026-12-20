/**
 * The game half of the editor's debugger. It shows the running game's nodes and their values, pauses,
 * resumes and steps one frame at a time, reports script errors with their Silk line, and runs Silk
 * breakpoints. A web page can't stop JavaScript in the middle of a function, so a breakpoint takes a
 * snapshot of the line's values, and the game pauses at the end of that frame.
 *
 * Messages go both ways over a channel (a BroadcastChannel between the Play tab and the editor).
 */
import type { Node } from "./Node";
import type { SceneTree } from "./SceneTree";
import { propsOf, getPropValue } from "./scene";
import { silkLocation } from "./silkLines";

export const DEBUG_CHANNEL = "spinneret-debug";

export type DebugTreeNode = { path: string; name: string; type: string; script?: string; children: DebugTreeNode[] };
export type DebugHit = { file: string; line: number; node: string; locals: Record<string, unknown>; fields: Record<string, unknown> };
export type DebugError = { node: string; message: string; file?: string; line?: number };

/** Editor → game. */
export type DebugCommand =
  | { t: "hello" }
  | { t: "pause" }
  | { t: "resume" }
  | { t: "step" }
  | { t: "inspect"; path: string | null }
  | { t: "breakpoints"; list: string[] };

/** Game → editor. */
export type DebugEvent =
  | { t: "state"; paused: boolean; scene: string; tree: DebugTreeNode }
  | { t: "props"; path: string; props: Record<string, unknown>; fields: Record<string, unknown> }
  | { t: "hit"; hit: DebugHit }
  | { t: "error"; error: DebugError };

export type DebugPort = { postMessage(m: unknown): void; onmessage: ((e: { data: unknown }) => void) | null };

/** The shared switchboard Silk's debug builds call into (see the Silk compiler's debug option). */
type SilkDebug = { on: boolean; bps: Set<string>; hit: (file: string, line: number, self: unknown, locals: Record<string, unknown>) => void };
export function silkDebug(): SilkDebug {
  const g = globalThis as unknown as { __silkDebug?: SilkDebug };
  return (g.__silkDebug ??= { on: false, bps: new Set(), hit() {} });
}

/** A copy of a value that can be sent to the editor: numbers, text, lists and simple objects; nodes by name. */
export function safeValue(v: unknown, depth = 0): unknown {
  if (v === null || v === undefined) return null;
  if (typeof v === "number") return Number.isFinite(v) ? Math.round(v * 1000) / 1000 : String(v);
  if (typeof v === "string" || typeof v === "boolean") return v;
  if (typeof v === "function") return undefined;
  if (typeof v !== "object") return String(v);
  const o = v as Record<string, unknown> & { typeName?: unknown; getPath?: unknown };
  if (typeof o.getPath === "function" && typeof o.typeName === "string") return `<${o.typeName} ${(o as unknown as { name: string }).name}>`;
  if (typeof o.x === "number" && typeof o.y === "number")
    return typeof o.z === "number" ? { x: safeValue(o.x), y: safeValue(o.y), z: safeValue(o.z) } : { x: safeValue(o.x), y: safeValue(o.y) };
  if (depth >= 2) return Array.isArray(v) ? `[${v.length} items]` : "{…}";
  if (Array.isArray(v)) return v.slice(0, 20).map((x) => safeValue(x, depth + 1));
  if (v instanceof Map) return `Map(${v.size})`;
  if (v instanceof Set) return `Set(${v.size})`;
  const proto = Object.getPrototypeOf(v);
  if (proto !== Object.prototype && proto !== null) return `<${proto?.constructor?.name ?? "object"}>`;
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(o).slice(0, 30)) {
    const s = safeValue(x, depth + 1);
    if (s !== undefined) out[k] = s;
  }
  return out;
}

export function treeSnapshot(node: Node): DebugTreeNode {
  const out: DebugTreeNode = { path: node.getPath(), name: node.name, type: node.typeName, children: node.children.map(treeSnapshot) };
  if (node.script) out.script = node.script;
  return out;
}

/** Keys every node of a type has before a script adds its own. */
const baseKeys = new Map<Function, Set<string>>();
function scriptFieldNames(node: Node): string[] {
  if (!node.script) return [];
  let base = Object.getPrototypeOf(node.constructor) as (new () => Node) | null;
  if (!base || typeof base !== "function") return [];
  let keys = baseKeys.get(base);
  if (!keys) {
    try {
      keys = new Set(Object.keys(new base()));
    } catch {
      keys = new Set();
    }
    baseKeys.set(base, keys);
  }
  return Object.keys(node).filter((k) => !keys!.has(k) && !k.startsWith("_") && !k.startsWith("#"));
}

/** A node's Inspector properties and its script's own values. */
export function nodeValues(node: Node): { props: Record<string, unknown>; fields: Record<string, unknown> } {
  const props: Record<string, unknown> = {};
  for (const def of propsOf(node)) {
    try {
      const v = safeValue(getPropValue(node, def));
      if (v !== undefined) props[def.name] = v;
    } catch {
      /* a property that can't be read right now */
    }
  }
  const fields: Record<string, unknown> = {};
  for (const k of scriptFieldNames(node)) {
    const v = safeValue((node as unknown as Record<string, unknown>)[k]);
    if (v !== undefined) fields[k] = v;
  }
  return { props, fields };
}

/** What the game loop needs to let the debugger pause it. */
export type DebugControl = { paused: boolean; stepping: boolean };

/**
 * Connect a running game to the editor. `getRoot` gives the current scene's root (it changes when the scene
 * does). Returns a function to call after every frame, and one to disconnect.
 */
export function attachDebugger(opts: { tree: SceneTree; getRoot: () => Node; getScene: () => string; port: DebugPort; control: DebugControl }) {
  const { tree, port, control } = opts;
  const dbg = silkDebug();
  dbg.on = true;
  let inspecting: string | null = null;
  let errorsSent = 0;
  let lastState = "";
  let frame = 0;
  const send = (e: DebugEvent) => port.postMessage(e);

  const findNode = (path: string): Node | null => {
    const walk = (n: Node): Node | null => {
      if (n.getPath() === path) return n;
      for (const c of n.children) {
        const f = walk(c);
        if (f) return f;
      }
      return null;
    };
    return walk(opts.getRoot());
  };

  const sendState = (force: boolean) => {
    const state = { t: "state" as const, paused: control.paused, scene: opts.getScene(), tree: treeSnapshot(opts.getRoot()) };
    const key = JSON.stringify(state);
    if (force || key !== lastState) send(state);
    lastState = key;
  };
  const sendProps = () => {
    if (!inspecting) return;
    const n = findNode(inspecting);
    if (n) send({ t: "props", path: inspecting, ...nodeValues(n) });
  };

  dbg.hit = (file, line, self, locals) => {
    const node = self as Node;
    const safeLocals: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(locals)) {
      const s = safeValue(v);
      if (s !== undefined) safeLocals[k] = s;
    }
    send({ t: "hit", hit: { file, line, node: typeof node?.getPath === "function" ? node.getPath() : "?", locals: safeLocals, fields: node?.script ? nodeValues(node).fields : {} } });
    control.paused = true; // the rest of this frame finishes, then the game waits
  };

  port.onmessage = (e) => {
    const m = e.data as DebugCommand;
    switch (m?.t) {
      case "hello":
        sendState(true);
        return sendProps();
      case "pause":
        control.paused = true;
        return sendState(true);
      case "resume":
        control.paused = false;
        return sendState(true);
      case "step":
        control.paused = true;
        control.stepping = true;
        return;
      case "inspect":
        inspecting = m.path;
        return sendProps();
      case "breakpoints":
        dbg.bps = new Set(m.list);
        return;
    }
  };

  return {
    /** Call after each frame (or each paused frame). Sends what changed, a few times a second. */
    afterFrame() {
      for (; errorsSent < tree.errors.length; errorsSent++) {
        const { path, error } = tree.errors[errorsSent];
        const n = findNode(path);
        const at = n?.script ? silkLocation(error, n.script) : null;
        const message = error instanceof Error ? error.message : String(error);
        send({ t: "error", error: { node: path, message, ...(at ? { file: at.file, line: at.line } : {}) } });
      }
      if (frame++ % 15 === 0 || control.paused) {
        sendState(false);
        if (frame % 15 === 1 || control.stepping) sendProps();
      }
      if (control.stepping) {
        control.stepping = false;
        sendState(true);
        sendProps();
      }
    },
    detach() {
      dbg.on = false;
      dbg.hit = () => {};
      port.onmessage = null;
    },
  };
}
