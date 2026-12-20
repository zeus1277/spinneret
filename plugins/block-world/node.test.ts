/** The BlockWorld node: drawing near the player, levels, darkness, torches, saving. Textures are stubbed. */
import { describe, it, expect, afterAll } from "vitest";
import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { Node2D, SceneTree, TileMapLayer, CanvasModulate, PointLight2D, CharacterBody2D, setTextureLoader, setJSONLoader } from "@engine/runtime";
import { BlockWorld } from "./main";
import { CHUNK } from "./world";

const REPO = path.resolve(__dirname, "../..");
afterAll(() => {
  setTextureLoader(null);
  setJSONLoader(null);
});

async function setup(seed = "test isle") {
  setTextureLoader(async () => {
    const t = new THREE.Texture();
    (t as unknown as { image: unknown }).image = { width: 128, height: 128 };
    return t;
  });
  setJSONLoader(async (p) => JSON.parse(fs.readFileSync(path.join(REPO, p), "utf8")));
  const root = new Node2D();
  const world = new BlockWorld();
  world.seed = seed;
  world.viewRadius = 1;
  const player = new CharacterBody2D();
  player.name = "Player";
  world.addChild(player);
  root.addChild(world);
  const tree = new SceneTree(root, { mode: "play" });
  tree.start();
  await (world.getNode<TileMapLayer>("Floor")!.loaded);
  return { tree, world, player, floor: world.getNode<TileMapLayer>("Floor")!, blocks: world.getNode<TileMapLayer>("Blocks")! };
}

describe("BlockWorld node", () => {
  it("draws the chunks around the player on the level shown", async () => {
    const { world, floor } = await setup();
    expect(world.level).toBe(0);
    expect(floor.getCell(0, 0)).toBeGreaterThanOrEqual(0);
    expect(floor.getCell(CHUNK + 5, 3)).toBeGreaterThanOrEqual(0); // the next chunk too (radius 1)
    expect(floor.getCell(3 * CHUNK, 0)).toBe(-1); // too far
  });

  it("follows the player: new chunks are drawn, far ones dropped, changes kept", async () => {
    const { tree, world, player, floor, blocks } = await setup();
    world.setBlock(1, 1, "torch");
    expect(blocks.getCell(1, 1)).toBe(13);
    player.position.set(world.cellCenter({ x: 5 * CHUNK, y: 0 }).x, world.cellCenter({ x: 5 * CHUNK, y: 0 }).y);
    tree.tick(1 / 60);
    expect(floor.getCell(5 * CHUNK, 0)).toBeGreaterThanOrEqual(0);
    expect(floor.getCell(0, 0)).toBe(-1);
    player.position.set(0, 0);
    tree.tick(1 / 60);
    expect(blocks.getCell(1, 1)).toBe(13);
  });

  it("hit, place and dig down change what's drawn; breaking says what dropped", async () => {
    const { world, blocks } = await setup();
    world.setBlock(2, 2, "stone");
    const broke: string[] = [];
    world.blockBroken.connect((_x, _y, _l, block, drop) => broke.push(`${block}>${drop}`));
    expect(world.hit(2, 2, 2)).toBeNull();
    expect(world.hit(2, 2, 1)).toBe("stone");
    expect(blocks.getCell(2, 2)).toBe(-1);
    expect(broke).toEqual(["stone>stone"]);
    world.setBlock(3, 3, null);
    expect(world.place(3, 3, "wood_wall")).toBe(world.getFloor(3, 3) !== "water");
  });

  it("underground: one level shown at a time, dark, and torches give light", async () => {
    const { tree, world, floor } = await setup();
    const dark = world.getNode<CanvasModulate>("Dark")!;
    expect(dark.enabled).toBe(false);
    // find open ground and dig down
    let spot = { x: 0, y: 0 };
    for (let i = 0; i < 400 && !(world.getFloor(spot.x, spot.y) === "grass" && !world.getBlock(spot.x, spot.y)); i++) spot = { x: i % 20, y: Math.floor(i / 20) };
    expect(world.digDown(spot.x, spot.y)).toBe(true);
    expect(world.isHole(spot.x, spot.y)).toBe(true);
    const levels: number[] = [];
    world.levelChanged.connect((l) => levels.push(l));
    world.moveToLevel(1);
    expect(levels).toEqual([1]);
    expect(dark.enabled).toBe(true);
    expect(world.isLadder(spot.x, spot.y)).toBe(true);
    expect(floor.getCell(spot.x, spot.y)).toBe(6); // the ladder tile
    const lightsBefore = world.children.filter((c) => c instanceof PointLight2D).length;
    world.setBlock(spot.x + 1, spot.y, null);
    expect(world.place(spot.x + 1, spot.y, "torch")).toBe(true);
    expect(world.children.filter((c) => c instanceof PointLight2D).length).toBe(lightsBefore + 1);
    world.hit(spot.x + 1, spot.y, 5); // break the torch: its light goes
    tree.tick(1 / 60);
    expect(world.children.filter((c) => c instanceof PointLight2D).length).toBe(lightsBefore);
    world.moveToLevel(0);
    expect(dark.enabled).toBe(false);
  });

  it("saves what changed and loads it back", async () => {
    const a = await setup("save me");
    a.world.setBlock(4, 4, "wood_wall");
    const saved = JSON.parse(JSON.stringify(a.world.save()));
    const b = await setup("save me");
    b.world.load(saved);
    expect(b.world.getBlock(4, 4)).toBe("wood_wall");
    expect(b.blocks.getCell(4, 4)).toBe(14);
  });
});
