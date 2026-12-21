/**
 * Plays Voxel Valley (Silk + the Voxel Terrain plugin) from its real files: lands on the hills, walks,
 * jumps, digs a hole, places and takes back a block, raises the ground and switches what it builds with.
 */
import { describe, it, expect, afterAll } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { createGameRuntime, Input, PhysicsWorld, sceneHasPhysics, setJSONLoader, loadPlugins, CharacterBody3D, Camera3D, Label, type Node, type ScriptModule } from "@engine/runtime";

const PROJECT = path.resolve(__dirname, "../examples/voxel-valley");
const read = (p: string) => JSON.parse(fs.readFileSync(path.join(PROJECT, p), "utf8"));

afterAll(() => {
  setJSONLoader(null);
  Input.reset();
});

type Vec = { x: number; y: number; z: number };
type Terrain = Node & {
  chunkCount: number;
  surfaceHeight(x: number, z: number): number;
  materialAt(p: Vec): string;
  blockAt(c: Vec): string;
  aim(cam: Camera3D, reach?: number, exclude?: Node): { position: Vec; normal: Vec; blockCell: Vec; placeCell: Vec; isBlock: boolean } | null;
};
type Player = CharacterBody3D & { chosen: number; blocks: string[] };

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

describe("Voxel Valley", () => {
  it("land on the hills, walk and jump, dig, build a block, take it back, raise the ground", async () => {
    setJSONLoader(async (p) => read(p));
    const project = read("project.json");
    Input.reset();
    Input.setActions(project.input);
    const load = async (p: string) => (await import(path.join(PROJECT, p))) as ScriptModule;
    const manifests = project.plugins.map((id: string) => ({ ...read(`plugins/${id}/plugin.json`), id }));
    expect((await loadPlugins(manifests, load)).loaded).toEqual(["voxel-terrain"]);

    let physics: PhysicsWorld | undefined;
    const rt = await createGameRuntime({
      fetchJSON: async (p) => (fs.existsSync(path.join(PROJECT, p)) ? read(p) : null),
      loadScript: load,
      ensurePhysics: async (nodes: Node) => {
        if (!physics && sceneHasPhysics(nodes)) physics = await PhysicsWorld.create();
        if (physics && rt && !rt.tree.physics) (rt.tree.physics = physics).addTree(rt.root);
      },
    });
    await rt.changeScene(project.mainScene);
    rt.tree.start();
    await tick(rt, 1.5);
    expect(rt.tree.errors ?? []).toEqual([]);
    const scene = rt.currentScene!;
    const terrain = scene.getNode<Terrain>("Terrain")!;
    const player = scene.getNode<Player>("Player")!;
    const cam = player.getNode<Camera3D>("Camera3D")!;
    const hotbar = scene.getNode<Label>("Hotbar")!;

    // Standing on the ground of a 7 × 7 chunk valley.
    expect(terrain.chunkCount).toBeGreaterThanOrEqual(7 * 7 * 3);
    expect(player.isOnFloor()).toBe(true);
    expect(Math.abs(player.position.y - 0.9 - terrain.surfaceHeight(player.position.x, player.position.z))).toBeLessThan(1);
    expect(hotbar.text).toMatch(/planks/);

    // Walk forward (−Z) for a second, then jump.
    const z0 = player.position.z;
    Input.pressAction("move_forward");
    await tick(rt, 1);
    Input.releaseAction("move_forward");
    expect(z0 - player.position.z).toBeGreaterThan(2.5);
    await tick(rt, 0.5);
    const y0 = player.position.y;
    Input.pressAction("jump");
    await tick(rt, 0.2);
    Input.releaseAction("jump");
    expect(player.position.y).toBeGreaterThan(y0 + 0.5);
    await tick(rt, 1.5);
    expect(player.isOnFloor()).toBe(true);

    // Look down a little ahead and dig: the ground there becomes air.
    cam.rotation.x = -1.0;
    await tick(rt, 1 / 30);
    const before = terrain.aim(cam, 6, player)!;
    expect(before).not.toBeNull();
    expect(before.isBlock).toBe(false);
    await tap(rt, "dig");
    const hole = { x: before.position.x - before.normal.x * 0.5, y: before.position.y - before.normal.y * 0.5, z: before.position.z - before.normal.z * 0.5 };
    expect(terrain.materialAt(hole)).toBe("");

    // Pick brick (2) and place a block where you look; it's solid, then take it back.
    await tap(rt, "slot_2");
    expect(hotbar.text).toMatch(/brick/);
    const spot = terrain.aim(cam, 6, player)!;
    await tap(rt, "build");
    expect(terrain.blockAt(spot.placeCell)).toBe("brick");
    const onBlock = terrain.aim(cam, 6, player)!;
    expect(onBlock.isBlock).toBe(true);
    await tap(rt, "dig");
    expect(terrain.blockAt(onBlock.blockCell)).toBe("");

    // E goes to the next one (stone); F raises stone ground where you look.
    await tap(rt, "next_block");
    expect(player.blocks[player.chosen]).toBe("stone");
    const ground = terrain.aim(cam, 6, player)!;
    await tap(rt, "raise");
    expect(terrain.materialAt({ x: ground.position.x + ground.normal.x * 0.8, y: ground.position.y + ground.normal.y * 0.8, z: ground.position.z + ground.normal.z * 0.8 })).toBe("stone");
    expect(rt.tree.errors ?? []).toEqual([]);
  }, 60000);
});

describe("Voxel Valley's copy of Voxel Terrain", () => {
  it("matches the official plugin (copy it again with Add after changing plugins/voxel-terrain)", () => {
    const official = path.resolve(__dirname, "../plugins/voxel-terrain");
    for (const f of ["plugin.json", "main.ts", "voxels.ts", "help/voxel-terrain.md"])
      expect(fs.readFileSync(path.join(PROJECT, "plugins/voxel-terrain", f)).equals(fs.readFileSync(path.join(official, f))), f).toBe(true);
  });
});
