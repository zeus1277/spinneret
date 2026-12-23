import { describe, expect, it } from "vitest";
import { farLand } from "./lod";
import { minecraftGenerator, SEA } from "./worldgen";

describe("far land", () => {
  const gen = minecraftGenerator("7");
  const colors = ["#000", "#7a9a5a", "#3a7a3a", "#d8c890", "#ffffff", "#888888", "#3366cc"];
  const mat = { grass: 1, leaves: 2, sand: 3, snow: 4, stone: 5, water: 6 };
  it("reaches the far distance and leaves a hole where the full chunks are", () => {
    const g = farLand(gen, { x: 0, z: 0 }, 50, 300, 4, colors, mat);
    const p = g.getAttribute("position");
    let far = 0, inside = 0;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      far = Math.max(far, Math.hypot(x, z));
      if (Math.abs(x) < 45 && Math.abs(z) < 45) inside++;
    }
    expect(far).toBeGreaterThan(280);
    expect(inside).toBe(0);
    expect(g.index!.count).toBeGreaterThan(1000);
  });
  it("follows the world's own heights, with water flat at sea level", () => {
    const g = farLand(gen, { x: 0, z: 0 }, 10, 200, 4, colors, mat);
    const p = g.getAttribute("position");
    let below = 0, above = 0;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      if (y < SEA - 0.2) below++;
      if (y > SEA + 2) above++;
    }
    expect(below).toBe(0);
    expect(above).toBeGreaterThan(0);
  });
});
