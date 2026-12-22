/** Voxel World's path tool: rows and curves of a material or a blueprint. */
import { describe, it, expect, beforeEach } from "vitest";
import { Node3D, Camera3D, CharacterBody3D, CollisionShape3D, Inventory, Items, PhysicsWorld, SceneTree } from "@engine/runtime";
import { VoxelWorld } from "./main";

beforeEach(() => Items.clear());

async function setup(survival: boolean) {
  const root = new Node3D();
  const world = new VoxelWorld();
  world.name = "World";
  world.viewDistance = 1;
  world.heightChunks = 3;
  world.standardWorld = false; // flat: grass at 39
  if (survival) world.inventory = "../Player/Inventory";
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

const A = { x: 0, y: 40, z: 0 }, B = { x: 12, y: 40, z: 12 }, BEND = { x: 10, y: 40, z: 2 };

describe("the path tool", () => {
  it("lays a curved wall of a material and returns the curve", async () => {
    const { world } = await setup(false);
    const path = world.buildPath(A, B, BEND, "brick", { height: 3 });
    expect(path.length).toBeGreaterThan(17);
    expect(world.get({ x: 0, y: 40, z: 0 })).toBe("brick");
    expect(world.get({ x: 0, y: 42, z: 0 })).toBe("brick");
    expect(world.get({ x: 0, y: 43, z: 0 })).toBe("");
    expect(world.get({ x: 12, y: 41, z: 12 })).toBe("brick");
    const m = path.at(0.5);
    expect(world.get({ x: Math.floor(m.x), y: 40, z: Math.floor(m.z) })).toBe("brick");
  });
  it("sweeps a blueprint along a path", async () => {
    const { world } = await setup(false);
    // a 2-long, 3-wide blueprint: planks in the middle, stone at the sides, built on the ground at x 40..41
    world.shape("box", { x: 40, y: 45, z: 40 }, { x: 41, y: 45, z: 40 }, "stone");
    world.shape("box", { x: 40, y: 45, z: 42 }, { x: 41, y: 45, z: 42 }, "stone");
    world.shape("box", { x: 40, y: 45, z: 41 }, { x: 41, y: 45, z: 41 }, "planks");
    world.saveBlueprint("Track", { x: 40, y: 45, z: 40 }, { x: 41, y: 45, z: 42 });
    world.buildPath({ x: 0, y: 40, z: 20 }, { x: 9, y: 40, z: 20 }, null, "Track");
    expect(world.get({ x: 3, y: 40, z: 20 })).toBe("planks");
    expect(world.get({ x: 3, y: 40, z: 19 })).toBe("stone");
    expect(world.get({ x: 3, y: 40, z: 21 })).toBe("stone");
    expect(world.pathCost({ x: 0, y: 40, z: 20 }, { x: 9, y: 40, z: 20 }, null, "Track")).toEqual({ planks: 10, stone: 20 });
  });
  it("a preview changes nothing; removing carves the same ribbon", async () => {
    const { world } = await setup(false);
    expect(world.previewPath(A, B, BEND, "brick")).toBeGreaterThan(17);
    expect(world.previewVisible).toBe(true);
    expect(world.get({ x: 0, y: 40, z: 0 })).toBe("");
    world.buildPath(A, B, BEND, "brick", { width: 3 });
    expect(world.removePath(A, B, BEND, { width: 3 })).toBeGreaterThan(40);
    expect(world.get({ x: 0, y: 40, z: 0 })).toBe("");
  });
  it("in survival it needs every material first, then takes them", async () => {
    const { world, bag } = await setup(true);
    const need = world.pathCost(A, B, null, "planks").planks;
    bag.add("planks", need - 1);
    expect(world.pathMissing(A, B, null, "planks")).toEqual({ planks: 1 });
    world.buildPath(A, B, null, "planks");
    expect(world.get({ x: 0, y: 40, z: 0 })).toBe("");
    bag.add("planks", 1);
    expect(world.pathMissing(A, B, null, "planks")).toEqual({});
    world.buildPath(A, B, null, "planks");
    expect(world.get({ x: 0, y: 40, z: 0 })).toBe("planks");
    expect(bag.count("planks")).toBe(0);
  });
});
