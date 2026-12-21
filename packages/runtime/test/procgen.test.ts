import { describe, it, expect } from "vitest";
import { Rng, Noise, noiseMap } from "../src/index";

describe("Rng", () => {
  it("the same seed gives the same numbers; different seeds differ", () => {
    const a = new Rng(42), b = new Rng(42), c = new Rng("forest");
    const xs = [a.next(), a.next(), a.next()];
    expect([b.next(), b.next(), b.next()]).toEqual(xs);
    expect(c.next()).not.toBe(xs[0]);
    expect(new Rng("forest").next()).toBe(new Rng("forest").next());
  });

  it("int includes both ends, range stays inside, chance and pick and shuffle", () => {
    const r = new Rng(1);
    const ints = new Set(Array.from({ length: 500 }, () => r.int(1, 6)));
    expect([...ints].sort()).toEqual([1, 2, 3, 4, 5, 6]);
    for (let i = 0; i < 200; i++) {
      const v = r.range(2, 3);
      expect(v).toBeGreaterThanOrEqual(2);
      expect(v).toBeLessThan(3);
    }
    expect(r.chance(0)).toBe(false);
    expect(r.chance(1)).toBe(true);
    expect(["a", "b", "c"]).toContain(r.pick(["a", "b", "c"]));
    expect(r.pick([])).toBeNull();
    const list = [1, 2, 3, 4, 5];
    const shuffled = r.shuffle(list);
    expect(shuffled.slice().sort()).toEqual([1, 2, 3, 4, 5]);
    expect(list).toEqual([1, 2, 3, 4, 5]); // the original isn't changed
  });
});

describe("Noise", () => {
  it("is smooth, stays in -1..1 and repeats for a seed", () => {
    const n = new Noise(7);
    let min = 1, max = -1;
    for (let i = 0; i < 2000; i++) {
      const v = n.get(i * 0.137, i * 0.071);
      min = Math.min(min, v);
      max = Math.max(max, v);
    }
    expect(min).toBeGreaterThanOrEqual(-1);
    expect(max).toBeLessThanOrEqual(1);
    expect(max - min).toBeGreaterThan(0.8); // it actually varies
    // smooth: nearby points are close
    expect(Math.abs(n.get(3.2, 4.1) - n.get(3.21, 4.1))).toBeLessThan(0.05);
    expect(new Noise(7).get(1.5, 2.5)).toBe(n.get(1.5, 2.5));
    expect(new Noise(8).get(1.5, 2.5)).not.toBe(n.get(1.5, 2.5));
  });

  it("fbm adds detail and stays in -1..1", () => {
    const n = new Noise("hills");
    for (let i = 0; i < 300; i++) {
      const v = n.fbm(i * 0.31, i * 0.17, { octaves: 5 });
      expect(Math.abs(v)).toBeLessThanOrEqual(1);
    }
  });

  it("noiseMap makes rows of 0..1 values, the same for the same seed", () => {
    const m = noiseMap(20, 10, { seed: 3, scale: 8, octaves: 3 });
    expect(m).toHaveLength(10);
    expect(m[0]).toHaveLength(20);
    for (const row of m) for (const v of row) expect(v >= 0 && v <= 1).toBe(true);
    expect(noiseMap(20, 10, { seed: 3, scale: 8, octaves: 3 })).toEqual(m);
  });
});

describe("3D noise (caves)", () => {
  it("get3d is smooth, -1..1, repeats per seed; fbm3d layers it", () => {
    const n = new Noise(5);
    let min = 1, max = -1;
    for (let i = 0; i < 3000; i++) {
      const v = n.get3d(i * 0.13, i * 0.07, i * 0.05);
      min = Math.min(min, v);
      max = Math.max(max, v);
      expect(Math.abs(n.fbm3d(i * 0.2, i * 0.1, i * 0.3, { octaves: 3 }))).toBeLessThanOrEqual(1);
    }
    expect(min).toBeGreaterThanOrEqual(-1);
    expect(max).toBeLessThanOrEqual(1);
    expect(max - min).toBeGreaterThan(0.8);
    expect(Math.abs(n.get3d(1.2, 3.4, 5.6) - n.get3d(1.21, 3.4, 5.6))).toBeLessThan(0.05);
    expect(new Noise(5).get3d(1.5, 2.5, 3.5)).toBe(n.get3d(1.5, 2.5, 3.5));
  });
});
