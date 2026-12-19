import { describe, it, expect, vi } from "vitest";
import { ParticleSim, Particles2D, Particles3D, Node2D, Sprite2D, SceneTree, collectDrawables, serializeScene, deserializeScene, type EmitterSettings } from "../src/index";
import * as THREE from "three";

const base = (over: Partial<EmitterSettings> = {}): EmitterSettings => ({
  amount: 10,
  lifetime: 1,
  oneShot: false,
  explosiveness: 0,
  direction: [0, -1],
  spread: 0,
  speedMin: 100,
  speedMax: 100,
  gravity: [0, 0],
  damping: 0,
  radius: 0,
  ...over,
});
const origin2 = [0, 0];
const alive = (s: ParticleSim) => Array.from(s.life).filter((l) => l >= 0).length;

describe("ParticleSim", () => {
  it("is repeatable with a seed", () => {
    const a = new ParticleSim(2, 7), b = new ParticleSim(2, 7);
    for (const s of [a, b]) for (let i = 0; i < 30; i++) s.update(1 / 60, base({ spread: 90, speedMin: 50 }), true, origin2, [0, -1]);
    expect(Array.from(a.pos)).toEqual(Array.from(b.pos));
  });

  it("emits `amount` particles over one lifetime", () => {
    const s = new ParticleSim(2, 1);
    s.update(0.25, base(), true, origin2, [0, -1]);
    expect(alive(s)).toBe(3); // spawned at 0, 0.1, 0.2
    for (let i = 0; i < 7; i++) s.update(0.1, base(), true, origin2, [0, -1]);
    expect(alive(s)).toBe(10);
  });

  it("explosiveness 1 spawns them all at once", () => {
    const s = new ParticleSim(2, 1);
    s.update(0.01, base({ explosiveness: 1 }), true, origin2, [0, -1]);
    expect(alive(s)).toBe(10);
  });

  it("moves particles along the direction, with gravity", () => {
    const s = new ParticleSim(2, 1);
    const cfg = base({ amount: 1, explosiveness: 1, gravity: [0, 200] });
    s.update(0.001, cfg, true, [10, 20], [0, -1]);
    for (let i = 0; i < 30; i++) s.update(1 / 60, cfg, true, [10, 20], [0, -1]);
    expect(s.pos[0]).toBeCloseTo(10);
    // up 100 px/s for 0.5s, pulled down by gravity: 20 - 50 + 0.5*200*0.25 = -5
    expect(s.pos[1]).toBeGreaterThan(-10);
    expect(s.pos[1]).toBeLessThan(0);
  });

  it("one-shot finishes once every particle has died", () => {
    const s = new ParticleSim(2, 1);
    const cfg = base({ oneShot: true, explosiveness: 1, lifetime: 0.5 });
    s.update(0.01, cfg, true, origin2, [0, -1]);
    expect(s.finished).toBe(false);
    for (let i = 0; i < 60; i++) s.update(1 / 60, cfg, true, origin2, [0, -1]);
    expect(s.finished).toBe(true);
    expect(alive(s)).toBe(0);
    s.restart();
    expect(s.finished).toBe(false);
  });

  it("doesn't break with zero particles or zero lifetime", () => {
    const s = new ParticleSim(3, 1);
    s.update(0.1, base({ amount: 0 }), true, [0, 0, 0], [0, 1, 0]);
    s.update(0.1, base({ lifetime: 0 }), true, [0, 0, 0], [0, 1, 0]);
    expect(Array.from(s.pos).some(Number.isNaN)).toBe(false);
  });
});

describe("Particles2D", () => {
  it("a one-shot burst says it's finished once, and stops emitting", () => {
    const root = new Node2D();
    const p = new Particles2D();
    p.oneShot = true;
    p.explosiveness = 1;
    p.lifetime = 0.3;
    root.addChild(p);
    const tree = new SceneTree(root, { mode: "play" });
    const done = vi.fn();
    p.finished.connect(done);
    tree.start();
    for (let i = 0; i < 40; i++) tree.tick(1 / 60);
    expect(done).toHaveBeenCalledTimes(1);
    expect(p.emitting).toBe(false);
    p.restart();
    expect(p.emitting).toBe(true);
  });

  it("is drawn in zIndex order with sprites", () => {
    const root = new Node2D();
    const tex = new THREE.Texture();
    (tex as unknown as { image: unknown }).image = { width: 4, height: 4 };
    const back = new Sprite2D();
    back.textureObject = tex;
    back.zIndex = -1;
    const front = new Sprite2D();
    front.textureObject = tex;
    front.zIndex = 2;
    const fx = new Particles2D();
    fx.zIndex = 1;
    root.addChild(front);
    root.addChild(fx);
    root.addChild(back);
    expect(collectDrawables(root)).toEqual([back, fx, front]);
  });

  it("saves its settings", () => {
    const p = new Particles2D();
    p.amount = 33;
    p.gravity = [0, 50];
    p.colorEnd = "#ff0000";
    const copy = deserializeScene(serializeScene(p)) as Particles2D;
    expect([copy.amount, copy.gravity, copy.colorEnd]).toEqual([33, [0, 50], "#ff0000"]);
  });
});

describe("Particles3D", () => {
  it("simulates in play mode", () => {
    const p = new Particles3D();
    p.explosiveness = 1;
    const tree = new SceneTree(p, { mode: "play" });
    tree.start();
    tree.tick(0.1);
    expect(p.aliveCount()).toBe(p.amount);
  });
});

describe("particle rotation and flipbooks", () => {
  it("spawns at an angle in range and spins", async () => {
    const { frameFor } = await import("../src/index");
    const s = new ParticleSim(2, 3);
    const cfg = base({ amount: 20, explosiveness: 1, angleMin: 10, angleMax: 20, spinMin: 90, spinMax: 90 });
    s.update(0.001, cfg, true, origin2, [0, -1]);
    for (let i = 0; i < 20; i++) {
      const deg = (s.rot[i] * 180) / Math.PI;
      expect(deg).toBeGreaterThanOrEqual(10);
      expect(deg).toBeLessThanOrEqual(20);
    }
    const before = s.rot[0];
    s.update(0.5, cfg, true, origin2, [0, -1]);
    expect(((s.rot[0] - before) * 180) / Math.PI).toBeCloseTo(45, 0);
    expect(frameFor(0, 4)).toBe(0);
    expect(frameFor(0.5, 4)).toBe(2);
    expect(frameFor(0.999, 4)).toBe(3);
    expect(frameFor(1, 4)).toBe(3);
    expect(frameFor(0.7, 1)).toBe(0);
  });

  it("saves flipbook and spin settings", () => {
    const p = new Particles2D();
    p.hframes = 4;
    p.animate = true;
    p.spinMax = 180;
    const copy = deserializeScene(serializeScene(p)) as Particles2D;
    expect([copy.hframes, copy.animate, copy.spinMax]).toEqual([4, true, 180]);
  });
});
