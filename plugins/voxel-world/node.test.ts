/** The VoxelWorld node with real physics: chunks around the player, aiming, tools, blueprints, save/load. */
import { describe, it, expect } from "vitest";
import { Node3D, Camera3D, CharacterBody3D, CollisionShape3D, PhysicsWorld, SceneTree } from "@engine/runtime";
import { VoxelWorld } from "./main";
import { VOXEL, CHUNK } from "./grid";

class Walker extends CharacterBody3D {
  _physicsProcess(delta: number) {
    this.velocity.y -= 20 * delta;
    this.moveAndSlide(delta);
  }
}

async function setup() {
  const root = new Node3D();
  const world = new VoxelWorld();
  world.name = "World";
  world.viewDistance = 1;
  world.heightChunks = 3;
  world.standardWorld = false; // flat: grass top at voxel 39 (ground surface at 10 m)
  world.blocks = ""; // no blocks.json: build at once
  root.addChild(world);
  const player = new Walker();
  player.name = "Player";
  const shape = new CollisionShape3D();
  shape.shape = { kind: "capsule", size: [0.6, 1.8, 0.6] };
  player.addChild(shape);
  const cam = new Camera3D();
  cam.name = "Camera3D";
  cam.position.y = 0.7;
  player.addChild(cam);
  root.addChild(player);
  player.position.set(2.1, 12, 2.1);
  const physics = await PhysicsWorld.create();
  physics.addTree(root);
  const tree = new SceneTree(root, { mode: "play", physics });
  tree.start();
  const run = (s: number) => {
    for (let t = 0; t < s; t += 1 / 60) tree.tick(1 / 60);
  };
  run(1.5);
  return { root, world, player, cam, tree, run };
}

describe("VoxelWorld node", () => {
  it("draws the chunks around the player; you stand on the ground at 10 m", async () => {
    const { world, player } = await setup();
    expect(world.chunkCount).toBe(3 * 3 * 3);
    expect(player.isOnFloor()).toBe(true);
    expect(player.position.y).toBeGreaterThan(10.7);
    expect(player.position.y).toBeLessThan(11.1);
    expect(world.surfaceHeight(2, 2)).toBeCloseTo(10);
    expect(world.get({ x: 8, y: 39, z: 8 })).toBe("grass");
  });

  it("aims along the camera with a voxel ray: the voxel hit, its side, and the empty voxel in front", async () => {
    const { world, cam, run } = await setup();
    cam.rotation.x = -Math.PI / 2 + 0.001;
    run(1 / 60);
    const a = world.aim(cam)!;
    expect(a.cell).toEqual({ x: 8, y: 39, z: 8 });
    expect(a.normal).toEqual({ x: 0, y: 1, z: 0 });
    expect(a.place).toEqual({ x: 8, y: 40, z: 8 });
    expect(a.material).toBe("grass");
    expect(a.position.y).toBeCloseTo(10);
    cam.rotation.x = 0.3; // looking up at the sky: nothing in reach
    run(1 / 60);
    expect(world.aim(cam, 6)).toBeNull();
  });

  it("digging under the player drops it into the hole; bedrock stays", async () => {
    const { world, player, run } = await setup();
    const y0 = player.position.y;
    expect(world.dig({ x: 8, y: 38, z: 8 }, 6)).toBeGreaterThan(100);
    run(1.5);
    expect(player.position.y).toBeLessThan(y0 - 1);
    world.dig({ x: 8, y: 1, z: 8 }, 3);
    expect(world.get({ x: 8, y: 1, z: 8 })).toBe("bedrock");
    expect(world.get({ x: 8, y: 0, z: 8 })).toBe("bedrock");
  });

  it("builds only into empty space, never inside the player", async () => {
    const { world } = await setup();
    // a 1 m block snaps to the 1 m grid: 4 × 4 × 4 voxels
    expect(world.placeBlock({ x: 21, y: 41, z: 22 }, "brick")).toBe(64);
    expect(world.get({ x: 20, y: 40, z: 20 })).toBe("brick");
    expect(world.get({ x: 23, y: 43, z: 23 })).toBe("brick");
    expect(world.placeBlock({ x: 22, y: 42, z: 21 }, "stone")).toBe(0); // already full
    world.set({ x: 24, y: 40, z: 24 }, "stone");
    expect(world.placeBlock({ x: 25, y: 41, z: 25 }, "brick")).toBe(63); // fills around what's there
    // the player stands at voxel (8, 40..47, 8): a block there is refused
    expect(world.placeBlock({ x: 8, y: 41, z: 8 }, "brick")).toBe(0);
    expect(world.set({ x: 8, y: 42, z: 8 }, "brick")).toBe(false);
    expect(world.set({ x: 30, y: 42, z: 30 }, "brick")).toBe(true);
    expect(() => world.set({ x: 30, y: 43, z: 30 }, "cheese")).toThrow(/no material "cheese"/);
  });

  it("shape tools build, remove and preview", async () => {
    const { world } = await setup();
    const a = { x: 20, y: 40, z: 20 }, b = { x: 26, y: 46, z: 26 };
    expect(world.shape("box", a, b, "planks", true)).toBe(343 - 125);
    expect(world.get({ x: 23, y: 43, z: 23 })).toBe("");
    expect(world.removeShape("box", a, b)).toBe(343 - 125);
    expect(world.shape("cylinder", { x: 40, y: 40, z: 40 }, { x: 44, y: 49, z: 40 }, "stone")).toBeGreaterThan(400); // radius 4, 10 high
    expect(world.get({ x: 40, y: 49, z: 40 })).toBe("stone");
    expect(world.shape("roof", { x: 0, y: 50, z: 20 }, { x: 8, y: 50, z: 30 }, "brick")).toBeGreaterThan(0);
    expect(() => world.shape("star", a, b, "brick")).toThrow(/no shape "star"/);
    expect(world.previewShape("cone", { x: 40, y: 40, z: 60 }, { x: 44, y: 46, z: 60 })).toBeGreaterThan(0);
    expect(world.previewVisible).toBe(true);
    world.hidePreview();
    expect(world.previewVisible).toBe(false);
  });

  it("blueprints: save, place turned, list, export and import", async () => {
    const { world } = await setup();
    world.shape("box", { x: 20, y: 40, z: 20 }, { x: 23, y: 41, z: 21 }, "brick");
    world.set({ x: 23, y: 42, z: 21 }, "glass");
    const bp = world.saveBlueprint("Wall bit", { x: 20, y: 40, z: 20 }, { x: 23, y: 42, z: 21 });
    expect(bp.size).toEqual([4, 3, 2]);
    expect(world.blueprintNames()).toEqual(["Wall bit"]);
    expect(world.placeBlueprint("Wall bit", { x: 40, y: 40, z: 40 }, 1)).toBe(17);
    expect(world.get({ x: 40, y: 40, z: 40 })).toBe("brick");
    expect(world.get({ x: 41, y: 40, z: 43 })).toBe("brick"); // turned: 2 wide, 4 deep
    expect(world.get({ x: 43, y: 40, z: 40 })).toBe("");
    expect(world.previewBlueprint("Wall bit", { x: 50, y: 40, z: 50 }, 2)).toBe(17);
    const json = world.exportBlueprint("Wall bit");
    world.importBlueprint({ ...JSON.parse(json), name: "Copy" });
    expect(world.blueprintNames().sort()).toEqual(["Copy", "Wall bit"]);
    expect(() => world.placeBlueprint("Nope", { x: 0, y: 40, z: 0 })).toThrow(/no blueprint "Nope"/);
    expect(() => world.importBlueprint({ name: 1 })).toThrow(/isn't a blueprint/);
  });

  it("water and fire aren't solid: you sink through water, aiming passes through it unless you ask; you can build in it", async () => {
    const { world, player, cam, run } = await setup();
    world.dig({ x: 8, y: 36, z: 8 }, 3); // a pit under the player…
    run(1.5);
    const bottom = player.position.y;
    player.position.y += 2.2; // lift the player out of the pit…
    run(1 / 60);
    world.shape("box", { x: 4, y: 30, z: 4 }, { x: 12, y: 39, z: 12 }, "water"); // …fill it with water…
    expect(world.get({ x: 8, y: 36, z: 8 })).toBe("water");
    run(1.5); // …and let go
    expect(player.position.y).toBeCloseTo(bottom, 1); // fell through the water to the bottom
    cam.rotation.x = -Math.PI / 2 + 0.001;
    run(1 / 60);
    expect(world.aim(cam)!.material).not.toBe("water");
    expect(world.aim(cam, 6, true)!.material).toBe("water");
    expect(world.set({ x: 11, y: 38, z: 11 }, "planks")).toBe(true); // replaces the water
    world.set({ x: 20, y: 40, z: 20 }, "fire");
    expect(world.get({ x: 20, y: 40, z: 20 })).toBe("fire");
  });

  it("the living world runs: sand falls, water flows into a hole you dig, fire burns planks", async () => {
    const { world, run } = await setup();
    world.shape("box", { x: 20, y: 50, z: 20 }, { x: 20, y: 55, z: 20 }, "sand");
    world.shape("box", { x: 30, y: 40, z: 4 }, { x: 34, y: 40, z: 8 }, "water"); // a sheet of water…
    run(1);
    expect(world.get({ x: 20, y: 50, z: 20 })).toBe(""); // the sand fell
    expect(world.get({ x: 20, y: 40, z: 20 })).toBe("sand");
    world.removeShape("box", { x: 36, y: 34, z: 4 }, { x: 38, y: 39, z: 8 }); // …and a hole beside it
    run(4);
    let inHole = 0;
    for (let y = 34; y < 40; y++) for (let z = 4; z <= 8; z++) for (let x = 36; x <= 38; x++) if (world.get({ x, y, z }) === "water") inHole++;
    expect(inHole).toBeGreaterThan(5);
    world.shape("box", { x: 50, y: 40, z: 50 }, { x: 56, y: 44, z: 56 }, "planks", true);
    expect(world.ignite({ x: 53, y: 45, z: 53 })).toBe(true);
    expect(world.get({ x: 53, y: 45, z: 53 })).toBe("fire");
    run(15);
    let planks = 0;
    for (let y = 40; y <= 44; y++) for (let z = 50; z <= 56; z++) for (let x = 50; x <= 56; x++) if (world.get({ x, y, z }) === "planks") planks++;
    expect(planks).toBeLessThan(100);
  });

  it("buckets scoop and pour; with the living world off nothing moves", async () => {
    const { world, run } = await setup();
    world.removeShape("box", { x: 20, y: 30, z: 20 }, { x: 25, y: 39, z: 25 });
    world.shape("box", { x: 20, y: 30, z: 20 }, { x: 25, y: 39, z: 25 }, "water");
    expect(world.scoop({ x: 22, y: 39, z: 22 }, 64)).toBe(64);
    expect(world.get({ x: 22, y: 39, z: 22 })).toBe("");
    expect(world.pour({ x: 40, y: 40, z: 40 }, 64)).toBe(64);
    // digging under water removes the ground, not the water (the water then flows into the hole)
    const before = world.save().world;
    expect(world.dig({ x: 22, y: 33, z: 22 }, 2)).toBe(0); // only water around there: nothing dug
    expect(world.removeShape("box", { x: 20, y: 35, z: 20 }, { x: 25, y: 36, z: 25 })).toBe(0);
    expect(world.save().world).toEqual(before);
    expect(world.dig({ x: 22, y: 29, z: 22 }, 2)).toBeGreaterThan(0); // the ground under the pond
    world.livingWorld = false;
    world.shape("box", { x: 10, y: 50, z: 30 }, { x: 10, y: 52, z: 30 }, "sand");
    run(1);
    expect(world.get({ x: 10, y: 52, z: 30 })).toBe("sand");
    world.livingWorld = true;
    run(1);
    expect(world.get({ x: 10, y: 40, z: 30 })).toBe("sand");
  });

  it("walking away drops far chunks; save/load keeps edits and blueprints", async () => {
    const { world, player, run } = await setup();
    world.set({ x: 4, y: 45, z: 4 }, "brick");
    world.saveBlueprint("one", { x: 4, y: 45, z: 4 }, { x: 4, y: 45, z: 4 });
    player.position.set((6 * CHUNK + 4) * VOXEL, 12, 2);
    run(1.5);
    expect(world.isShown("0,1,0")).toBe(false);
    expect(world.isShown("6,1,0")).toBe(true);
    const saved = JSON.parse(JSON.stringify(world.save()));
    const { world: fresh } = await setup();
    fresh.load(saved);
    expect(fresh.get({ x: 4, y: 45, z: 4 })).toBe("brick");
    expect(fresh.blueprintNames()).toEqual(["one"]);
  });
});
