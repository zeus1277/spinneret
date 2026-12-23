/** Voxel World's data: tiny voxels in chunks, a made-from-a-seed world, edits, save/load. */
import { describe, it, expect } from "vitest";
import { VoxelGrid, CHUNK, VOXEL, MATERIALS, WATER_LEVEL, materialId, standardGenerator, flatGenerator, chunkKey } from "./grid";

describe("VoxelGrid", () => {
  it("is 0.25 m voxels in 32-voxel chunks; air is 0", () => {
    expect(VOXEL).toBe(0.25);
    expect(CHUNK).toBe(32);
    expect(MATERIALS.air).toBe(0);
    expect(materialId("stone")).toBe(MATERIALS.stone);
    expect(() => materialId("cheese")).toThrow(/no material "cheese"/);
  });

  it("makes chunks from the generator when first needed, and reads across chunks", () => {
    const g = new VoxelGrid({ generator: flatGenerator(40) });
    expect(g.get(0, 39, 0)).toBe(MATERIALS.grass);
    expect(g.get(0, 40, 0)).toBe(0);
    expect(g.get(-1, 30, -70)).toBe(MATERIALS.dirt);
    expect(g.get(5, 1, 5)).toBe(MATERIALS.bedrock);
    expect(g.get(0, -1, 0)).toBe(MATERIALS.bedrock); // below the world counts as solid
    expect(g.get(0, g.height, 0)).toBe(0); // above it is air
    expect(chunkKey(-1, 30, -70)).toBe("-1,0,-3");
  });

  it("set changes one voxel and says which chunks to redraw (neighbours too on an edge)", () => {
    const g = new VoxelGrid({ generator: flatGenerator(40) });
    expect(g.set(5, 45, 5, MATERIALS.brick)).toEqual(["0,1,0"]);
    expect(g.get(5, 45, 5)).toBe(MATERIALS.brick);
    const edge = g.set(31, 40, 0, MATERIALS.brick);
    expect(edge).toContain("0,1,0");
    expect(edge).toContain("1,1,0");
    expect(edge).toContain("0,1,-1");
    expect(edge).toContain("1,1,-1");
    expect(g.set(5, 45, 5, MATERIALS.brick)).toEqual([]); // no change, nothing to redraw
  });

  it("bedrock can't be changed and nothing goes outside the world", () => {
    const g = new VoxelGrid({ generator: flatGenerator(40) });
    expect(g.set(3, 0, 3, 0)).toEqual([]);
    expect(g.set(3, 1, 3, MATERIALS.stone)).toEqual([]);
    expect(g.get(3, 1, 3)).toBe(MATERIALS.bedrock);
    expect(g.set(3, -5, 3, 0)).toEqual([]);
    expect(g.set(3, g.height + 2, 3, MATERIALS.stone)).toEqual([]);
  });

  it("apply sets a list of voxels (or removes them with 0) and returns every chunk to redraw once", () => {
    const g = new VoxelGrid({ generator: flatGenerator(40) });
    const list = [];
    for (let x = 28; x < 36; x++) list.push({ x, y: 41, z: 4 });
    const keys = g.apply(list, MATERIALS.planks);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toContain("0,1,0");
    expect(keys).toContain("1,1,0");
    expect(g.get(35, 41, 4)).toBe(MATERIALS.planks);
    g.apply([{ x: 2, y: 1, z: 2 }, { x: 2, y: 39, z: 2 }], 0);
    expect(g.get(2, 1, 2)).toBe(MATERIALS.bedrock);
    expect(g.get(2, 39, 2)).toBe(0);
  });

  it("topAt finds the highest solid voxel in a column", () => {
    const g = new VoxelGrid({ generator: flatGenerator(40) });
    expect(g.topAt(7, 7)).toBe(39);
    g.set(7, 60, 7, MATERIALS.stone);
    expect(g.topAt(7, 7)).toBe(60);
  });

  it("forgets far chunks it didn't change, keeps the ones it did", () => {
    const g = new VoxelGrid({ generator: flatGenerator(40) });
    g.get(0, 0, 0);
    g.get(100, 0, 0);
    g.set(100, 45, 0, MATERIALS.brick);
    g.unloadExcept(new Set(["0,0,0"]));
    expect(g.loadedChunks().sort()).toEqual(["0,0,0", "3,1,0"]);
    expect(g.get(100, 45, 0)).toBe(MATERIALS.brick);
  });

  it("saves only what changed and loads it back into a fresh world", () => {
    const g = new VoxelGrid({ generator: flatGenerator(40) });
    g.set(3, 50, 3, MATERIALS.glass);
    g.set(3, 39, 3, 0);
    g.set(200, 40, -90, MATERIALS.brick);
    const data = JSON.parse(JSON.stringify(g.save()));
    expect(Object.keys(data.chunks).length).toBe(2); // y 50 and 39 share a chunk
    const h = new VoxelGrid({ generator: flatGenerator(40) });
    h.load(data);
    expect(h.get(3, 50, 3)).toBe(MATERIALS.glass);
    expect(h.get(3, 39, 3)).toBe(0);
    expect(h.get(200, 40, -90)).toBe(MATERIALS.brick);
    expect(h.get(4, 39, 4)).toBe(MATERIALS.grass);
    expect(JSON.stringify(data).length).toBeLessThan(3000); // run-length encoded
  });

  it("the standard world: same seed same world; bedrock at the bottom, layers, caves and several biomes", () => {
    const gen = standardGenerator("valley");
    const again = standardGenerator("valley");
    const a = new VoxelGrid({ generator: gen, height: 384 });
    const tops = new Set<number>();
    const biomes = new Set<number>();
    for (let x = -4000; x <= 4000; x += 100)
      for (let z = -4000; z <= 4000; z += 100) {
        const c = gen.columnAt(x, z);
        expect(c).toEqual(again.columnAt(x, z));
        tops.add(c.top);
        biomes.add(c.biome);
        expect(c.top).toBeGreaterThan(8);
        expect(c.top).toBeLessThan(a.height);
      }
    expect(tops.size).toBeGreaterThan(30); // hilly
    expect(biomes.size).toBeGreaterThanOrEqual(8); // oceans, plains, forests, deserts, mountains…
    for (const t of tops) expect(t % 4).toBe(3); // the ground is made of whole 1 m blocks
    for (const [x, z] of [[0, 0], [400, -300], [-900, 1200]]) {
      const t = a.topAt(x, z);
      expect(a.get(x, 0, z)).toBe(MATERIALS.bedrock);
      expect(a.get(x, t, z)).toBeGreaterThan(0);
      expect(a.get(x, t + 40, z) === 0 || a.get(x, t + 40, z) === MATERIALS.leaves || a.get(x, t + 40, z) === MATERIALS.wood).toBe(true);
    }
    // somewhere underground is a cave (air below the surface)
    let air = 0;
    for (let x = 0; x < 64; x += 2) for (let z = 0; z < 64; z += 2) for (let y = 6; y < gen.columnAt(x, z).top - 12; y += 2) if (!a.get(x, y, z)) air++;
    expect(air).toBeGreaterThan(0);
  });

  it("the standard world has lakes: low ground fills with still water up to the water level, with sand beaches", () => {
    const gen = standardGenerator("valley");
    const g = new VoxelGrid({ generator: gen });
    let lakes = 0, land = 0;
    for (let x = -3000; x <= 3000; x += 150)
      for (let z = -3000; z <= 3000; z += 150) {
        const c = gen.columnAt(x, z);
        if (c.top < WATER_LEVEL) lakes++;
        else land++;
      }
    expect(lakes).toBeGreaterThan(0);
    expect(land).toBeGreaterThan(lakes * 2); // mostly land
    // find one lake column and check it
    for (let x = -3000; x <= 3000; x += 50)
      for (let z = -3000; z <= 3000; z += 50) {
        const c = gen.columnAt(x, z);
        if (c.top >= WATER_LEVEL - 2) continue;
        expect(g.get(x, WATER_LEVEL, z)).toBe(MATERIALS.water);
        expect(g.get(x, WATER_LEVEL + 1, z)).toBe(0);
        expect(g.get(x, c.top + 1, z)).toBe(MATERIALS.water);
        expect([MATERIALS.sand, MATERIALS.gravel, MATERIALS.clay, MATERIALS.stone, MATERIALS.dirt]).toContain(g.get(x, c.top, z));
        return;
      }
    throw new Error("no lake found");
  });

  it("makes a chunk quickly", () => {
    const g = new VoxelGrid({ generator: standardGenerator("speed") });
    const t = performance.now();
    for (let cx = 0; cx < 4; cx++) for (let cy = 0; cy < 4; cy++) g.chunk(cx, cy, 0);
    expect((performance.now() - t) / 16).toBeLessThan(25);
  });
});
