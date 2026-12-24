/** Your own blocks (made in Loom and sent to the game): defined, placed, mined, loaded from blocks.json. */
import { describe, it, expect, beforeEach } from "vitest";
import { Node3D, Camera3D, CharacterBody3D, CollisionShape3D, Inventory, Items, PhysicsWorld, SceneTree, setJSONLoader } from "@engine/runtime";
import { VoxelWorld, type BlockDef } from "./main";

beforeEach(() => Items.clear());

async function setup(survival: boolean, files: Record<string, unknown> = {}, onBuild?: () => void) {
  setJSONLoader(async (p) => {
    if (p in files) return files[p];
    throw new Error("missing " + p);
  });
  const root = new Node3D();
  const world = new VoxelWorld();
  world.name = "World";
  world.viewDistance = 1;
  world.heightChunks = 3;
  world.buildTime = 0; // build counts that don't depend on how fast the machine is
  world.standardWorld = false; // flat: grass at 39
  if (survival) world.inventory = "../Player/Inventory";
  if (onBuild) {
    const w = world as unknown as { build(k: string): void };
    const build = w.build.bind(world);
    w.build = (k: string) => (onBuild(), build(k));
  }
  root.addChild(world);
  const player = new CharacterBody3D();
  player.name = "Player";
  const shape = new CollisionShape3D();
  shape.shape = { kind: "capsule", size: [0.6, 1.8, 0.6] };
  player.addChild(shape);
  player.addChild(new Camera3D());
  const bag = new Inventory();
  bag.name = "Inventory";
  bag.size = 10;
  player.addChild(bag);
  root.addChild(player);
  player.position.set(-10, 12, -10);
  const physics = await PhysicsWorld.create();
  physics.addTree(root);
  const tree = new SceneTree(root, { mode: "play", physics });
  tree.start();
  for (let t = 0; t < 0.3; t += 1 / 60) tree.tick(1 / 60);
  return { world, bag };
}

// a 1 m lantern-ish block: a dark frame (colour 1) with a glowing middle (colour 2), 4×4×4 voxels
const cells: number[] = [];
for (let y = 0; y < 4; y++) for (let z = 0; z < 4; z++) for (let x = 0; x < 4; x++) cells.push(x === 0 || x === 3 || z === 0 || z === 3 ? 1 : 2);
const lantern: BlockDef = { id: "lantern", name: "Lantern", kind: "block", size: [4, 4, 4], cells, palette: ["#2b2b30", "#ffcc55"], tool: "pick", tier: 0 };

describe("your own blocks", () => {
  it("a block gets an item and its own materials, and places as a whole 1 m block", async () => {
    const { world } = await setup(false);
    world.defineBlock(lantern);
    expect(Items.get("lantern")).toMatchObject({ name: "Lantern", model: "block", block: true });
    expect(world.isBlock("lantern")).toBe(true);
    expect(world.isBlock("brick")).toBe(false);
    expect(world.placeBlock({ x: 5, y: 41, z: 6 }, "lantern")).toBe(64);
    expect(world.get({ x: 4, y: 40, z: 4 })).toBe("lantern_1"); // its corner, snapped to the 1 m grid
    expect(world.get({ x: 5, y: 41, z: 5 })).toBe("lantern_2");
    world.defineBlock(lantern); // defining it again is fine
    expect(world.blueprintNames()).not.toContain("lantern"); // it's a block, not a blueprint
  });

  it("in survival, placing takes one block item, and mining all of it gives it back", async () => {
    const { world, bag } = await setup(true);
    world.defineBlock(lantern);
    bag.add("lantern", 1);
    expect(world.placeBlock({ x: 4, y: 40, z: 4 }, "lantern")).toBe(64);
    expect(bag.count("lantern")).toBe(0);
    expect(world.placeBlock({ x: 8, y: 40, z: 4 }, "lantern")).toBe(0); // none left
    world.removeShape("box", { x: 4, y: 40, z: 4 }, { x: 7, y: 41, z: 7 }); // half of it
    expect(bag.count("lantern")).toBe(0);
    world.removeBlock({ x: 4, y: 40, z: 4 }); // the rest
    expect(bag.count("lantern")).toBe(1);
    expect(bag.count("lantern_1")).toBe(0); // its voxels don't drop on their own
  });

  it("a blueprint from Loom is just a blueprint", async () => {
    const { world } = await setup(false);
    world.defineBlock({ id: "arch", name: "Arch", kind: "blueprint", size: [3, 2, 1], cells: [1, 1, 1, 1, 0, 1], palette: ["#a8503d"] });
    expect(world.blueprintNames()).toContain("Arch");
    expect(world.placeBlueprint("Arch", { x: 0, y: 40, z: 0 })).toBe(5);
    expect(world.get({ x: 1, y: 41, z: 0 })).toBe("");
  });

  it("loads the game's blocks.json when it starts", async () => {
    const { world } = await setup(false, { "blocks.json": { version: 1, blocks: [lantern] } });
    await new Promise((r) => setTimeout(r, 10));
    expect(world.isBlock("lantern")).toBe(true);
    expect(Items.get("lantern").name).toBe("Lantern");
  });
  it("with ores, rocks or trees in blocks.json, the world waits for them and builds once", async () => {
    let calls = 0;
    const { world } = await setup(false, { "blocks.json": { version: 1, ores: [{ material: "iron_ore", rarity: 0.5 }] } }, () => calls++);
    await new Promise((r) => setTimeout(r, 10));
    expect(world.worldExtras().ores.length).toBe(1);
    const first = calls;
    expect(first).toBeGreaterThan(0);
    world.regenerate();
    expect(calls).toBe(first * 2); // regenerate builds it all again, so the start built it only once
  });
  it("a game without blocks.json starts fine", async () => {
    const { world } = await setup(false);
    await new Promise((r) => setTimeout(r, 10));
    expect(world.isBlock("lantern")).toBe(false);
  });
});

import { standardGenerator, emptyExtras, MATERIALS, CHUNK, materialId } from "./grid";

describe("your own materials and world", () => {
  it("see-through and glowing materials stay that way when other materials are added", async () => {
    const { world } = await setup(false);
    world.defineMaterial({ name: "blue_glass", color: "#3355ff", clear: true });
    world.defineMaterial({ name: "lantern", color: "#ffcc66", glow: true });
    world.defineMaterial({ name: "granite", color: "#9a7b6f" }); // (used to forget the two above)
    const kind = (world as unknown as { palette: { kind: Uint8Array } }).palette.kind;
    expect(kind[materialId("blue_glass")]).toBe(1); // see-through
    expect(kind[materialId("lantern")]).toBe(3); // glowing
  });
  it("a material with a look, how it's dug and an item", async () => {
    const { world } = await setup(false);
    world.defineMaterial({ name: "granite", color: "#9a7b6f", look: { pattern: "speckle", accent: "#4a3a36", amount: 0.5 }, tool: "pick", tier: 1, item: "Granite" });
    expect(world.materials()).toContain("granite");
    expect(world.look("granite")).toMatchObject({ pattern: "speckle", accent: "#4a3a36", amount: 0.5 });
    expect(Items.get("granite")).toMatchObject({ name: "Granite", model: "block", color: "#9a7b6f" });
    world.shape("box", { x: 0, y: 40, z: 0 }, { x: 1, y: 40, z: 0 }, "granite");
    expect(world.get({ x: 1, y: 40, z: 0 })).toBe("granite");
    world.defineMaterial({ name: "granite", color: "#aa8877" }); // again: updates it
    expect(world.materials().filter((m) => m === "granite").length).toBe(1);
  });

  it("the standard world puts in the game's rocks, ores and trees", () => {
    const extras = emptyExtras();
    const gen0 = standardGenerator("valley", 160);
    const count = (gen: ReturnType<typeof standardGenerator>, m: number) => {
      let n = 0;
      const out = new Uint8Array(CHUNK ** 3);
      for (let cx = 0; cx < 3; cx++) for (let cz = 0; cz < 3; cz++) for (let cy = 0; cy < 3; cy++) {
        out.fill(0);
        gen(cx, cy, cz, out);
        for (const v of out) if (v === m) n++;
      }
      return n;
    };
    extras.rocks.push({ material: 200, size: 4, amount: 1, minY: 0, maxY: 200 });
    extras.ores.push({ material: 201, rarity: 1, minY: 0, maxY: 200 });
    const gen = standardGenerator("valley", 160, extras);
    expect(count(gen0, 200)).toBe(0);
    expect(count(gen, 200)).toBeGreaterThan(500);
    expect(count(gen, 201)).toBeGreaterThan(5);
    expect(count(gen, MATERIALS.stone)).toBeLessThan(count(gen0, MATERIALS.stone));
  });

  it("blocks.json can add materials, ores, rocks and trees", async () => {
    const { world } = await setup(false, {
      "blocks.json": {
        version: 1,
        blocks: [],
        materials: [{ name: "marble", color: "#e8e4dc", look: { pattern: "cracks", accent: "#b8b4ac" }, tool: "pick", tier: 1 }, { name: "birch_log", color: "#e6e0cf" }, { name: "birch_leaves", color: "#9ccc65" }],
        ores: [{ material: "marble", rarity: 0.5, minY: 0, maxY: 30 }],
        rocks: [{ material: "marble", size: 6, amount: 0.3, minY: 0, maxY: 20 }],
        trees: [{ wood: "birch_log", leaves: "birch_leaves", biomes: ["forest", "plains"], weight: 1, height: 6 }],
      },
    });
    await new Promise((r) => setTimeout(r, 10));
    expect(world.materials()).toEqual(expect.arrayContaining(["marble", "birch_log", "birch_leaves"]));
    expect(world.worldExtras().ores.length).toBe(1);
    expect(world.worldExtras().rocks.length).toBe(1);
    expect(world.worldExtras().trees[0].biomes).toEqual([1, 0]);
  });
});
