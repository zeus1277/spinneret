/**
 * Plays the Iso Camp example from its real scene and scripts: walk, build a wall where the ghost is green,
 * watch a sheep's path avoid it, take it down, and climb the stairs. Textures are stubbed; physics is real.
 */
import { describe, it, expect, afterAll } from "vitest";
import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import {
  createGameRuntime, Input, PhysicsWorld2D, sceneHas2DPhysics, setTextureLoader, setJSONLoader,
  TileMapLayer, BuildGhost, CharacterBody2D, StaticBody2D, Area2D, Node2D, collectDrawables, Sprite2D,
  type Node, type ScriptModule,
} from "@engine/runtime";

const PROJECT = path.resolve(__dirname, "../examples/iso-survival");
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
    await Promise.resolve();
  }
}

describe("Iso Camp", () => {
  it("walk, build, path around it, take it down, climb the stairs", async () => {
    // Real image sizes, so tiles and sprites line up like in the browser.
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
    await tick(rt, 0.2);
    const camp = rt.currentScene as Node2D;
    expect(camp.ySort).toBe(true);
    const ground = camp.getNode<TileMapLayer>("Ground")!;
    const walls = camp.getNode<TileMapLayer>("Walls")!;
    const plateau = camp.getNode<TileMapLayer>("Plateau")!;
    expect(ground.shape).toBe("isometric");
    const player = camp.getNode<CharacterBody2D>("Player")!;

    // Trees take up their cells.
    const tree = camp.getNode<StaticBody2D>("Tree0")!;
    const tc = ground.globalToMap(tree.globalPosition);
    expect(ground.occupant(tc.x, tc.y)).toBe(tree);

    // Walk right.
    const x0 = player.globalPosition.x;
    Input.pressAction("move_right");
    await tick(rt, 0.5);
    Input.releaseAction("move_right");
    await tick(rt, 0.05);
    expect(player.globalPosition.x).toBeGreaterThan(x0 + 20);

    // Point at a free cell next to the player and click: a wall appears.
    const pc = ground.globalToMap(player.globalPosition);
    const target = { x: pc.x + 1, y: pc.y + 1 };
    expect(ground.isCellFree(target.x, target.y)).toBe(true);
    Input.setPointerMapper(() => ground.mapToGlobal(target));
    await tick(rt, 0.05);
    const ghost = camp.getNode<BuildGhost>("Builder")!;
    expect(ghost.cell).toEqual(target);
    expect(ghost.valid).toBe(true);
    Input.pressAction("build");
    await tick(rt, 0.05);
    Input.releaseAction("build");
    expect(walls.getCell(target.x, target.y)).toBe(5);
    await tick(rt, 0.05);
    expect(ghost.valid).toBe(false); // now taken

    // The sheep's pathfinding sees the new wall.
    const sheep = camp.getNode<CharacterBody2D & { grid: { isSolid(x: number, y: number): boolean } }>("Sheep1")!;
    expect(sheep.grid.isSolid(target.x, target.y)).toBe(true);

    // The wall draws in front of the player (it's lower on screen) under Y Sort.
    const order = collectDrawables(camp).map((d) => (d instanceof Sprite2D ? d.parent?.name : (d as unknown as { layer?: TileMapLayer }).layer?.name));
    const wallRow = collectDrawables(camp).findIndex((d) => (d as unknown as { layer?: TileMapLayer; rowY?: number }).layer === walls && (d as unknown as { rowY: number }).rowY > player.globalPosition.y);
    expect(wallRow).toBeGreaterThan(order.indexOf("Player"));

    // Right-click takes it down.
    Input.pressAction("remove");
    await tick(rt, 0.05);
    Input.releaseAction("remove");
    expect(walls.getCell(target.x, target.y)).toBe(-1);

    // Stairs: on them nothing blocks; stepping off onto the plateau puts you up there.
    const stairs = camp.getNode<Area2D>("Stairs")!;
    stairs.bodyEntered.emit(player);
    expect(player.collisionMask).toBe(0);
    player.globalPosition = plateau.mapToGlobal({ x: 6, y: 2 });
    stairs.bodyExited.emit(player);
    expect(player.elevation).toBe(16);
    expect(player.collisionMask).toBe(2);
    stairs.bodyEntered.emit(player);
    player.globalPosition = ground.mapToGlobal({ x: 7, y: 6 });
    stairs.bodyExited.emit(player);
    expect(player.elevation).toBe(0);
    expect(player.collisionMask).toBe(1);

    expect(rt.tree.errors).toEqual([]);
  }, 20000);
});
