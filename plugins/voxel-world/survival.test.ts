/** Voxel World in survival: tool tiers, what digging gives you, building from your inventory. */
import { describe, it, expect, beforeEach } from "vitest";
import { Node3D, Camera3D, CharacterBody3D, CollisionShape3D, Inventory, Items, PhysicsWorld, SceneTree } from "@engine/runtime";
import { VoxelWorld } from "./main";
import { VoxelGrid, MATERIALS, DIG, standardGenerator } from "./grid";

beforeEach(() => {
  Items.clear();
  Items.define({ id: "wood_pick", maxStack: 1, tool: "pick", tier: 1 });
  Items.define({ id: "stone_pick", maxStack: 1, tool: "pick", tier: 2 });
  Items.define({ id: "wood_shovel", maxStack: 1, tool: "shovel", tier: 1 });
});

async function setup(size = 10) {
  const root = new Node3D();
  const world = new VoxelWorld();
  world.name = "World";
  world.viewDistance = 1;
  world.heightChunks = 3;
  world.standardWorld = false; // flat: grass at 39, dirt down to 28, stone below
  world.inventory = "../Player/Inventory";
  root.addChild(world);
  const player = new CharacterBody3D();
  player.name = "Player";
  const shape = new CollisionShape3D();
  shape.shape = { kind: "capsule", size: [0.6, 1.8, 0.6] };
  player.addChild(shape);
  player.addChild(new Camera3D());
  const bag = new Inventory();
  bag.name = "Inventory";
  bag.size = size;
  player.addChild(bag);
  root.addChild(player);
  player.position.set(10, 12, 10); // away from where the tests dig
  const physics = await PhysicsWorld.create();
  physics.addTree(root);
  const tree = new SceneTree(root, { mode: "play", physics });
  tree.start();
  for (let t = 0; t < 0.5; t += 1 / 60) tree.tick(1 / 60);
  return { world, bag };
}

describe("survival", () => {
  it("each material needs a tool kind and tier; stone gives cobble, grass gives dirt", () => {
    expect(DIG.dirt).toEqual({ tool: "shovel", tier: 0 });
    expect(DIG.grass.drop).toBe("dirt");
    expect(DIG.stone).toEqual({ tool: "pick", tier: 1, drop: "cobble" });
    expect(DIG.iron_ore.tier).toBe(2);
    expect(DIG.bedrock).toBeUndefined();
  });

  it("by hand you dig soft ground into your inventory, not stone", async () => {
    const { world, bag } = await setup();
    expect(world.survival).toBe(true);
    expect(world.dig({ x: 4, y: 39, z: 4 }, 1)).toBe(6); // a small ball: 5 grass (top layer) and 1 dirt under
    expect(bag.count("dirt")).toBe(6); // grass gives dirt
    expect(world.canDig({ x: 4, y: 20, z: 4 })).toBe(false); // stone needs a pick
    expect(world.removeShape("box", { x: 4, y: 20, z: 4 }, { x: 5, y: 21, z: 5 })).toBe(0);
    expect(world.get({ x: 4, y: 20, z: 4 })).toBe("stone");
  });

  it("better tools dig harder things: a wooden pick for stone, a stone pick for iron ore", async () => {
    const { world, bag } = await setup();
    world.grid.set(4, 20, 6, MATERIALS.iron_ore); // put some ore in the stone
    bag.add("wood_pick", 1);
    expect(world.removeShape("box", { x: 4, y: 20, z: 4 }, { x: 4, y: 20, z: 5 })).toBe(2);
    expect(bag.count("cobble")).toBe(2);
    expect(world.canDig({ x: 4, y: 20, z: 6 })).toBe(false);
    bag.add("stone_pick", 1);
    expect(world.canDig({ x: 4, y: 20, z: 6 })).toBe(true);
    world.removeShape("box", { x: 4, y: 20, z: 6 }, { x: 4, y: 20, z: 6 });
    expect(bag.count("iron_ore")).toBe(1);
    expect(world.canDig({ x: 4, y: 0, z: 4 })).toBe(false); // bedrock, never
  });

  it("building uses voxels from your inventory, never more than you have", async () => {
    const { world, bag } = await setup();
    bag.add("planks", 10);
    expect(world.shape("box", { x: 20, y: 40, z: 20 }, { x: 22, y: 42, z: 22 }, "planks")).toBe(10);
    expect(bag.count("planks")).toBe(0);
    expect(world.set({ x: 30, y: 40, z: 30 }, "planks")).toBe(false);
    bag.add("brick", 63);
    expect(world.placeBlock({ x: 40, y: 40, z: 40 }, "brick")).toBe(0); // a block needs all 64
    bag.add("brick", 1);
    expect(world.placeBlock({ x: 40, y: 40, z: 40 }, "brick")).toBe(64);
    expect(bag.count("brick")).toBe(0);
  });

  it("blueprints need every part in your inventory", async () => {
    const { world, bag } = await setup();
    // something built earlier, saved as a blueprint:
    world.grid.apply([{ x: 20, y: 40, z: 20 }, { x: 21, y: 40, z: 20 }, { x: 22, y: 40, z: 20 }], MATERIALS.brick);
    world.grid.set(21, 41, 20, MATERIALS.glass);
    world.saveBlueprint("arch", { x: 20, y: 40, z: 20 }, { x: 22, y: 41, z: 20 });
    expect(world.blueprintCost("arch")).toEqual({ brick: 3, glass: 1 });
    bag.add("brick", 3);
    expect(world.placeBlueprint("arch", { x: 30, y: 40, z: 30 })).toBe(0);
    expect(world.blueprintMissing("arch", { x: 30, y: 40, z: 30 })).toEqual({ glass: 1 });
    bag.add("glass", 1);
    expect(world.placeBlueprint("arch", { x: 30, y: 40, z: 30 })).toBe(4);
    expect(bag.count("brick")).toBe(0);
  });

  it("extract: a machine takes one voxel and gets what it drops, with its own tier, never touching the bag", async () => {
    const { world, bag } = await setup();
    expect(world.extract({ x: 4, y: 39, z: 9 })).toBe("dirt"); // grass gives dirt
    expect(world.get({ x: 4, y: 39, z: 9 })).toBe("");
    expect(world.extract({ x: 4, y: 20, z: 9 })).toBe("cobble"); // a drill's default tier digs stone
    world.grid.set(4, 20, 10, MATERIALS.iron_ore);
    expect(world.extract({ x: 4, y: 20, z: 10 }, 1)).toBe(""); // too hard for tier 1
    expect(world.get({ x: 4, y: 20, z: 10 })).toBe("iron_ore");
    expect(world.extract({ x: 4, y: 0, z: 9 })).toBe(""); // bedrock
    expect(world.extract({ x: 4, y: 60, z: 9 })).toBe(""); // air
    expect(bag.count("dirt")).toBe(0);
  });

  it("a full inventory: digging refuses what wouldn't fit", async () => {
    const { world, bag } = await setup(1);
    bag.add("planks", 1); // the only slot holds planks
    expect(world.dig({ x: 8, y: 38, z: 8 }, 2)).toBe(0);
    expect(world.get({ x: 8, y: 38, z: 8 })).toBe("dirt");
  });

  it("every material has an item (block model, its colour, big stacks)", async () => {
    await setup();
    expect(Items.get("dirt").model).toBe("block");
    expect(Items.get("dirt").maxStack).toBeGreaterThanOrEqual(9999);
    expect(Items.get("cobble").color).toBe("#8a8c90");
    expect(Items.get("coal").model).toBe("block");
    expect(Items.get("wood_pick").tool).toBe("pick"); // the game's own items are kept
  });

  it("the standard world has coal and iron ore in its stone", () => {
    const g = new VoxelGrid({ generator: standardGenerator("ores") });
    let coal = 0, iron = 0;
    for (let cx = 0; cx < 3; cx++) for (let cz = 0; cz < 3; cz++) {
      const c = g.chunk(cx, 0, cz);
      for (const m of c) {
        if (m === MATERIALS.coal_ore) coal++;
        if (m === MATERIALS.iron_ore) iron++;
      }
    }
    expect(coal).toBeGreaterThan(0);
    expect(iron).toBeGreaterThan(0);
  });
});

describe("mining, block-game style", () => {
  it("the right tool is faster, better tools faster still, and stone by hand is slow and gives nothing", async () => {
    const { world, bag } = await setup();
    const dirt = { x: 40, y: 37, z: 40 };   // dirt (grass is the top voxel row)
    const stone = { x: 40, y: 20, z: 40 };
    const hand = world.breakInfo(dirt, "");
    const shovel = world.breakInfo(dirt, "wood_shovel");
    expect(hand.harvest).toBe(true);
    expect(shovel.seconds).toBeLessThan(hand.seconds);
    const punch = world.breakInfo(stone, "");
    expect(punch.harvest).toBe(false);
    const woodPick = world.breakInfo(stone, "wood_pick"), stonePick = world.breakInfo(stone, "stone_pick");
    expect(woodPick.harvest).toBe(true);
    expect(stonePick.seconds).toBeLessThan(woodPick.seconds);
    expect(punch.seconds).toBeGreaterThan(woodPick.seconds * 3);
    expect(world.breakInfo({ x: 40, y: 0, z: 40 }, "stone_pick").seconds).toBe(Infinity); // bedrock

    // mining a 1 m block of stone with a pick gives cobble; by hand it breaks but gives nothing
    expect(world.mineBlock(stone, "wood_pick")).toBe(64);
    expect(bag.count("cobble")).toBe(64);
    expect(world.mineBlock({ x: 48, y: 20, z: 40 }, "")).toBe(64);
    expect(bag.count("cobble")).toBe(64);
  });

  it("in creative everything breaks at once", async () => {
    const { world } = await setup();
    world.inventory = "";
    expect(world.breakInfo({ x: 40, y: 20, z: 40 }, "").seconds).toBe(0);
  });
});
