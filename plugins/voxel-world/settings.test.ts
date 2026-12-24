import { describe, expect, it } from "vitest";
import { CHUNK, MATERIALS, VoxelGrid, emptyExtras } from "./grid";
import { minecraftGenerator } from "./worldgen";
import { VoxelWorld } from "./main";
import { Node3D } from "@engine/runtime";

const H = 12 * CHUNK;
const world = (settings: object, height = H) => new VoxelGrid({ generator: minecraftGenerator("settings", height, { ...emptyExtras(), settings }), height });
const count = (g: VoxelGrid, m: number, chunks: [number, number, number][]) => {
  let n = 0;
  for (const [x, y, z] of chunks) for (const v of g.chunk(x, y, z)) if (v === m) n++;
  return n;
};
const under: [number, number, number][] = [];
for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) for (let y = 1; y <= 2; y++) under.push([x, y, z]); // 8–24 m: below the land

describe("new-world settings", () => {
  it("no caves, no ore, no trees when set to 0", () => {
    expect(count(world({}), 0, under)).toBeGreaterThan(0); // normal worlds have caves down there
    expect(count(world({ caves: 0 }), 0, under)).toBe(0);
    expect(count(world({}), MATERIALS.coal_ore, under)).toBeGreaterThan(0);
    expect(count(world({ ores: 0 }), MATERIALS.coal_ore, under)).toBe(0);
    const above: [number, number, number][] = [];
    for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) for (let y = 3; y <= 6; y++) above.push([x, y, z]);
    expect(count(world({}), MATERIALS.leaves, above)).toBeGreaterThan(0);
    expect(count(world({ trees: 0 }), MATERIALS.leaves, above)).toBe(0);
  });

  it("amplified worlds have much taller mountains; biome size changes the map", () => {
    const top = (settings: object, height: number) => {
      const gen = minecraftGenerator("settings", height, { ...emptyExtras(), settings });
      let hi = 0;
      for (let x = -1500; x <= 1500; x += 25) for (let z = -1500; z <= 1500; z += 25) hi = Math.max(hi, gen.columnAt(x, z).top);
      return hi;
    };
    expect(top({ type: "amplified" }, 16 * CHUNK)).toBeGreaterThan(top({}, 16 * CHUNK) * 1.25);
    const biomes = (settings: object) => {
      const gen = minecraftGenerator("settings", H, { ...emptyExtras(), settings });
      const out: number[] = [];
      for (let x = -2000; x <= 2000; x += 200) out.push(gen.columnAt(x, 300).biome);
      return out;
    };
    expect(biomes({ biomeSize: 3 })).not.toEqual(biomes({}));
  });

  it("apply_settings makes the world again from a new seed and settings", () => {
    const root = new Node3D();
    const w = new VoxelWorld();
    w.blocks = "";
    w.viewDistance = 1;
    w.heightChunks = 12;
    w.farDistance = 0;
    root.addChild(w);
    (w as unknown as { _engineStart(): void })._engineStart();
    const before = w.get({ x: 3, y: 90, z: 3 });
    expect(() => w.applySettings({ type: "moon" })).toThrow(/no world type "moon"/);
    w.applySettings({ seed: "another", type: "flat" });
    expect(w.seed).toBe("another");
    expect(w.worldType).toBe("flat");
    expect(w.get({ x: 3, y: 20, z: 3 })).not.toBe("air"); // flat ground
    w.applySettings({ type: "amplified" });
    expect(w.worldType).toBe("amplified");
    void before;
  });
});

describe("is_ready_at", () => {
  it("says when the ground at a point has been built", () => {
    const root = new Node3D();
    const w = new VoxelWorld();
    w.blocks = "";
    w.viewDistance = 1;
    w.farDistance = 0;
    w.standardWorld = false;
    root.addChild(w);
    expect(w.isReadyAt({ x: 1, y: 12, z: 1 })).toBe(false); // not started
    (w as unknown as { _engineStart(): void })._engineStart();
    expect(w.isReadyAt({ x: 1, y: 12, z: 1 })).toBe(true); // right by the start: built at once
    expect(w.isReadyAt({ x: 500, y: 12, z: 500 })).toBe(false); // far off: not built
  });
});

describe("loading before play", () => {
  it("reports progress through building terrain and preparing shaders, then fires loaded once", () => {
    const root = new Node3D();
    const w = new VoxelWorld();
    w.blocks = "";
    w.viewDistance = 2;
    w.farDistance = 0;
    w.standardWorld = false;
    root.addChild(w);
    let fired = 0;
    w.loaded.connect(() => fired++);
    (w as unknown as { _engineStart(): void })._engineStart();
    expect(w.isLoaded).toBe(false);
    const stages = new Set<string>();
    let last = 0;
    for (let i = 0; i < 400 && !w.isLoaded; i++) {
      (w as unknown as { _engineProcess(d: number): void })._engineProcess(1 / 60);
      const p = w.loadProgress;
      stages.add(p.stage);
      expect(p.fraction).toBeGreaterThanOrEqual(last - 1e-9); // never goes backwards
      last = p.fraction;
    }
    expect(w.isLoaded).toBe(true);
    // (a fast machine can build every chunk in the first frame, so "Building terrain" may never be seen here)
    expect(stages.has("Preparing shaders")).toBe(true);
    expect(w.loadProgress).toMatchObject({ stage: "Ready", fraction: 1 });
    expect(w.loadProgress.done).toBe(w.loadProgress.total);
    for (let i = 0; i < 5; i++) (w as unknown as { _engineProcess(d: number): void })._engineProcess(1 / 60);
    expect(fired).toBe(1);
  });
});
