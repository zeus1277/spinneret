import { describe, it, expect } from "vitest";
import { Node2D, Camera2D, Parallax2D, Sprite2D, SceneTree, camera2dView, parallaxCopies } from "../src/index";

describe("Camera2D.shake", () => {
  it("jiggles the view by up to `strength` pixels, fading out over `seconds`", () => {
    const root = new Node2D();
    const cam = new Camera2D();
    cam.current = true;
    root.addChild(cam);
    const tree = new SceneTree(root, { mode: "play" });
    tree.start();
    const still = camera2dView(cam, 100, 100);
    cam.shake(8, 0.5);
    let moved = false;
    for (let i = 0; i < 10; i++) {
      tree.tick(1 / 60);
      const v = camera2dView(cam, 100, 100);
      expect(Math.abs(v.left - still.left)).toBeLessThanOrEqual(8);
      expect(Math.abs(v.top - still.top)).toBeLessThanOrEqual(8);
      if (v.left !== still.left || v.top !== still.top) moved = true;
    }
    expect(moved).toBe(true);
    for (let i = 0; i < 40; i++) tree.tick(1 / 60);
    expect(camera2dView(cam, 100, 100)).toEqual(still);
    expect(cam.isShaking()).toBe(false);
  });
});

describe("Parallax2D", () => {
  const view = (left: number, top = 0) => ({ left, right: left + 320, top, bottom: top + 180 });

  it("moves at scrollScale of the camera's speed (0.5 = half as fast, looks farther away)", () => {
    const p = new Parallax2D();
    p.scrollScale = [0.5, 1];
    p.position.set(10, 0);
    p._engineStart();
    p.followView(view(0));
    expect(p.position.x).toBeCloseTo(10);
    p.followView(view(200));
    // The camera moved 200 px; the layer moves 100 px with it, so it scrolls past at half speed.
    expect(p.position.x).toBeCloseTo(110);
    expect(p.position.y).toBeCloseTo(0);
  });

  it("autoscroll keeps moving it (clouds), even with a still camera", () => {
    const root = new Node2D();
    const p = new Parallax2D();
    p.autoscroll = [-30, 0];
    root.addChild(p);
    const tree = new SceneTree(root, { mode: "play" });
    tree.start();
    for (let i = 0; i < 60; i++) tree.tick(1 / 60);
    p.followView(view(0));
    expect(p.position.x).toBeCloseTo(-30, 0);
  });

  it("repeatSize wraps it so it never runs out, with enough copies to cover the screen", () => {
    const p = new Parallax2D();
    p.repeatSize = [200, 0];
    p.scrollScale = [0, 0]; // a fixed backdrop
    p._engineStart();
    p.followView(view(1000));
    // Fixed to the screen: left edge of the first copy at or before the view's left edge.
    expect(p.position.x).toBeLessThanOrEqual(1000);
    expect(p.position.x).toBeGreaterThan(800);
    expect(p.copies.x).toBe(Math.ceil((1320 - p.position.x) / 200));
    // Sprites under it get drawn once per copy.
    const s = new Sprite2D();
    p.addChild(s);
    const offs = parallaxCopies(s);
    expect(offs.length).toBe(p.copies.x);
    expect(offs[1]).toEqual({ x: 200, y: 0 });
    expect(parallaxCopies(new Sprite2D())).toEqual([{ x: 0, y: 0 }]);
  });
});

describe("debug overlay helpers", () => {
  it("counts nodes and outlines collision shapes in world space", async () => {
    const { debugStats, collisionOutlines, CollisionShape2D, StaticBody2D } = await import("../src/index");
    const root = new Node2D();
    const body = new StaticBody2D();
    body.position.set(100, 50);
    const box = new CollisionShape2D();
    box.shape = { kind: "rect", size: [20, 10] };
    body.addChild(box);
    const ball = new CollisionShape2D();
    ball.shape = { kind: "circle", size: [8, 8] };
    ball.position.set(30, 0);
    body.addChild(ball);
    root.addChild(body);
    expect(debugStats(root).nodes).toBe(4);
    const lines = collisionOutlines(root);
    expect(lines).toHaveLength(2);
    // The box: a closed loop around (100, 50), 20 × 10.
    const xs = lines[0].points.map((p) => p.x);
    const ys = lines[0].points.map((p) => p.y);
    expect(Math.min(...xs)).toBeCloseTo(90);
    expect(Math.max(...xs)).toBeCloseTo(110);
    expect(Math.min(...ys)).toBeCloseTo(45);
    expect(Math.max(...ys)).toBeCloseTo(55);
    // The circle: every point 4 px from (130, 50).
    for (const p of lines[1].points) expect(Math.hypot(p.x - 130, p.y - 50)).toBeCloseTo(4);
    expect(lines[0].oneWay).toBe(false);
  });
});
