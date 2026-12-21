/** The living world: falling sand and gravel, flowing water, spreading fire, buckets. */
import { describe, it, expect } from "vitest";
import { VoxelGrid, MATERIALS as M, flatGenerator } from "./grid";
import { Simulation } from "./sim";
import { box } from "./shapes";

const flat = () => new VoxelGrid({ generator: flatGenerator(40) }); // ground top at y 39
function settle(sim: Simulation, max = 2000) {
  let n = 0;
  while (sim.activeCount > 0 && n < max) {
    sim.tick();
    n++;
  }
  return n;
}
function count(g: VoxelGrid, m: number, a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) {
  let n = 0;
  for (const v of box(a, b)) if (g.get(v.x, v.y, v.z) === m) n++;
  return n;
}

describe("Simulation", () => {
  it("sand falls and settles into a sloped pile", () => {
    const g = flat();
    const sim = new Simulation(g, { seed: 1 });
    const col = box({ x: 10, y: 50, z: 10 }, { x: 10, y: 69, z: 10 }); // a 20-voxel column in the air
    g.apply(col, M.sand);
    sim.wakeList(col);
    const ticks = settle(sim);
    expect(sim.activeCount).toBe(0); // went still
    expect(ticks).toBeLessThan(500);
    expect(count(g, M.sand, { x: 0, y: 40, z: 0 }, { x: 20, y: 70, z: 20 })).toBe(20); // nothing lost
    expect(g.get(10, 50, 10)).toBe(0);
    expect(g.get(10, 40, 10)).toBe(M.sand);
    let tallest = 0;
    for (let y = 40; y < 70; y++) if (g.get(10, y, 10) === M.sand) tallest = y - 39;
    expect(tallest).toBeLessThan(8); // spread into a pile, not a column
  });

  it("gravel falls straight down and keeps a steep stack", () => {
    const g = flat();
    const sim = new Simulation(g, { seed: 1 });
    const col = box({ x: 5, y: 45, z: 5 }, { x: 5, y: 52, z: 5 });
    g.apply(col, M.gravel);
    sim.wakeList(col);
    settle(sim);
    for (let y = 40; y < 48; y++) expect(g.get(5, y, 5)).toBe(M.gravel);
    expect(g.get(5, 48, 5)).toBe(0);
  });

  it("water falls, spreads out in a basin, levels, goes still, and none is lost", () => {
    const g = flat();
    const sim = new Simulation(g, { seed: 2 });
    // a basin 9 × 9 inside, walls 4 high
    g.apply(box({ x: 0, y: 40, z: 0 }, { x: 10, y: 43, z: 10 }, { hollow: true }), M.stone);
    g.apply(box({ x: 1, y: 41, z: 1 }, { x: 9, y: 44, z: 9 }), 0); // open the inside and the top
    const drop = box({ x: 5, y: 45, z: 5 }, { x: 6, y: 53, z: 6 }); // 36 water voxels falling in
    g.apply(drop, M.water);
    sim.wakeList(drop);
    settle(sim, 3000);
    expect(sim.activeCount).toBe(0);
    expect(count(g, M.water, { x: 0, y: 40, z: 0 }, { x: 10, y: 60, z: 10 })).toBe(36);
    // spread over the basin floor (81 cells): no water stacked 2 high anywhere
    expect(count(g, M.water, { x: 1, y: 42, z: 1 }, { x: 9, y: 50, z: 9 })).toBe(0);
  });

  it("water pours over an edge and down into a hole", () => {
    const g = flat();
    const sim = new Simulation(g, { seed: 3 });
    g.apply(box({ x: 20, y: 30, z: 20 }, { x: 22, y: 39, z: 22 }), 0); // a 3 × 3 hole, 10 deep
    const pool = box({ x: 15, y: 40, z: 20 }, { x: 19, y: 40, z: 22 }); // a sheet of water beside it
    g.apply(pool, M.water);
    sim.wakeList(pool);
    settle(sim, 3000);
    expect(count(g, M.water, { x: 20, y: 30, z: 20 }, { x: 22, y: 39, z: 22 })).toBeGreaterThan(5);
    expect(count(g, M.water, { x: 0, y: 30, z: 0 }, { x: 40, y: 45, z: 40 })).toBe(15);
  });

  it("a lake stays smooth when water drains into a hole under it: the shore drops instead", () => {
    const g = flat();
    const sim = new Simulation(g, { seed: 11 });
    g.apply(box({ x: 0, y: 36, z: 0 }, { x: 23, y: 39, z: 23 }), M.water); // a lake 24 × 24, 4 deep
    const hole = box({ x: 10, y: 32, z: 10 }, { x: 12, y: 35, z: 12 }); // dig 36 voxels out of the lake bed
    g.apply(hole, 0);
    sim.wakeList(hole);
    settle(sim, 4000);
    expect(sim.activeCount).toBe(0);
    expect(count(g, M.water, { x: 0, y: 30, z: 0 }, { x: 23, y: 39, z: 23 })).toBe(24 * 24 * 4); // nothing lost
    expect(count(g, M.water, { x: 10, y: 32, z: 10 }, { x: 12, y: 35, z: 12 })).toBe(36); // the hole filled
    expect(count(g, M.water, { x: 3, y: 39, z: 3 }, { x: 20, y: 39, z: 20 })).toBe(18 * 18); // no pits in the middle of the surface
  });

  it("sand sinks through water (they swap)", () => {
    const g = flat();
    const sim = new Simulation(g, { seed: 4 });
    g.apply(box({ x: 30, y: 36, z: 30 }, { x: 30, y: 39, z: 30 }), 0);
    g.apply(box({ x: 30, y: 36, z: 30 }, { x: 30, y: 39, z: 30 }), M.water); // a water well 4 deep, walled by ground
    g.set(30, 40, 30, M.sand);
    sim.wake(30, 40, 30);
    settle(sim);
    expect(g.get(30, 36, 30)).toBe(M.sand);
    expect(count(g, M.water, { x: 25, y: 36, z: 25 }, { x: 35, y: 45, z: 35 })).toBe(4);
  });

  it("fire spreads through wood, planks and leaves, burns them away, and leaves stone alone", () => {
    const g = flat();
    const sim = new Simulation(g, { seed: 5 });
    const hut = box({ x: 40, y: 40, z: 40 }, { x: 46, y: 44, z: 46 }, { hollow: true });
    g.apply(hut, M.planks);
    g.apply(box({ x: 50, y: 40, z: 40 }, { x: 52, y: 42, z: 42 }), M.stone); // a stone block 4 voxels away
    expect(sim.ignite(43, 45, 43)).toBe(true); // a spark on the roof
    settle(sim, 5000);
    expect(sim.activeCount).toBe(0);
    expect(count(g, M.planks, { x: 40, y: 40, z: 40 }, { x: 46, y: 44, z: 46 })).toBeLessThan(hut.length * 0.2);
    expect(count(g, M.fire, { x: 30, y: 30, z: 30 }, { x: 60, y: 60, z: 60 })).toBe(0); // burnt out
    expect(count(g, M.stone, { x: 50, y: 40, z: 40 }, { x: 52, y: 42, z: 42 })).toBe(27);
    expect(g.get(43, 39, 43)).toBe(M.grass); // grass doesn't burn
  });

  it("fire with nothing to burn dies quickly; water puts fire out", () => {
    const g = flat();
    const sim = new Simulation(g, { seed: 6 });
    sim.ignite(5, 40, 5);
    expect(g.get(5, 40, 5)).toBe(M.fire);
    expect(settle(sim)).toBeLessThan(40);
    expect(g.get(5, 40, 5)).toBe(0);
    g.apply(box({ x: 10, y: 40, z: 10 }, { x: 14, y: 44, z: 14 }), M.wood);
    sim.ignite(12, 45, 12);
    g.set(12, 46, 12, M.water); // water right on it
    sim.wake(12, 46, 12);
    sim.tick();
    sim.tick();
    expect(count(g, M.fire, { x: 0, y: 30, z: 0 }, { x: 20, y: 60, z: 20 })).toBe(0);
  });

  it("bedrock is never changed; the simulation stays inside drawn chunks", () => {
    const g = flat();
    const sim = new Simulation(g, { seed: 7, canUse: (x, y, z) => x >= 0 && x < 32 && z >= 0 && z < 32 });
    g.apply(box({ x: 3, y: 2, z: 3 }, { x: 3, y: 39, z: 3 }), 0); // a shaft down to bedrock
    g.set(3, 45, 3, M.sand);
    sim.wake(3, 45, 3);
    settle(sim);
    expect(g.get(3, 2, 3)).toBe(M.sand);
    expect(g.get(3, 1, 3)).toBe(M.bedrock);
    // water at the edge of what's drawn doesn't reach into the next chunk (it waits)
    const before = g.loadedChunks().length;
    g.apply(box({ x: 31, y: 40, z: 5 }, { x: 31, y: 44, z: 5 }), M.water);
    sim.wakeList(box({ x: 31, y: 40, z: 5 }, { x: 31, y: 44, z: 5 }));
    settle(sim, 500);
    expect(g.loadedChunks().length).toBe(before);
    expect(g.get(32, 40, 5)).toBe(0);
    expect(sim.waitingCount).toBeGreaterThan(0);
  });

  it("buckets: scoop takes water from the top of a pool; pour puts it down; the amount is kept", () => {
    const g = flat();
    const sim = new Simulation(g, { seed: 8 });
    g.apply(box({ x: 10, y: 30, z: 10 }, { x: 15, y: 39, z: 15 }), M.water); // a pond 6 × 6 × 10 = 360
    expect(sim.scoop(12, 39, 12, 64)).toBe(64);
    expect(count(g, M.water, { x: 10, y: 30, z: 10 }, { x: 15, y: 39, z: 15 })).toBe(296);
    expect(count(g, M.water, { x: 10, y: 39, z: 10 }, { x: 15, y: 39, z: 15 })).toBe(0); // the whole top layer (36)…
    expect(count(g, M.water, { x: 10, y: 38, z: 10 }, { x: 15, y: 38, z: 15 })).toBe(8); // …and part of the next
    expect(sim.scoop(50, 50, 50, 64)).toBe(0); // no water there
    expect(sim.pour(30, 40, 30, 64)).toBe(64);
    settle(sim, 3000);
    expect(count(g, M.water, { x: 0, y: 40, z: 0 }, { x: 60, y: 50, z: 60 })).toBe(64);
  });

  it("caps the work per tick and saves what's still moving", () => {
    const g = flat();
    const sim = new Simulation(g, { seed: 9, maxUpdates: 100 });
    const lots = box({ x: 0, y: 60, z: 0 }, { x: 9, y: 69, z: 9 }); // 1000 sand voxels
    g.apply(lots, M.sand);
    sim.wakeList(lots);
    sim.tick();
    expect(sim.lastUpdates).toBeLessThanOrEqual(100);
    const saved = sim.save();
    const again = new Simulation(g, { seed: 9 });
    again.load(saved);
    expect(again.activeCount).toBe(sim.activeCount);
  });
});
