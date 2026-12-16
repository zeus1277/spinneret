import { describe, it, expect, afterEach } from "vitest";
import * as THREE from "three";
import {
  Node,
  Node2D,
  TileMapLayer,
  CharacterBody2D,
  CollisionShape2D,
  PhysicsWorld2D,
  SceneTree,
  mergeRects,
  sceneHas2DPhysics,
  setTextureLoader,
  setJSONLoader,
} from "../src/index";

afterEach(() => {
  setTextureLoader(null);
  setJSONLoader(null);
});

describe("mergeRects", () => {
  it("a solid block becomes one rectangle", () => {
    const cells: [number, number][] = [];
    for (let y = 0; y < 2; y++) for (let x = 0; x < 3; x++) cells.push([x, y]);
    expect(mergeRects(cells)).toEqual([{ x: 0, y: 0, w: 3, h: 2 }]);
  });

  it("an L shape becomes two rectangles covering every cell once", () => {
    const cells: [number, number][] = [[0, 0], [0, 1], [1, 1], [2, 1]];
    const rects = mergeRects(cells);
    expect(rects).toHaveLength(2);
    const covered = rects.flatMap((r) => Array.from({ length: r.w * r.h }, (_, i) => `${r.x + (i % r.w)},${r.y + Math.floor(i / r.w)}`));
    expect(covered.sort()).toEqual(["0,0", "0,1", "1,1", "2,1"]);
  });

  it("a long floor is one rectangle, gaps split it", () => {
    const floor: [number, number][] = Array.from({ length: 30 }, (_, x) => [x, 5]);
    expect(mergeRects(floor)).toEqual([{ x: 0, y: 5, w: 30, h: 1 }]);
    expect(mergeRects(floor.filter(([x]) => x !== 10))).toHaveLength(2);
  });
});

function tiles() {
  setTextureLoader(async () => {
    const t = new THREE.Texture();
    (t as unknown as { image: unknown }).image = { width: 32, height: 16 };
    return t;
  });
  setJSONLoader(async () => ({ texture: "t.png", tileSize: [16, 16], tiles: { "0": { solid: true } }, terrains: [] }));
}

async function level(floorWidth = 30) {
  tiles();
  const root = new Node2D();
  const map = new TileMapLayer();
  map.tileSet = "t.tileset.json";
  await map.loaded;
  for (let x = 0; x < floorWidth; x++) map.setCell(x, 10, 0); // floor top at y = 160
  map.setCell(3, 3, 1); // not solid (tile 1)
  root.addChild(map);
  const hero = new CharacterBody2D();
  hero.position.set(40, 100);
  const s = new CollisionShape2D();
  s.shape = { kind: "rect", size: [12, 14] };
  hero.addChild(s);
  root.addChild(hero);
  return { root, map, hero };
}

async function run(root: Node, seconds: number, each: () => void) {
  const physics2d = await PhysicsWorld2D.create();
  physics2d.addTree(root);
  class Driver extends Node {
    _physicsProcess() {
      each();
    }
  }
  root.addChild(new Driver());
  const tree = new SceneTree(root, { mode: "play", physics2d });
  tree.start();
  for (let t = 0; t < seconds; t += 1 / 60) tree.tick(1 / 60);
}

describe("tile collisions", () => {
  it("tilemaps count as physics", async () => {
    const { root } = await level();
    expect(sceneHas2DPhysics(root)).toBe(true);
  });

  it("a character lands on solid tiles", async () => {
    const { root, hero } = await level();
    await run(root, 1.5, () => {
      hero.velocity.y += 15;
      hero.moveAndSlide();
    });
    expect(hero.isOnFloor()).toBe(true);
    expect(hero.position.y).toBeGreaterThan(151);
    expect(hero.position.y).toBeLessThan(154);
  });

  it("runs along a 30-tile floor without snagging on seams", async () => {
    const { root, hero } = await level();
    hero.position.set(20, 152);
    await run(root, 3, () => {
      hero.velocity.x = 120;
      hero.velocity.y += 15;
      hero.moveAndSlide();
    });
    expect(hero.position.x).toBeGreaterThan(20 + 120 * 3 * 0.9);
    expect(hero.isOnFloor()).toBe(true);
  });

  it("a tile placed during play becomes solid", async () => {
    const { root, map, hero } = await level();
    hero.position.set(20, 152);
    let frame = 0;
    await run(root, 2, () => {
      if (frame++ === 5) map.setCell(6, 9, 0); // a wall block at x 96..112
      hero.velocity.x = 120;
      hero.velocity.y += 15;
      hero.moveAndSlide();
    });
    expect(hero.position.x).toBeLessThan(96);
    expect(hero.position.x).toBeGreaterThan(85);
  });
});
