/** The game's own buildings, designed voxel by voxel: as village houses, on their own, from blueprints and saved into the project. */
import { describe, expect, it, afterEach } from "vitest";
import { Node3D, ProjectFiles } from "@engine/runtime";
import { planRegion, type Design, type StructureRule } from "./structures";
import { minecraftGenerator, BIOMES } from "./worldgen";
import { CHUNK, MATERIALS, VoxelGrid, emptyExtras } from "./grid";
import { VoxelWorld } from "./main";

const flat = (h = 30) => () => ({ height: h, biome: BIOMES.plains, river: false });
const hash = (x: number, z: number, s: number) => {
  let v = (x * 374761393 + z * 668265263 + s * 2147483647) | 0;
  v = Math.imul(v ^ (v >>> 13), 1274126177);
  return ((v ^ (v >>> 16)) >>> 0) / 4294967296;
};
/**
 * A little test house, 10 × 12 × 10 voxels (2.5 m wide): a cobble floor (the bottom 4 voxels), plank walls one voxel
 * thick, a glass pane in the back wall and a door gap in the front (-z) wall.
 */
function testHouse(use: Design["use"] = "village"): Design {
  const [w, h, d] = [10, 12, 10];
  const v = new Uint8Array(w * h * d);
  for (let y = 0; y < h; y++)
    for (let z = 0; z < d; z++)
      for (let x = 0; x < w; x++) {
        const i = x + z * w + y * w * d;
        const edge = x === 0 || x === w - 1 || z === 0 || z === d - 1;
        if (y < 4) v[i] = MATERIALS.cobble;
        else if (edge) v[i] = MATERIALS.planks;
        if (y >= 4 && y < 8 && z === 0 && x >= 4 && x <= 5) v[i] = 0; // the door
        if (y === 6 && z === d - 1 && x === 5) v[i] = MATERIALS.glass; // a window at the back
      }
  const data: number[] = [];
  for (let i = 0; i < v.length; ) {
    let n = 1;
    while (i + n < v.length && v[i + n] === v[i]) n++;
    data.push(v[i], n);
    i += n;
  }
  return { name: "test house", size: [w, h, d], data, use, weight: 1 };
}

afterEach(() => ProjectFiles.setBackend(null));

describe("buildings designed voxel by voxel", () => {
  it("villages use the game's house designs instead of the plain ones, voxel for voxel", () => {
    const rule: StructureRule = { kind: "village", biomes: [BIOMES.plains], chance: 1, style: {} };
    const [plain] = planRegion(0, 0, [rule], flat(), hash, 24);
    const [mine] = planRegion(0, 0, [rule], flat(), hash, 24, [testHouse()]);
    expect([...plain.voxels.values()].flat()).toEqual([]); // the built-in houses are whole blocks
    const vox = [...mine.voxels.values()].flat();
    const mats = new Set<number>();
    for (let i = 3; i < vox.length; i += 4) mats.add(vox[i]);
    expect(mats).toEqual(new Set([MATERIALS.cobble, MATERIALS.planks, MATERIALS.glass]));
    // several houses: each has one glass voxel
    const panes = vox.filter((_, i) => i % 4 === 3 && vox[i] === MATERIALS.glass).length;
    expect(panes).toBeGreaterThanOrEqual(2);
    // floors sit at the ground (the bottom metre is the floor: at block height 30 = voxel 120)
    let low = Infinity;
    for (let i = 1; i < vox.length; i += 4) low = Math.min(low, vox[i]);
    expect(low).toBe(30 * 4);
  });

  it("a house for other biomes isn't used: a plains village with only desert houses keeps the built-in ones", () => {
    const rule: StructureRule = { kind: "village", biomes: [BIOMES.plains], chance: 1, style: {} };
    const [plan] = planRegion(0, 0, [rule], flat(), hash, 24, [{ ...testHouse(), biomes: [BIOMES.desert] }]);
    expect([...plan.voxels.values()].flat()).toEqual([]);
    const [mine] = planRegion(0, 0, [rule], flat(), hash, 24, [{ ...testHouse(), biomes: [BIOMES.plains] }]);
    expect([...mine.voxels.values()].flat().length).toBeGreaterThan(0);
  });

  it("a design faces the way it's told: its door turns with it", () => {
    const rule: StructureRule = { kind: "village", biomes: [BIOMES.plains], chance: 1, style: {} };
    const [plan] = planRegion(0, 0, [rule], flat(), hash, 24, [testHouse()]);
    const vox = [...plan.voxels.values()].flat();
    const at = new Set<string>();
    for (let i = 0; i < vox.length; i += 4) at.add(`${vox[i]},${vox[i + 1]},${vox[i + 2]}`);
    // every house: walls all round except a 2-voxel gap at floor level+ on one side (the door). Count door gaps:
    // a wall voxel position (one voxel up from the floor) that's empty between two wall voxels.
    let gaps = 0;
    for (let i = 0; i < vox.length; i += 4) {
      const [x, y, z] = [vox[i], vox[i + 1], vox[i + 2]];
      if (y !== 30 * 4 + 4) continue;
      for (const [dx, dz] of [[1, 0], [0, 1]]) if (!at.has(`${x + dx},${y},${z + dz}`) && !at.has(`${x + 2 * dx},${y},${z + 2 * dz}`) && at.has(`${x + 3 * dx},${y},${z + 3 * dz}`) && at.has(`${x - dz},${y - 1},${z - dx}`)) gaps++;
    }
    expect(gaps).toBeGreaterThan(0);
  });

  it("a building on its own appears where its rule says, and the world builds its voxels into the chunks", () => {
    const land = [BIOMES.plains, BIOMES.forest, BIOMES.desert, BIOMES.savanna, BIOMES.taiga, BIOMES.birch_forest, BIOMES.snowy_plains, BIOMES.dark_forest, BIOMES.swamp, BIOMES.jungle, BIOMES.mountains];
    const extras = { ...emptyExtras(), structures: [{ kind: "building" as const, biomes: land, chance: 1, style: {}, design: "test house" }], buildings: [testHouse("alone")] };
    const gen = minecraftGenerator("cabin", 12 * CHUNK, extras);
    const plan = gen.structuresNear(0, 0, 96 * 4).find((p) => p.kind === "building");
    expect(plan).toBeTruthy();
    const g = new VoxelGrid({ generator: gen, height: 12 * CHUNK });
    const vox = [...plan!.voxels.values()].flat();
    let right = 0;
    for (let i = 0; i < vox.length; i += 4) if (g.get(vox[i], vox[i + 1], vox[i + 2]) === vox[i + 3]) right++;
    expect(right).toBe(vox.length / 4);
  });

  it("a saved blueprint becomes a building (materials by name), and is saved into the project with blocks.json", async () => {
    const files = new Map<string, string>([["blocks.json", JSON.stringify({ version: 1, materials: [] })]]);
    const root = new Node3D();
    const world = new VoxelWorld();
    world.blocks = "";
    world.viewDistance = 1;
    world.farDistance = 0;
    root.addChild(world);
    (world as unknown as { _engineStart(): void })._engineStart();
    // build a little thing and save it as a blueprint
    world.shape("box", { x: 4000, y: 200, z: 4000 }, { x: 4007, y: 207, z: 4007 }, "planks", true);
    world.set({ x: 4003, y: 203, z: 4000 }, "glass");
    world.saveBlueprint("hut", { x: 4000, y: 200, z: 4000 }, { x: 4007, y: 207, z: 4007 });
    const file = world.buildingFromBlueprint("hut");
    expect(file.palette.sort()).toEqual(["glass", "planks"]);
    expect(file.size).toEqual([8, 8, 8]);
    // not played from the editor: can't save
    await expect(world.exportBuilding("hut")).rejects.toThrow(/played from the editor/);
    expect(world.biomeAt({ x: 0, y: 0, z: 0 })).toBeTypeOf("string");
    expect(Object.keys((await import("./worldgen")).BIOMES)).toContain(world.biomeAt({ x: 100, y: 0, z: 100 }));
    ProjectFiles.setBackend({ readText: async (p) => files.get(p) ?? null, writeText: async (p, t) => void files.set(p, t) });
    const saved: string[][] = [];
    world.buildingSaved.connect((...a: string[]) => saved.push(a));
    const path = await world.exportBuilding("hut", { name: "Little Hut", use: "alone", biomes: ["forest"], chance: 0.3 });
    expect(path).toBe("buildings/little_hut.json");
    expect(saved).toEqual([["Little Hut", path, ""]]);
    expect(JSON.parse(files.get(path)!)).toMatchObject({ name: "Little Hut", size: [8, 8, 8] });
    const content = JSON.parse(files.get("blocks.json")!);
    expect(content.materials).toEqual([]); // the rest of blocks.json is kept
    expect(content.buildings).toEqual([{ file: path, use: "alone", biomes: ["forest"], chance: 0.3 }]);
    // saving again replaces it (no duplicates)
    await world.exportBuilding("hut", { name: "Little Hut", use: "alone", biomes: ["forest"], chance: 0.3 });
    expect(JSON.parse(files.get("blocks.json")!).buildings).toHaveLength(1);
    expect(world.buildingNames()).toEqual([{ name: "Little Hut", use: "alone", size: [8, 8, 8] }]);
    // a design using a material this game doesn't have: that part is left out (with a warning), no crash
    expect(world.addBuilding({ name: "odd", size: [1, 1, 1], palette: ["unobtainium"], data: [1, 1] })).toBe("odd");
    expect(() => world.addBuilding({ name: "bad" } as never)).toThrow(/isn't a building design/);
  });
});
