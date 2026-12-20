/**
 * Plays Deep Dig (Silk + the Block World plugin) from its real files: the plugin loads like in the game, the
 * player starts on grass, chops a tree, crafts torches, places one, digs down into the dark and climbs back.
 */
import { describe, it, expect, afterAll } from "vitest";
import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import {
  createGameRuntime, Input, PhysicsWorld2D, sceneHas2DPhysics, setTextureLoader, setJSONLoader, loadPlugins,
  CharacterBody2D, Inventory, CanvasModulate, Label, PointLight2D, type Node, type ScriptModule,
} from "@engine/runtime";

const PROJECT = path.resolve(__dirname, "../examples/deep-dig");
const read = (p: string) => JSON.parse(fs.readFileSync(path.join(PROJECT, p), "utf8"));

afterAll(() => {
  setTextureLoader(null);
  setJSONLoader(null);
  Input.reset();
});

type World = Node & {
  level: number;
  cellAt(p: { x: number; y: number }): { x: number; y: number };
  cellCenter(c: { x: number; y: number }): { x: number; y: number };
  getBlock(x: number, y: number): string | null;
  getFloor(x: number, y: number): string | null;
  setBlock(x: number, y: number, b: string | null): void;
  isHole(x: number, y: number): boolean;
};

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

describe("Deep Dig", () => {
  it("chop, craft torches, light the way, dig down into the dark and climb back up", async () => {
    setTextureLoader(async () => {
      const t = new THREE.Texture();
      (t as unknown as { image: unknown }).image = { width: 128, height: 128 };
      return t;
    });
    setJSONLoader(async (p) => read(p));
    const project = read("project.json");
    Input.reset();
    Input.setActions(project.input);
    const load = async (p: string) => (await import(path.join(PROJECT, p))) as ScriptModule;
    const manifests = project.plugins.map((id: string) => ({ ...read(`plugins/${id}/plugin.json`), id }));
    const r = await loadPlugins(manifests, load);
    expect(r.loaded).toEqual(["block-world"]);

    let physics2d: PhysicsWorld2D | undefined;
    const rt = await createGameRuntime({
      fetchJSON: async (p) => (fs.existsSync(path.join(PROJECT, p)) ? read(p) : null),
      loadScript: load,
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
    await tick(rt, 0.3);
    const world = rt.currentScene as World;
    expect(world.typeName).toBe("BlockWorld");
    const player = world.getNode<CharacterBody2D & { facing: { x: number; y: number } }>("Player")!;
    const bag = player.getNode<Inventory>("Inventory")!;

    // Started on open grass.
    const here = world.cellAt(player.globalPosition);
    expect(world.getFloor(here.x, here.y)).toBe("grass");
    expect(world.getBlock(here.x, here.y)).toBeNull();

    // Put a tree right in front (down-right in the isometric grid) and chop it: hardness 2.
    const ahead = { x: here.x + 1, y: here.y };
    world.setBlock(ahead.x, ahead.y, "tree");
    player.facing = { x: 16, y: 8 };
    await tap(rt, "use");
    expect(world.getBlock(ahead.x, ahead.y)).toBe("tree");
    await tap(rt, "use");
    expect(world.getBlock(ahead.x, ahead.y)).toBeNull();
    expect(bag.count("wood")).toBe(1);

    // Craft torches (1 wood + 1 coal → 4) and place one where the tree was.
    bag.add("coal", 1);
    await tap(rt, "craft");
    expect(bag.count("torch")).toBe(3 + 4);
    const lights = () => world.children.filter((c) => c instanceof PointLight2D).length;
    const before = lights();
    if (world.getFloor(ahead.x, ahead.y) !== "water") {
      await tap(rt, "place");
      expect(world.getBlock(ahead.x, ahead.y)).toBe("torch");
      expect(lights()).toBe(before + 1);
      expect(bag.count("torch")).toBe(6);
    }

    // Dig down where we stand, go down into the dark, and climb back up.
    const dark = world.getNode<CanvasModulate>("Dark")!;
    await tap(rt, "dig");
    expect(world.isHole(here.x, here.y)).toBe(true);
    await tap(rt, "dig");
    expect(world.level).toBe(1);
    expect(dark.enabled).toBe(true);
    expect(world.getNode<Label>("HUD")!.text).toMatch(/^Level 1 down/);
    expect(world.getFloor(here.x, here.y)).toBe("ladder");
    await tap(rt, "dig");
    expect(world.level).toBe(0);
    expect(dark.enabled).toBe(false);
    expect(world.getNode<Label>("HUD")!.text).toMatch(/^Surface .*wood 0|^Surface/);
  }, 30000);
});

describe("Deep Dig's copy of Block World", () => {
  it("matches the official plugin (copy it again with Add after changing plugins/block-world)", () => {
    const official = path.resolve(__dirname, "../plugins/block-world");
    for (const f of ["plugin.json", "main.ts", "world.ts", "help/block-world.md", "assets/blocks.png", "assets/blocks.tileset.json"])
      expect(fs.readFileSync(path.join(PROJECT, "plugins/block-world", f)).equals(fs.readFileSync(path.join(official, f))), f).toBe(true);
  });
});
