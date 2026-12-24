import { describe, expect, it } from "vitest";
import { planRegion, REGION, STRUCTURE_KINDS, type StructureRule } from "./structures";
import { minecraftGenerator } from "./worldgen";
import { CHUNK, MATERIALS, VoxelGrid, emptyExtras } from "./grid";
import { BIOMES } from "./worldgen";

const flat = (h = 30, biome: number = BIOMES.plains) => () => ({ height: h, biome, river: false });
const hash = (x: number, z: number, s: number) => {
  let v = (x * 374761393 + z * 668265263 + s * 2147483647) | 0;
  v = Math.imul(v ^ (v >>> 13), 1274126177);
  return ((v ^ (v >>> 16)) >>> 0) / 4294967296;
};
const CHEST = 60;
const rule = (kind: StructureRule["kind"], biomes: number[] = [BIOMES.plains]): StructureRule => ({ kind, biomes, chance: 1, style: { chest: CHEST } });
const blocks = (p: ReturnType<typeof planRegion>[number]) => [...p.byChunk.values()].flat();

describe("generated structures", () => {
  it("builds every kind on flat land, each with what makes it what it is", () => {
    // (a "building" is one of the game's own designs: here a 2 m cube of planks)
    const cube = { name: "cube", size: [8, 8, 8] as [number, number, number], data: [MATERIALS.planks, 512], use: "alone" as const, weight: 1 };
    for (const kind of STRUCTURE_KINDS) {
      const plans = planRegion(3, 4, [rule(kind, kind === "dungeon" ? [] : [BIOMES.plains])], flat(), hash, 24, [cube]);
      expect(plans.length, kind).toBe(1);
      const p = plans[0];
      expect(p.kind).toBe(kind);
      // inside its region (with room to spare)
      expect(p.x).toBeGreaterThanOrEqual(3 * REGION);
      expect(p.x).toBeLessThan(4 * REGION);
      expect(blocks(p).length + [...p.voxels.values()].flat().length / 4, kind).toBeGreaterThan(40);
    }
    const v = planRegion(0, 0, [rule("village")], flat(), hash, 24)[0];
    expect(v.loot.map((l) => l.table)).toContain("village");
    expect(v.keepout.length).toBeGreaterThan(3); // houses, well, farms…
    const w = planRegion(0, 0, [rule("windmill")], flat(), hash, 24)[0];
    expect(w.props).toHaveLength(1);
    expect(w.props[0]).toMatchObject({ kind: "windmill", radius: 7 });
    expect(planRegion(0, 0, [rule("dungeon", [])], flat(), hash, 24)[0].loot.every((l) => l.table === "dungeon")).toBe(true);
  });

  it("is the same every time, and stays off water and the wrong biome", () => {
    const a = planRegion(5, -2, [rule("village")], flat(), hash, 24), b = planRegion(5, -2, [rule("village")], flat(), hash, 24);
    expect(blocks(a[0])).toEqual(blocks(b[0]));
    expect(planRegion(0, 0, [rule("village")], flat(10), hash, 24)).toEqual([]); // under the sea
    expect(planRegion(0, 0, [rule("village")], flat(30, BIOMES.desert), hash, 24)).toEqual([]);
    expect(planRegion(0, 0, [{ ...rule("village"), chance: 0 }], flat(), hash, 24)).toEqual([]);
  });

  it("the world builds them into its chunks, with no trees growing through", () => {
    const land = [BIOMES.plains, BIOMES.forest, BIOMES.desert, BIOMES.savanna, BIOMES.taiga, BIOMES.birch_forest, BIOMES.snowy_plains, BIOMES.dark_forest, BIOMES.swamp, BIOMES.jungle, BIOMES.mountains];
    const extras = { ...emptyExtras(), structures: [{ kind: "village" as const, biomes: land, chance: 1, style: { chest: CHEST } }] };
    const gen = minecraftGenerator("town", 12 * CHUNK, extras);
    const plans = gen.structuresNear(0, 0, REGION * 4).filter((p) => p.kind === "village");
    expect(plans.length).toBeGreaterThan(0);
    const g = new VoxelGrid({ generator: gen, height: 12 * CHUNK });
    const p = plans[0];
    const chest = p.loot[0];
    expect(g.get(chest.x * 4 + 1, chest.y * 4 + 1, chest.z * 4 + 1)).toBe(CHEST);
    // no tree leaves inside the houses (their wood is the houses' own frame, so only leaves tell a tree)
    let leaves = 0;
    for (const [x0, z0, x1, z1] of p.keepout.slice(0, 3))
      for (let x = x0 + 2; x <= x1 - 2; x++)
        for (let z = z0 + 2; z <= z1 - 2; z++) for (let y = p.y + 1; y < p.y + 12; y++) if (g.get(x * 4 + 2, y * 4 + 2, z * 4 + 2) === MATERIALS.leaves) leaves++;
    expect(leaves).toBe(0);
  });
});

import { Node3D } from "@engine/runtime";
import { VoxelWorld } from "./main";

describe("structures in the VoxelWorld node", () => {
  it("adds structures by name, turns windmill sails, and opens each chest once with the same loot", () => {
    const root = new Node3D();
    const world = new VoxelWorld();
    world.viewDistance = 2;
    world.heightChunks = 12;
    world.farDistance = 0;
    world.seed = "mill";
    world.blocks = ""; // no blocks.json here
    const land = ["plains", "forest", "desert", "savanna", "taiga", "birch_forest", "snowy_plains", "dark_forest", "swamp", "jungle", "mountains", "beach"];
    world.addStructure("village", { biomes: land, chance: 0.5, style: { chest: "brick" } }); // listed first: tried first
    world.addStructure("windmill", { biomes: land, chance: 1, style: { wall: "planks", cloth: "planks" } });
    expect(() => world.addStructure("castle")).toThrow(/no structure "castle"/);
    expect(() => world.addStructure("well", { biomes: ["moon"] })).toThrow(/no biome "moon"/);
    world.defineLoot("village", [{ item: "bread", min: 1, max: 3 }, { item: "never", chance: 0 }]);
    root.addChild(world);
    (world as unknown as { _engineStart(): void })._engineStart();
    const near = world.structuresNear({ x: 0, y: 0, z: 0 }, 600);
    expect(near.length).toBeGreaterThan(0);
    // stand next to a windmill: its sails are drawn and turn
    const mill = near.find((s) => s.kind === "windmill");
    expect(mill).toBeTruthy();
    const player = new Node3D();
    player.name = "P";
    root.addChild(player);
    player.position.set(mill!.x, mill!.y + 2, mill!.z);
    world.follow = "../P";
    (world as unknown as { _engineProcess(d: number): void })._engineProcess(0.1);
    expect(world.propCount).toBeGreaterThan(0);
    // a village chest
    const gen = (world as unknown as { grid: { generator: { structuresNear(x: number, z: number, b: number): import("./structures").Plan[] } } }).grid.generator;
    const village = gen.structuresNear(0, 0, 600).find((p) => p.kind === "village" && p.loot.length);
    expect(village).toBeTruthy();
    const spot = village!.loot[0];
    const cell = { x: spot.x * 4 + 1, y: spot.y * 4 + 1, z: spot.z * 4 + 1 };
    expect(world.get(cell)).toBe("brick");
    expect(world.lootAt(cell)).toBe("village");
    const items = world.openLoot(cell);
    expect(items).toHaveLength(1);
    expect(items[0].item).toBe("bread");
    expect(items[0].count).toBeGreaterThanOrEqual(1);
    expect(items[0].count).toBeLessThanOrEqual(3);
    expect(world.lootAt(cell)).toBe(""); // opened
    expect(world.openLoot(cell)).toEqual([]);
    // remembered in the save
    const saved = world.save();
    expect(saved.looted).toContain(`${spot.x},${spot.y},${spot.z}`);
  });
});
