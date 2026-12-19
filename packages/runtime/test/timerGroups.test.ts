import { describe, it, expect, vi } from "vitest";
import { Node, Node2D, Timer, SceneTree, Game, createGameRuntime, serializeScene, deserializeScene } from "../src/index";

function run(root: Node) {
  const tree = new SceneTree(root, { mode: "play" });
  tree.start();
  return tree;
}

describe("Timer", () => {
  it("fires timeout after waitTime, repeating unless oneShot", () => {
    const root = new Node();
    const t = new Timer();
    t.waitTime = 0.5;
    t.autostart = true;
    root.addChild(t);
    const fired = vi.fn();
    t.timeout.connect(fired);
    const tree = run(root);
    for (let i = 0; i < 31; i++) tree.tick(1 / 60);
    expect(fired).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 30; i++) tree.tick(1 / 60);
    expect(fired).toHaveBeenCalledTimes(2);
  });

  it("oneShot stops; start(seconds) restarts; stop() stops; pausing pauses it", () => {
    const root = new Node();
    const t = new Timer();
    t.oneShot = true;
    root.addChild(t);
    const fired = vi.fn();
    t.timeout.connect(fired);
    const tree = run(root);
    expect(t.isStopped()).toBe(true);
    t.start(0.25);
    expect(t.timeLeft).toBeCloseTo(0.25);
    tree.paused = true;
    for (let i = 0; i < 30; i++) tree.tick(1 / 60);
    expect(fired).not.toHaveBeenCalled();
    tree.paused = false;
    for (let i = 0; i < 30; i++) tree.tick(1 / 60);
    expect(fired).toHaveBeenCalledTimes(1);
    expect(t.isStopped()).toBe(true);
    t.start();
    t.stop();
    for (let i = 0; i < 90; i++) tree.tick(1 / 60);
    expect(fired).toHaveBeenCalledTimes(1);
  });

  it("saves its settings", () => {
    const t = new Timer();
    t.waitTime = 3;
    t.oneShot = true;
    const c = deserializeScene(serializeScene(t)) as Timer;
    expect([c.waitTime, c.oneShot]).toEqual([3, true]);
  });
});

describe("groups and findChild", () => {
  it("nodes join and leave groups; groups are saved", () => {
    const n = new Node2D();
    n.addToGroup("enemies");
    n.addToGroup("flying");
    expect(n.isInGroup("enemies")).toBe(true);
    n.removeFromGroup("flying");
    expect(n.groups).toBe("enemies");
    const c = deserializeScene(serializeScene(n));
    expect(c.isInGroup("enemies")).toBe(true);
    // Not saved when empty
    expect(serializeScene(new Node2D()).root.props).not.toHaveProperty("groups");
  });

  it("Game.getNodesInGroup finds them in the running game", async () => {
    const rt = await createGameRuntime({ fetchJSON: async () => null, loadScript: async () => ({ default: Node }), ensurePhysics: async () => {} });
    const a = new Node2D();
    a.groups = "coins, shiny";
    const b = new Node2D();
    b.addToGroup("coins");
    rt.root.addChild(a);
    a.addChild(b);
    expect(Game.getNodesInGroup("coins")).toEqual([a, b]);
    expect(Game.getNodesInGroup("shiny")).toEqual([a]);
  });

  it("findChild searches below, by name", () => {
    const root = new Node();
    const a = new Node();
    a.name = "A";
    const deep = new Node();
    deep.name = "Deep";
    a.addChild(deep);
    root.addChild(a);
    expect(root.findChild("Deep")).toBe(deep);
    expect(root.findChild("Deep", false)).toBeNull();
    expect(root.findChild("A", false)).toBe(a);
  });
});
