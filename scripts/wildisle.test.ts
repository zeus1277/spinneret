/**
 * Plays the Wild Isle example (all Silk) from its real scene: a generated island, trees, chopping wood,
 * crafting and placing a wall, eating, hunger and day/night. Textures are stubbed; physics is real.
 */
import { describe, it, expect, afterAll } from "vitest";
import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import {
  createGameRuntime, Input, PhysicsWorld2D, sceneHas2DPhysics, setTextureLoader, setJSONLoader,
  TileMapLayer, BuildGhost, CharacterBody2D, Node2D, Inventory, Stat, DayNightCycle, Label, Game,
  type Node, type ScriptModule,
} from "@engine/runtime";

const PROJECT = path.resolve(__dirname, "../examples/wild-isle");
const read = (p: string) => JSON.parse(fs.readFileSync(path.join(PROJECT, p), "utf8"));

afterAll(() => {
  setTextureLoader(null);
  setJSONLoader(null);
  Input.setPointerMapper(null);
  Input.reset();
});

async function tick(rt: { tree: { tick(d: number): void } }, seconds: number) {
  for (let t = 0; t < seconds; t += 1 / 60) {
    rt.tree.tick(1 / 60);
    await new Promise((r) => setTimeout(r, 0));
  }
}
async function tap(rt: { tree: { tick(d: number): void } }, action: string) {
  Input.pressAction(action);
  await tick(rt, 1 / 30);
  Input.releaseAction(action);
  await tick(rt, 1 / 30);
}

async function start() {
  const sizes: Record<string, [number, number]> = { "tiles.png": [128, 64], "wall.png": [32, 32], "explorer.png": [16, 24], "sheep.png": [20, 14], "tree.png": [32, 48] };
  setTextureLoader(async (p) => {
    const t = new THREE.Texture();
    const [w, h] = sizes[p.split("/").pop()!] ?? [16, 16];
    (t as unknown as { image: unknown }).image = { width: w, height: h };
    return t;
  });
  setJSONLoader(async (p) => read(p));
  const project = read("project.json");
  Input.reset();
  Input.setActions(project.input);
  let physics2d: PhysicsWorld2D | undefined;
  const rt = await createGameRuntime({
    fetchJSON: async (p) => (fs.existsSync(path.join(PROJECT, p)) ? read(p) : null),
    loadScript: async (p) => (await import(path.join(PROJECT, p))) as ScriptModule,
    ensurePhysics: async (nodes: Node) => {
      if (!physics2d && sceneHas2DPhysics(nodes)) {
        physics2d = await PhysicsWorld2D.create();
        rt.tree.physics2d = physics2d;
        physics2d.addTree(rt.root);
      }
    },
  });
  await rt.changeScene(project.mainScene);
  rt.tree.start();
  await tick(rt, 0.5);
  return rt;
}

describe("Wild Isle", () => {
  it("generates the same island and trees for the seed", async () => {
    const rt = await start();
    const isle = rt.currentScene as Node2D;
    const ground = isle.getNode<TileMapLayer>("Ground")!;
    const tiles = new Map<number, number>();
    for (let y = 0; y < 28; y++) for (let x = 0; x < 28; x++) tiles.set(ground.getCell(x, y), (tiles.get(ground.getCell(x, y)) ?? 0) + 1);
    expect(tiles.get(3)).toBeGreaterThan(150); // water all round
    expect((tiles.get(0) ?? 0) + (tiles.get(1) ?? 0)).toBeGreaterThan(150); // land in the middle
    expect(ground.getCell(0, 0)).toBe(3); // corners are sea
    const trees = Game.getNodesInGroup("trees");
    expect(trees.length).toBeGreaterThan(5);
    const first = trees.map((t) => `${(t as Node2D).position.x},${(t as Node2D).position.y}`).sort();

    const again = await start();
    expect(Game.getNodesInGroup("trees").map((t) => `${(t as Node2D).position.x},${(t as Node2D).position.y}`).sort()).toEqual(first);
    void again;
  });

  it("chop wood, craft a wall, place it, pick it up; eat; hunger and the clock move on", async () => {
    const rt = await start();
    const isle = rt.currentScene as Node2D;
    const ground = isle.getNode<TileMapLayer>("Ground")!;
    const walls = isle.getNode<TileMapLayer>("Walls")!;
    const player = isle.getNode<CharacterBody2D>("Player")!;
    const bag = player.getNode<Inventory>("Inventory")!;
    const hunger = player.getNode<Stat>("Hunger")!;
    const sky = isle.getNode<DayNightCycle>("DayNight")!;

    // Stand next to a tree and chop it.
    const trees = Game.getNodesInGroup<Node2D>("trees");
    const tree = trees[0];
    const tc = ground.globalToMap(tree.globalPosition);
    expect(ground.occupant(tc.x, tc.y)).toBe(tree);
    player.position.set(tree.globalPosition.x + 12, tree.globalPosition.y + 4);
    await tick(rt, 0.05);
    await tap(rt, "use");
    expect(bag.count("wood")).toBe(3);
    expect(Game.getNodesInGroup("trees")).not.toContain(tree);
    expect(ground.occupant(tc.x, tc.y)).toBeNull();

    // Craft a wall (2 wood).
    await tap(rt, "craft");
    expect([bag.count("wood"), bag.count("wall")]).toEqual([1, 1]);
    await tap(rt, "craft"); // only 1 wood left: nothing happens
    expect(bag.count("wall")).toBe(1);

    // Place it next to the player, on land.
    const pc = ground.globalToMap(player.globalPosition);
    const spots = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, -1]].map(([dx, dy]) => ({ x: pc.x + dx, y: pc.y + dy }));
    const target = spots.find((s) => ground.getCell(s.x, s.y) !== 3 && ground.isCellFree(s.x, s.y))!;
    Input.setPointerMapper(() => ground.mapToGlobal(target));
    await tick(rt, 0.05);
    const ghost = isle.getNode<BuildGhost>("Builder")!;
    expect(ghost.valid).toBe(true);
    await tap(rt, "build");
    expect(walls.getCell(target.x, target.y)).toBe(5);
    expect(bag.count("wall")).toBe(0);
    await tap(rt, "remove");
    expect(walls.getCell(target.x, target.y)).toBe(-1);
    expect(bag.count("wall")).toBe(1);

    // Eating a berry fills hunger.
    hunger.value = 50;
    bag.remove("berry", bag.count("berry")); // chopping sometimes drops one; start from none
    bag.add("berry", 1);
    await tap(rt, "eat");
    expect(hunger.value).toBeGreaterThan(75);
    expect(bag.count("berry")).toBe(0);

    // Time passes: hunger drains, the day moves on, the HUD says so.
    const h0 = hunger.value, t0 = sky.time;
    await tick(rt, 2);
    expect(hunger.value).toBeLessThan(h0);
    expect(sky.time).toBeGreaterThan(t0);
    expect(isle.getNode<Label>("HUD")!.text).toMatch(/Day 1, \d+:00 {3}Wood 1 {3}Walls 1/);
  }, 30000);
});
