/** Items lying in the world, item models, and the physical crafting table. */
import { describe, it, expect, beforeEach } from "vitest";
import { Node3D, Camera3D, StaticBody3D, CollisionShape3D, CharacterBody3D, Inventory, Items, Recipes, PhysicsWorld, SceneTree } from "@engine/runtime";
import { Workbench, ItemDrops } from "./main";
import { modelVoxels } from "./models";

beforeEach(() => {
  Recipes.clear();
  Items.clear();
  Items.define({ id: "wood", maxStack: 999, model: "block", color: "#6b4a2b" });
  Items.define({ id: "planks", maxStack: 999, model: "block", color: "#b88a55" });
  Items.define({ id: "stick", maxStack: 999, model: "stick", color: "#b88a55" });
  Items.define({ id: "coal", maxStack: 999, model: "block", color: "#222222" });
  Items.define({ id: "wood_pick", name: "Wooden pick", maxStack: 1, model: "pick", color: "#b88a55", tool: "pick", tier: 1 });
  Recipes.add({ id: "planks", inputs: { wood: 8 }, outputs: { planks: 16 }, station: "workbench" });
  Recipes.add({ id: "sticks", inputs: { planks: 4 }, outputs: { stick: 4 }, station: "workbench" });
  Recipes.add({ id: "torch", inputs: { stick: 4 }, outputs: { planks: 1 }, station: "workbench" });
  Recipes.add({ id: "pick", inputs: { planks: 12, stick: 4 }, outputs: { wood_pick: 1 }, station: "workbench" });
  Recipes.add({ id: "by hand", inputs: { wood: 8 }, outputs: { coal: 1 } }); // not a workbench recipe
});

async function setup() {
  const root = new Node3D();
  const floor = new StaticBody3D();
  const fs = new CollisionShape3D();
  fs.shape = { kind: "box", size: [20, 1, 20] };
  floor.addChild(fs);
  floor.position.y = -0.5; // top at 0
  root.addChild(floor);
  const bench = new Workbench();
  bench.name = "Workbench";
  root.addChild(bench);
  const drops = new ItemDrops();
  drops.name = "Drops";
  root.addChild(drops);
  const player = new CharacterBody3D();
  player.name = "Player";
  const ps = new CollisionShape3D();
  ps.shape = { kind: "capsule", size: [0.6, 1.8, 0.6] };
  player.addChild(ps);
  player.position.set(0, 0.9, 2.5);
  const cam = new Camera3D();
  cam.position.y = 0.7;
  player.addChild(cam);
  const bag = new Inventory();
  bag.size = 4;
  player.addChild(bag);
  root.addChild(player);
  const physics = await PhysicsWorld.create();
  physics.addTree(root);
  const tree = new SceneTree(root, { mode: "play", physics });
  tree.start();
  const run = (s: number) => {
    for (let t = 0; t < s; t += 1 / 60) tree.tick(1 / 60);
  };
  run(1 / 60);
  return { bench, drops, player, cam, bag, run };
}

describe("item models", () => {
  it("are small voxel models made from the item's definition", () => {
    const block = modelVoxels(Items.get("wood"));
    expect(block.length).toBe(64);
    expect(new Set(block.map((v) => v.color))).toEqual(new Set(["#6b4a2b"]));
    const pick = modelVoxels(Items.get("wood_pick"));
    expect(new Set(pick.map((v) => v.color)).size).toBe(2); // a head and a handle
    expect(modelVoxels(Items.get("nobody defined this")).length).toBe(64); // a plain block
  });
});

describe("Workbench", () => {
  it("lays items from an inventory on the table and gives them back; nothing is lost", async () => {
    const { bench, bag } = await setup();
    bag.add("wood", 20);
    expect(bench.put(bag, "wood", 8)).toBe(8);
    expect(bag.count("wood")).toBe(12);
    expect(bench.contents()).toEqual({ wood: 8 });
    expect(bench.put(bag, "wood", 50)).toBe(12); // only what you have
    expect(bench.put(bag, "coal", 1)).toBe(0);
    expect(bench.takeAll(bag)).toBe(20);
    expect(bag.count("wood")).toBe(20);
    expect(bench.contents()).toEqual({});
  });

  it("previews what the items on it make; unrelated items spoil the match; the most specific recipe wins", async () => {
    const { bench, bag } = await setup();
    const seen: (string | null)[] = [];
    bench.previewChanged.connect((id) => seen.push(id));
    bag.add("wood", 8);
    bag.add("planks", 12);
    bag.add("stick", 4);
    bench.put(bag, "wood", 8);
    expect(bench.preview?.id).toBe("planks"); // the workbench recipe, not the by-hand one
    bench.put(bag, "stick", 4);
    expect(bench.preview).toBeNull(); // wood + sticks make nothing
    bench.takeAll(bag);
    bench.put(bag, "stick", 4);
    expect(bench.preview?.id).toBe("torch");
    bench.put(bag, "planks", 12);
    expect(bench.preview?.id).toBe("pick"); // planks + sticks: the pick, not the torch
    expect(seen).toEqual(["planks", null, "torch", "pick"]);
    expect(bench.previewVisible).toBe(true);
  });

  it("crafts one batch with an animation; can't craft twice at once; the result lands on the table", async () => {
    const { bench, bag, run } = await setup();
    bag.add("wood", 16);
    bench.put(bag, "wood", 16);
    const done: string[] = [];
    bench.crafted.connect((id) => done.push(id));
    expect(bench.craft()).toBe(true);
    expect(bench.crafting).toBe(true);
    expect(bench.craft()).toBe(false);
    expect(bench.contents()).toEqual({ wood: 8, planks: 16 }); // the table's contents change at once…
    run(0.5);
    expect(done).toEqual([]); // …the animation is still playing
    run(1);
    expect(bench.crafting).toBe(false);
    expect(done).toEqual(["planks"]);
    expect(bench.preview).toBeNull(); // wood + planks on the table make nothing
    expect(bench.craft()).toBe(false);
    expect(bench.takeAll(bag)).toBe(24);
    expect(bag.count("planks")).toBe(16);
  });

  it("knows when a camera looks at it", async () => {
    const { bench, cam, player, run } = await setup();
    cam.rotation.x = -0.45; // the player stands 2.5 m in front (+z), looking at the tabletop
    run(1 / 60);
    expect(bench.lookedAt(cam, 4, player)).toBe(true);
    cam.rotation.x = 0.6;
    run(1 / 60);
    expect(bench.lookedAt(cam, 4, player)).toBe(false);
    // move the table: its solid box goes with it
    cam.rotation.x = -0.45;
    bench.position.x = 3;
    run(1 / 60);
    expect(bench.lookedAt(cam, 4, player)).toBe(false);
    player.position.x = 3;
    run(1 / 60);
    expect(bench.lookedAt(cam, 4, player)).toBe(true);
  });

  it("saves and loads what's on it", async () => {
    const { bench, bag } = await setup();
    bag.add("stick", 4);
    bench.put(bag, "stick", 4);
    const data = JSON.parse(JSON.stringify(bench.save()));
    const { bench: other } = await setup();
    other.load(data);
    expect(other.contents()).toEqual({ stick: 4 });
    expect(other.preview?.id).toBe("torch");
  });
});

describe("ItemDrops", () => {
  it("thrown items fall, land on the ground, and get picked up (only what fits)", async () => {
    const { drops, bag, run } = await setup();
    drops.spawn("wood", 30, { x: 3, y: 4, z: 0 }, { x: 1, y: 2, z: 0 });
    drops.spawn("stick", 5, { x: 3.2, y: 2, z: 0.3 });
    expect(drops.count).toBe(2);
    run(2);
    for (const d of drops.list()) {
      expect(d.resting).toBe(true);
      expect(d.position.y).toBeGreaterThan(0);
      expect(d.position.y).toBeLessThan(0.5);
    }
    bag.size = 1; // room for one stack only
    const at = drops.list()[0].position;
    expect(drops.pickUpNear(at, 2, bag)).toBe(30);
    expect(bag.count("wood")).toBe(30);
    expect(drops.count).toBe(1); // the sticks didn't fit: still lying there
    bag.size = 2;
    expect(drops.pickUpNear(at, 2, bag)).toBe(5);
    expect(drops.count).toBe(0);
    expect(drops.pickUpNear({ x: 50, y: 0, z: 50 }, 2, bag)).toBe(0);
  });

  it("drops a little way off fly in to be picked up", async () => {
    const { drops, bag, run } = await setup();
    drops.spawn("wood", 3, { x: 3, y: 2, z: 0 });
    run(2); // lands
    const at = { x: 3, y: 0.5, z: 2.6 }; // 2.6 m away: too far to pick up at 1 m, close enough to pull in
    expect(drops.pickUpNear(at, 1, bag)).toBe(0);
    let got = 0;
    for (let i = 0; i < 60 && !got; i++) {
      got = drops.pickUpNear(at, 1, bag);
      (drops as unknown as { _engineProcess(d: number): void })._engineProcess(1 / 30);
    }
    expect(got).toBe(3);
    // out of pull range: stays put
    drops.spawn("wood", 1, { x: 20, y: 2, z: 0 });
    run(2);
    const before = drops.list()[0].position;
    for (let i = 0; i < 30; i++) {
      drops.pickUpNear(at, 1, bag);
      (drops as unknown as { _engineProcess(d: number): void })._engineProcess(1 / 30);
    }
    expect(drops.list()[0].position.x).toBeCloseTo(before.x, 3);
  });

  it("saves and loads what's lying around", async () => {
    const { drops, run } = await setup();
    drops.spawn("coal", 3, { x: 1, y: 1, z: 1 });
    run(1);
    const data = JSON.parse(JSON.stringify(drops.save()));
    const { drops: other } = await setup();
    other.load(data);
    expect(other.list().map((d) => [d.item, d.count])).toEqual([["coal", 3]]);
  });
});
