/**
 * Plays Voxel Valley (Silk + the Voxel World plugin) from its real files: lands on the hills, walks and jumps,
 * then on a stone platform digs, chisels, places a block, builds a box with two clicks (seeing the preview),
 * copies it as a blueprint and pastes it turned.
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

type Cell = { x: number; y: number; z: number };
type World = Node & {
  get(c: Cell): string;
  aim(cam: Camera3D, reach?: number): { cell: Cell; place: Cell; normal: Cell } | null;
  shape(kind: string, a: Cell, b: Cell, m: string, hollow?: boolean): number;
  removeShape(kind: string, a: Cell, b: Cell): number;
  blockCells(c: Cell): Cell[];
  shapeCells(kind: string, a: Cell, b: Cell): Cell[];
  blueprintNames(): string[];
  previewVisible: boolean;
  grid: { topAt(x: number, z: number): number };
};
type Player = CharacterBody3D & { tool: number; corner: Cell | null; bucket: number };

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
  it("walk, then dig, chisel, place a block, build a box, copy and paste it", async () => {
    setJSONLoader(async (p) => read(p));
    const project = read("project.json");
    Input.reset();
    Input.setActions(project.input);
    const load = async (p: string) => (await import(path.join(PROJECT, p))) as ScriptModule;
    const manifests = project.plugins.map((id: string) => ({ ...read(`plugins/${id}/plugin.json`), id }));
    expect((await loadPlugins(manifests, load)).loaded).toEqual(["voxel-world"]);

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
    const world = scene.getNode<World>("World")!;
    const player = scene.getNode<Player>("Player")!;
    const cam = player.getNode<Camera3D>("Camera3D")!;
    const hud = scene.getNode<Label>("Hotbar")!;
    expect(player.isOnFloor()).toBe(true);
    expect(hud.text).toMatch(/Tool 1: dig .*Material: planks/);

    // Walk forward and jump.
    const x0 = player.position.x, z0 = player.position.z;
    Input.pressAction("move_back"); // the start faces the lake: walk back up the shore
    await tick(rt, 1);
    Input.releaseAction("move_back");
    expect(Math.hypot(player.position.x - x0, player.position.z - z0)).toBeGreaterThan(2);
    await tick(rt, 1);

    // A flat stone platform up in the air, so what follows doesn't depend on the hills.
    const px = Math.floor(player.position.x / 0.25), pz = Math.floor(player.position.z / 0.25);
    let top = 0;
    for (let x = px - 20; x <= px + 20; x += 4) for (let z = pz - 20; z <= pz + 20; z += 4) top = Math.max(top, world.grid.topAt(x, z));
    const P = Math.ceil((top + 20) / 4) * 4 - 1; // platform top, just under a 1 m line
    world.removeShape("box", { x: px - 20, y: P + 1, z: pz - 20 }, { x: px + 20, y: P + 16, z: pz + 20 });
    world.shape("box", { x: px - 16, y: P, z: pz - 16 }, { x: px + 16, y: P, z: pz + 16 }, "stone");
    player.position.set((px + 0.5) * 0.25, (P + 1) * 0.25 + 1, (pz + 0.5) * 0.25);
    player.rotation.y = 0;
    await tick(rt, 1);
    expect(player.isOnFloor()).toBe(true);
    cam.rotation.x = -0.9; // look down at the platform a little ahead
    await tick(rt, 1 / 30);
    const aim = () => world.aim(cam, 8)!;
    const ahead = aim();
    expect(ahead.cell.y).toBe(P);

    // 1 Dig: a hole in the platform.
    await tap(rt, "use");
    expect(world.get(ahead.cell)).toBe("");
    // 2 Chisel: one voxel of planks on the platform, then take it off again.
    await tap(rt, "tool_2");
    cam.rotation.x = -0.6; // past the hole
    await tick(rt, 1 / 30);
    const near = aim();
    await tap(rt, "alt");
    expect(world.get(near.place)).toBe("planks");
    await tap(rt, "use");
    expect(world.get(near.place)).toBe("");
    // 3 Block: E → brick, a 1 m block.
    await tap(rt, "next_material");
    expect(hud.text).toMatch(/brick/);
    await tap(rt, "tool_3");
    expect(world.previewVisible).toBe(true); // shows where the block goes
    const spot = aim().place;
    await tap(rt, "alt");
    for (const c of world.blockCells(spot)) expect(world.get(c)).toBe("brick");
    await tap(rt, "use"); // and remove it
    expect(world.get(world.blockCells(spot)[0])).toBe("");

    // 4 Box (hollow): two right clicks with a preview in between.
    await tap(rt, "tool_4");
    await tap(rt, "hollow");
    expect(hud.text).toMatch(/hollow \(H\): on/);
    player.rotation.y = 0.6;
    await tick(rt, 1 / 30);
    const a = aim().place;
    await tap(rt, "alt");
    expect(player.corner).toEqual(a);
    expect(hud.text).toMatch(/other corner/);
    player.rotation.y = -0.6;
    await tick(rt, 1 / 30);
    expect(world.previewVisible).toBe(true);
    const b = aim().place;
    await tap(rt, "alt");
    expect(player.corner).toBeNull();
    expect(world.get(a)).toBe("brick");
    expect(world.get(b)).toBe("brick");

    // 9 Copy the box (two corners), which switches to 0 Paste; paste it turned somewhere else.
    await tap(rt, "tool_9");
    player.rotation.y = 0.6;
    await tick(rt, 1 / 30);
    await tap(rt, "alt");
    player.rotation.y = -0.6;
    await tick(rt, 1 / 30);
    await tap(rt, "alt");
    expect(world.blueprintNames()).toEqual(["Blueprint 1"]);
    expect(player.tool).toBe(9);
    expect(hud.text).toMatch(/Blueprint 1/);
    await tap(rt, "turn");
    player.rotation.y = Math.PI; // turn round: empty platform behind
    await tick(rt, 1 / 30);
    const at = aim().place;
    expect(world.previewVisible).toBe(true);
    await tap(rt, "alt");
    expect(world.get(at)).not.toBe("");

    // - Bucket: fill it from a puddle ahead, pour it out behind.
    player.rotation.y = Math.PI / 2;
    await tick(rt, 1 / 30);
    const puddle = aim().place;
    world.shape("box", { x: puddle.x - 3, y: P + 1, z: puddle.z - 3 }, { x: puddle.x + 3, y: P + 1, z: puddle.z + 3 }, "water");
    await tap(rt, "tool_minus");
    expect(hud.text).toMatch(/bucket .*empty/);
    await tap(rt, "use");
    expect(player.bucket).toBeGreaterThan(30);
    const carried = player.bucket;
    player.rotation.y = -Math.PI / 2;
    await tick(rt, 1 / 30);
    const dry = aim().place;
    await tap(rt, "alt");
    expect(player.bucket).toBe(0);
    let poured = 0;
    for (const c of [dry, { ...dry, x: dry.x + 1 }, { ...dry, x: dry.x - 1 }, { ...dry, z: dry.z + 1 }]) if (world.get(c) === "water") poured++;
    expect(poured).toBeGreaterThan(0);
    expect(carried).toBeLessThanOrEqual(64);

    // = Fire: a planks block ahead catches and burns down.
    player.rotation.y = Math.PI;
    await tick(rt, 1 / 30);
    const wood = aim().place;
    world.shape("box", wood, { x: wood.x + 3, y: wood.y + 3, z: wood.z - 3 }, "planks");
    await tap(rt, "tool_equal");
    player.position.y += 0; // stay put
    cam.rotation.x = -0.4;
    await tick(rt, 1 / 30);
    await tap(rt, "alt");
    const burning = () => world.shapeCells("box", wood, { x: wood.x + 3, y: wood.y + 3, z: wood.z - 3 }).filter((c) => world.get(c) === "planks").length;
    await tick(rt, 12);
    expect(burning()).toBeLessThan(50);
    expect(rt.tree.errors ?? []).toEqual([]);
  }, 120000);
});

describe("Voxel Valley's copy of Voxel World", () => {
  it("matches the official plugin (copy it again with Add after changing plugins/voxel-world)", () => {
    const official = path.resolve(__dirname, "../plugins/voxel-world");
    for (const f of ["plugin.json", "main.ts", "grid.ts", "mesher.ts", "shapes.ts", "blueprint.ts", "sim.ts", "help/voxel-world.md"])
      expect(fs.readFileSync(path.join(PROJECT, "plugins/voxel-world", f)).equals(fs.readFileSync(path.join(official, f))), f).toBe(true);
  });
});
