/** Cutting trees down in a running world: the top comes down, gives logs and sticks, its leaves fade. */
import { describe, it, expect } from "vitest";
import { Node3D, SceneTree, Items } from "@engine/runtime";
import { VoxelWorld } from "./main";

async function setup() {
  const root = new Node3D();
  const world = new VoxelWorld();
  world.viewDistance = 1;
  world.heightChunks = 3;
  world.standardWorld = false; // flat: the ground's top voxel is y = 39
  world.blocks = "";
  world.livingWorld = false;
  root.addChild(world);
  const tree = new SceneTree(root, { mode: "play" });
  tree.start();
  const run = (s: number) => {
    for (let t = 0; t < s; t += 1 / 30) tree.tick(1 / 30);
  };
  run(0.2);
  // a tree on the ground at (40, 40, 40): 2 × 2 trunk, a thin branch, leaves on top
  for (let y = 40; y < 56; y++) for (const [x, z] of [[40, 40], [41, 40], [40, 41], [41, 41]]) world.set({ x, y, z }, "wood");
  for (let x = 42; x <= 48; x++) world.set({ x, y: 52, z: 40 }, "wood");
  for (let x = 37; x <= 44; x++) for (let z = 37; z <= 44; z++) for (let y = 56; y <= 58; y++) world.set({ x, y, z }, "leaves");
  return { world, run };
}

describe("felling trees in the world", () => {
  it("cutting through the trunk brings the top down: logs and sticks, and the leaves fade a few seconds later", async () => {
    Items.define({ id: "stick", name: "Stick" });
    const { world, run } = await setup();
    const got: { item: string; count: number }[][] = [];
    world.felled.connect((_at, drops) => got.push(drops));
    world.leafFade = [1, 2];
    for (const [x, z] of [[40, 40], [41, 40], [40, 41], [41, 41]]) world.set({ x, y: 44, z }, "");
    expect(got).toHaveLength(1);
    const logs = got[0].find((d) => d.item === "wood")!.count;
    const sticks = got[0].find((d) => d.item === "stick")!.count;
    expect(logs).toBeGreaterThan(30);
    expect(sticks).toBeGreaterThanOrEqual(1);
    expect(world.get({ x: 40, y: 50, z: 40 })).toBe(""); // the top is gone
    expect(world.get({ x: 40, y: 42, z: 40 })).toBe("wood"); // the stump stays
    expect(world.get({ x: 40, y: 57, z: 40 })).toBe("leaves"); // leaves are still there…
    run(2.5);
    expect(world.get({ x: 40, y: 57, z: 40 })).toBe(""); // …until they fade
  });

  it("taking a bit off a standing tree changes nothing else", async () => {
    const { world, run } = await setup();
    let n = 0;
    world.felled.connect(() => n++);
    world.set({ x: 40, y: 44, z: 40 }, "");
    run(3);
    expect(n).toBe(0);
    expect(world.get({ x: 40, y: 57, z: 40 })).toBe("leaves");
  });
});
