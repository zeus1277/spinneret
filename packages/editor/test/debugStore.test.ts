import { describe, it, expect } from "vitest";
import type { DebugPort } from "@engine/runtime";
import { createDebugStore } from "../src/debug/debugStore";

function setup(saved: string | null = null) {
  const sent: unknown[] = [];
  const port: DebugPort = { postMessage: (m) => sent.push(m), onmessage: null };
  const mem: Record<string, string> = saved ? { "spinneret.breakpoints": saved } : {};
  const storage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => void (mem[k] = v) };
  const store = createDebugStore(port, storage);
  const fromGame = (data: unknown) => port.onmessage!({ data });
  return { store, sent, mem, fromGame };
}
const tree = { path: "/root", name: "Level", type: "Node", children: [] };

describe("debugger in the editor", () => {
  it("breakpoints toggle, are remembered, and are sent to the game", () => {
    const { store, sent, mem } = setup();
    store.toggleBreakpoint("scripts/hero.silk", 7);
    store.toggleBreakpoint("scripts/hero.silk", 3);
    expect(store.breakpointsIn("scripts/hero.silk")).toEqual([3, 7]);
    expect(JSON.parse(mem["spinneret.breakpoints"])).toEqual({ "scripts/hero.silk": [3, 7] });
    expect(sent.pop()).toEqual({ t: "breakpoints", list: ["scripts/hero.silk:3", "scripts/hero.silk:7"] });
    store.toggleBreakpoint("scripts/hero.silk", 3);
    store.toggleBreakpoint("scripts/hero.silk", 7);
    expect(store.get().breakpoints).toEqual({});
  });

  it("a game that starts later gets the saved breakpoints", () => {
    const { store, sent, fromGame } = setup(JSON.stringify({ "scripts/a.silk": [2] }));
    expect(store.breakpointsIn("scripts/a.silk")).toEqual([2]);
    fromGame({ t: "state", paused: false, scene: "scenes/main.scene.json", tree });
    expect(sent).toContainEqual({ t: "breakpoints", list: ["scripts/a.silk:2"] });
    expect(store.get()).toMatchObject({ connected: true, scene: "scenes/main.scene.json", tree });
  });

  it("hits pause the view; props only count for the node being inspected; errors pile up", () => {
    const { store, sent, fromGame } = setup();
    store.inspect("/root/Hero");
    expect(sent.pop()).toEqual({ t: "inspect", path: "/root/Hero" });
    fromGame({ t: "props", path: "/root/Other", props: { a: 1 }, fields: {} });
    expect(store.get().props).toEqual({});
    fromGame({ t: "props", path: "/root/Hero", props: { a: 1 }, fields: { coins: 2 } });
    expect(store.get().fields).toEqual({ coins: 2 });
    fromGame({ t: "hit", hit: { file: "scripts/h.silk", line: 4, node: "/root/Hero", locals: { n: 1 }, fields: {} } });
    expect(store.get().paused).toBe(true);
    expect(store.get().hits[0].line).toBe(4);
    fromGame({ t: "error", error: { node: "/root/Hero", message: "boom", file: "scripts/h.silk", line: 9 } });
    expect(store.get().errors).toHaveLength(1);
  });

  it("pause, resume and step send commands; reveal asks the code editor for a line", () => {
    const { store, sent } = setup();
    store.pause();
    store.step();
    store.resume();
    expect(sent).toEqual([{ t: "pause" }, { t: "step" }, { t: "resume" }]);
    store.reveal("scripts/h.silk", 9);
    expect(store.get().reveal).toMatchObject({ file: "scripts/h.silk", line: 9 });
  });
});
