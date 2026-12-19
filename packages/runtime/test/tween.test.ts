import { describe, it, expect, vi } from "vitest";
import { Node, Node2D, Sprite2D, SceneTree, ease } from "../src/index";

function setup() {
  const root = new Node2D();
  const n = new Sprite2D();
  root.addChild(n);
  const tree = new SceneTree(root, { mode: "play" });
  tree.start();
  const run = (s: number) => {
    for (let t = 0; t < s - 1e-9; t += 1 / 60) tree.tick(1 / 60);
  };
  return { root, n, tree, run };
}

describe("tweens", () => {
  it("animates a number, a vector and a colour", () => {
    const { n, run } = setup();
    n.tween().to(n, { rotationDegrees: 90, modulate: "#000000" }, 1).to(n.position, { x: 100, y: 50 }, 1);
    run(0.5);
    expect(n.rotationDegrees).toBeCloseTo(45, 0);
    expect(n.modulate).toBe("#808080");
    run(1);
    expect(n.rotationDegrees).toBeCloseTo(90);
    expect(n.position.x).toBeCloseTo(50, 0);
    run(0.6);
    expect(n.position.toArray()).toEqual([100, 50]);
  });

  it("parallel steps run together; delay and call work; finished fires once", async () => {
    const { n, run } = setup();
    const called = vi.fn();
    const done = vi.fn();
    const t = n.tween().to(n.position, { x: 10 }, 0.5).parallel().to(n.position, { y: 20 }, 0.5).delay(0.25).call(called);
    t.finished.connect(done);
    run(0.5);
    expect(n.position.toArray()).toEqual([10, 20]);
    expect(called).not.toHaveBeenCalled();
    run(0.3);
    expect(called).toHaveBeenCalledTimes(1);
    run(1);
    expect(done).toHaveBeenCalledTimes(1);
    await expect(t.done).resolves.toBeUndefined();
  });

  it("eases change the shape of the motion", () => {
    expect(ease("linear", 0.5)).toBe(0.5);
    expect(ease("inQuad", 0.5)).toBeLessThan(0.5);
    expect(ease("outQuad", 0.5)).toBeGreaterThan(0.5);
    expect(ease("outBack", 0.8)).toBeGreaterThan(1);
    for (const e of ["inOutCubic", "outElastic", "outBounce"] as const) {
      expect(ease(e, 0)).toBeCloseTo(0);
      expect(ease(e, 1)).toBeCloseTo(1);
    }
  });

  it("loops", () => {
    const { n, run } = setup();
    n.tween().to(n.position, { x: 10 }, 0.5).to(n.position, { x: 0 }, 0.5).loop(2);
    run(1.25);
    expect(n.position.x).toBeCloseTo(5, 0);
    run(1);
    expect(n.position.x).toBeCloseTo(0);
  });

  it("stops quietly when its node is freed, and on kill()", () => {
    const { root, n, run } = setup();
    const err = vi.spyOn(console, "error");
    const t = n.tween().to(n.position, { x: 100 }, 1);
    run(0.2);
    n.queueFree();
    run(0.5);
    expect(n.position.x).toBeLessThan(30);
    expect(err).not.toHaveBeenCalled();
    const m = new Sprite2D();
    root.addChild(m);
    run(0.02);
    const k = m.tween().to(m.position, { x: 100 }, 1);
    run(0.2);
    k.kill();
    const x = m.position.x;
    run(0.5);
    expect(m.position.x).toBe(x);
    expect(t.isRunning()).toBe(false);
  });

  it("pauses with its node", () => {
    const { n, tree, run } = setup();
    n.tween().to(n.position, { x: 100 }, 1);
    tree.paused = true;
    run(0.5);
    expect(n.position.x).toBe(0);
    tree.paused = false;
    run(0.5);
    expect(n.position.x).toBeCloseTo(50, 0);
  });

  it("can't be used outside a running game", () => {
    const n = new Node();
    expect(() => n.tween().to(n, { name: "x" } as never, 1)).not.toThrow();
  });
});
