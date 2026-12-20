import { describe, it, expect, vi } from "vitest";
import { Node, Node2D, SceneTree, attachScripts, attachDebugger, safeValue, treeSnapshot, nodeValues, silkDebug } from "../src/index";
import type { DebugEvent, DebugPort } from "../src/debugger";

function fakePort() {
  const sent: DebugEvent[] = [];
  const port: DebugPort = { postMessage: (m) => sent.push(m as DebugEvent), onmessage: null };
  const say = (data: unknown) => port.onmessage!({ data });
  return { port, sent, say };
}

async function game() {
  class Hero extends Node2D {
    coins = 3;
    _process() {
      this.coins++;
    }
  }
  const root = new Node();
  root.name = "Level";
  const hero = new Node2D();
  hero.name = "Hero";
  hero.script = "scripts/hero.silk";
  root.addChild(hero);
  await attachScripts(root, async () => ({ default: Hero }) as never);
  const tree = new SceneTree(root, { mode: "play" });
  tree.start();
  return { root, tree, hero: root.children[0] as Node2D & { coins: number } };
}

describe("debugger", () => {
  it("safeValue keeps numbers, text, vectors and lists, and names nodes", () => {
    const n = new Node2D();
    n.name = "Box";
    expect(safeValue({ a: 1.23456, b: "x", v: { x: 1, y: 2 }, list: [1, 2], node: n, fn: () => 1 })).toEqual({ a: 1.235, b: "x", v: { x: 1, y: 2 }, list: [1, 2], node: "<Node2D Box>" });
  });

  it("the tree snapshot lists nodes with their type and script", async () => {
    const { root } = await game();
    const t = treeSnapshot(root);
    expect(t.name).toBe("Level");
    expect(t.children[0]).toMatchObject({ name: "Hero", type: "Node2D", script: "scripts/hero.silk" });
  });

  it("a node's values: Inspector properties and the script's own values", async () => {
    const { hero } = await game();
    hero.position.set(5, 6);
    const v = nodeValues(hero);
    expect(v.props.position).toEqual([5, 6]);
    expect(v.fields).toEqual({ coins: 3 });
  });

  it("pause, step and resume control the loop; inspect sends a node's values", async () => {
    const { root, tree, hero } = await game();
    const control = { paused: false, stepping: false };
    const { port, sent, say } = fakePort();
    const d = attachDebugger({ tree, getRoot: () => root, getScene: () => "scenes/main.scene.json", port, control });
    say({ t: "hello" });
    expect(sent[0]).toMatchObject({ t: "state", paused: false, scene: "scenes/main.scene.json" });
    say({ t: "pause" });
    expect(control.paused).toBe(true);
    say({ t: "step" });
    expect(control.stepping).toBe(true);
    d.afterFrame();
    expect(control.stepping).toBe(false);
    expect(control.paused).toBe(true);
    say({ t: "inspect", path: hero.getPath() });
    const props = sent.filter((e) => e.t === "props").pop();
    expect(props).toBeTruthy();
    say({ t: "resume" });
    expect(control.paused).toBe(false);
    d.detach();
  });

  it("breakpoints from the editor reach Silk, and a hit sends the values and pauses", async () => {
    const { root, tree, hero } = await game();
    const control = { paused: false, stepping: false };
    const { port, sent, say } = fakePort();
    const d = attachDebugger({ tree, getRoot: () => root, getScene: () => "x", port, control });
    say({ t: "breakpoints", list: ["scripts/hero.silk:4"] });
    expect(silkDebug().bps.has("scripts/hero.silk:4")).toBe(true);
    silkDebug().hit("scripts/hero.silk", 4, hero, { n: 2 });
    const hit = sent.find((e) => e.t === "hit");
    expect(hit).toMatchObject({ t: "hit", hit: { file: "scripts/hero.silk", line: 4, node: hero.getPath(), locals: { n: 2 }, fields: { coins: 3 } } });
    expect(control.paused).toBe(true);
    d.detach();
    expect(silkDebug().on).toBe(false);
  });

  it("script errors are sent once, with the node", async () => {
    const root = new Node();
    const n = new Node();
    n.name = "Bad";
    n.script = "scripts/bad.ts";
    root.addChild(n);
    await attachScripts(root, async () => ({ default: class extends Node { _process() { throw new Error("nope"); } } }) as never);
    const tree = new SceneTree(root, { mode: "play" });
    tree.start();
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    tree.tick(1 / 60);
    err.mockRestore();
    const { port, sent } = fakePort();
    const d = attachDebugger({ tree, getRoot: () => root, getScene: () => "x", port, control: { paused: false, stepping: false } });
    d.afterFrame();
    d.afterFrame();
    const errors = sent.filter((e) => e.t === "error");
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ error: { message: "nope" } });
    d.detach();
  });
});
