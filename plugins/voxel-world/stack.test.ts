import { describe, it, expect } from "vitest";
import { Node3D, Camera3D, CharacterBody3D, CollisionShape3D, PhysicsWorld, SceneTree } from "@engine/runtime";
import { VoxelWorld } from "./main";

class Walker extends CharacterBody3D {
  _physicsProcess(delta: number) { this.velocity.y -= 20 * delta; this.moveAndSlide(delta); }
}
async function setup() {
  const root = new Node3D();
  const world = new VoxelWorld();
  world.name = "World"; world.viewDistance = 1; world.heightChunks = 3; world.standardWorld = false; world.blocks = "";
  root.addChild(world);
  const player = new Walker(); player.name = "Player";
  const shape = new CollisionShape3D(); shape.shape = { kind: "capsule", size: [0.6, 1.8, 0.6] }; player.addChild(shape);
  const cam = new Camera3D(); cam.position.y = 0.7; player.addChild(cam);
  root.addChild(player); player.position.set(2.1, 12, 2.1);
  const physics = await PhysicsWorld.create(); physics.addTree(root);
  const tree = new SceneTree(root, { mode: "play", physics }); tree.start();
  const run = (s: number) => { for (let t = 0; t < s; t += 1 / 60) tree.tick(1 / 60); };
  run(1.5);
  return { world, cam, run, player };
}
const meshes = (w: VoxelWorld) => {
  const out: Record<string, number> = {};
  for (const [k, s] of (w as unknown as { shown: Map<string, { mesh: { geometry: { getAttribute(n: string): { count: number } } } | null }> }).shown) out[k] = s.mesh?.geometry.getAttribute("position").count ?? 0;
  return out;
};
describe("stacking 1 m blocks", () => {
  for (const [name, a, b] of [
    ["on top, inside one chunk", { x: 20, y: 40, z: 20 }, { x: 20, y: 44, z: 20 }],
    ["on top, across a chunk border", { x: 20, y: 60, z: 20 }, { x: 20, y: 64, z: 20 }],
    ["beside, across a chunk border", { x: 28, y: 40, z: 20 }, { x: 32, y: 40, z: 20 }],
  ] as const)
    it(`the drawn world matches after placing ${name}`, async () => {
      const { world, run } = await setup();
      world.placeBlock(a, "brick");
      run(0.2);
      world.placeBlock(b, "stone");
      run(0.2);
      expect(world.get(a)).toBe("brick");
      const drawn = meshes(world);
      world.setColor("brick", "#a0503c"); // rebuilds every chunk from the voxels
      expect(drawn).toEqual(meshes(world));
    });
});
