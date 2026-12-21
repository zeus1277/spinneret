/** The VoxelTerrain node with real physics: chunks around the player, solid ground, digging, blocks, aiming. */
import { describe, it, expect } from "vitest";
import { Node3D, Camera3D, CharacterBody3D, CollisionShape3D, PhysicsWorld, Physics3D, SceneTree } from "@engine/runtime";
import { VoxelTerrain } from "./main";
import { MATERIALS, SIZE } from "./voxels";

class Walker extends CharacterBody3D {
  _physicsProcess(delta: number) {
    this.velocity.y -= 20 * delta;
    this.moveAndSlide(delta);
  }
}

async function setup(flat = true) {
  const root = new Node3D();
  const terrain = new VoxelTerrain();
  terrain.name = "Terrain";
  terrain.viewDistance = 1;
  terrain.heightChunks = 2;
  root.addChild(terrain);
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
  const physics = await PhysicsWorld.create();
  physics.addTree(root);
  const tree = new SceneTree(root, { mode: "play", physics });
  if (flat) {
    terrain.standardWorld = false;
    tree.start();
    terrain.setGenerator((x, y) => ({ density: Math.max(-1, Math.min(1, 10 - y)), material: y <= 1 ? MATERIALS.bedrock : MATERIALS.grass }));
  } else tree.start();
  const run = (s: number) => {
    for (let t = 0; t < s; t += 1 / 60) tree.tick(1 / 60);
  };
  return { root, terrain, player, cam, tree, run };
}

describe("VoxelTerrain node", () => {
  it("draws the chunks around the player and you can stand on the ground", async () => {
    const { terrain, player, run } = await setup();
    expect(terrain.chunkCount).toBe(3 * 3 * 2);
    player.position.set(4, 14, 4);
    run(2);
    expect(player.isOnFloor()).toBe(true);
    expect(player.position.y).toBeGreaterThan(10.4);
    expect(player.position.y).toBeLessThan(11.2);
    expect(terrain.surfaceHeight(4, 4)).toBeCloseTo(10, 0);
  });

  it("digging under the player drops it into the hole (the collider is rebuilt with the mesh)", async () => {
    const { terrain, player, run } = await setup();
    player.position.set(4, 12, 4);
    run(1.5);
    const y0 = player.position.y;
    terrain.dig({ x: 4, y: 9.5, z: 4 }, 2.5);
    run(1.5);
    expect(player.position.y).toBeLessThan(y0 - 1);
    expect(player.isOnFloor()).toBe(true);
  });

  it("aims at what the camera looks at: the ground, then a block placed there", async () => {
    const { terrain, player, cam, run } = await setup();
    player.position.set(4, 12, 4);
    run(1.5);
    cam.rotation.x = -Math.PI / 2 + 0.01; // look straight down
    run(1 / 60);
    const a = terrain.aim(cam, 6, player)!;
    expect(a).not.toBeNull();
    expect(a.isBlock).toBe(false);
    expect(a.position.y).toBeCloseTo(10, 0);
    expect(terrain.placeBlock(a.placeCell, "planks")).toBe(true);
    expect(terrain.blockAt(a.placeCell)).toBe("planks");
    run(1 / 60);
    const b = terrain.aim(cam, 6, player)!;
    expect(b.isBlock).toBe(true);
    expect(terrain.removeBlock(b.blockCell)).toBe("planks");
    expect(terrain.blockAt(b.blockCell)).toBe(""); // nothing there now
    expect(terrain.materialAt({ x: 4, y: 14, z: 4 })).toBe(""); // air
  });

  it("walking far draws new chunks and drops the old ones; changes are kept", async () => {
    const { terrain, player, run, tree } = await setup();
    player.position.set(4, 12, 4);
    run(1);
    terrain.dig({ x: 4, y: 9, z: 4 }, 2);
    expect(terrain.materialAt({ x: 4, y: 9, z: 4 })).toBe("");
    player.position.set(5 * SIZE, 12, 4);
    run(1);
    expect(tree.errors).toEqual([]);
    // the view around the new place is all there (old chunks a chunk beyond it may linger)
    const shown = new Set((terrain as unknown as { shown: Map<string, unknown> }).shown.keys());
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) for (let cy = 0; cy < 2; cy++) expect(shown.has(`${4 + dx},${cy},${0 + dz}`) || shown.has(`${5 + dx},${cy},${0 + dz}`)).toBe(true);
    expect(shown.has("0,0,0")).toBe(false); // the start is far behind
    player.position.set(4, 12, 4);
    run(1);
    expect(terrain.materialAt({ x: 4, y: 9, z: 4 })).toBe("");
    expect(Physics3D.raycast({ x: 4, y: 30, z: 4 }, { x: 4, y: -5, z: 4 }, { exclude: player })!.position.y).toBeLessThan(9);
  });

  it("fill builds ground of a material; unknown materials are a clear error", async () => {
    const { terrain, run } = await setup();
    run(0.1);
    terrain.fill({ x: 2, y: 11, z: 2 }, 1.5, "stone");
    expect(terrain.materialAt({ x: 2, y: 11, z: 2 })).toBe("stone");
    expect(() => terrain.fill({ x: 2, y: 11, z: 2 }, 1, "cheese")).toThrow(/no material "cheese"/);
  });

  it("the standard world loads and is solid under you", async () => {
    const { terrain, player, run } = await setup(false);
    const h = terrain.surfaceHeight(8, 8);
    expect(h).toBeGreaterThan(5);
    player.position.set(8, h + 2, 8);
    run(2);
    expect(player.isOnFloor()).toBe(true);
  });
});
