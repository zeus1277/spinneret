import { describe, it, expect, afterEach } from "vitest";
import * as THREE from "three";
import { TileMapLayer, setTextureLoader, setJSONLoader, serializeScene, deserializeScene, PhysicsWorld2D, Node2D } from "../src/index";

afterEach(() => {
  setTextureLoader(null);
  setJSONLoader(null);
});

/** A tileset of 32×32 images (a cube block on a 32×16 diamond), tile 0 solid. */
async function isoMap() {
  setTextureLoader(async () => {
    const t = new THREE.Texture();
    (t as unknown as { image: unknown }).image = { width: 64, height: 32 };
    return t;
  });
  setJSONLoader(async () => ({ texture: "t.png", tileSize: [32, 32], tiles: { "0": { solid: true } }, terrains: [] }));
  const map = new TileMapLayer();
  map.tileSet = "iso.tileset.json";
  map.shape = "isometric";
  map.cellSize = [32, 16];
  await map.loaded;
  return map;
}

describe("isometric TileMapLayer", () => {
  it("is square by default, with cells the size of the tiles", () => {
    const m = new TileMapLayer();
    expect(m.shape).toBe("square");
    expect(m.cellPixelSize).toEqual([16, 16]);
  });

  it("places cell centres on the diamond grid", async () => {
    const m = await isoMap();
    expect(m.cellPixelSize).toEqual([32, 16]);
    expect(m.mapToLocal({ x: 0, y: 0 })).toEqual({ x: 0, y: 0 });
    expect(m.mapToLocal({ x: 1, y: 0 })).toEqual({ x: 16, y: 8 });
    expect(m.mapToLocal({ x: 0, y: 1 })).toEqual({ x: -16, y: 8 });
    expect(m.mapToLocal({ x: 2, y: 3 })).toEqual({ x: -16, y: 40 });
  });

  it("finds the cell under a point, negatives included, and round-trips", async () => {
    const m = await isoMap();
    for (let x = -4; x <= 4; x++)
      for (let y = -4; y <= 4; y++) {
        const c = m.mapToLocal({ x, y });
        expect(m.localToMap(c)).toEqual({ x, y });
        // Just inside the diamond's left and bottom points.
        expect(m.localToMap({ x: c.x - 15, y: c.y })).toEqual({ x, y });
        expect(m.localToMap({ x: c.x, y: c.y + 7 })).toEqual({ x, y });
      }
    // Just past the right point of cell (0,0) is cell (1,-1).
    expect(m.localToMap({ x: 17, y: 0 })).toEqual({ x: 1, y: -1 });
  });

  it("draws tall tiles with their bottom on the diamond's bottom point", async () => {
    const m = await isoMap();
    m.setCell(1, 0, 0);
    m.updateMeshes();
    const mesh = m.chunkGroup.children[0] as THREE.Mesh;
    const pos = mesh.geometry.getAttribute("position");
    const xs = [0, 1, 2, 3].map((i) => pos.getX(i));
    const ys = [0, 1, 2, 3].map((i) => pos.getY(i));
    // Cell (1,0) centre is (16, 8); its diamond's bottom point is y = 16. A 32×32 image spans x 0–32, y -16–16.
    expect(Math.min(...xs)).toBe(0);
    expect(Math.max(...xs)).toBe(32);
    expect(Math.max(...ys)).toBe(16);
    expect(Math.min(...ys)).toBe(-16);
  });

  it("saves shape and cell size", async () => {
    const m = await isoMap();
    const copy = deserializeScene(serializeScene(m)) as TileMapLayer;
    expect(copy.shape).toBe("isometric");
    expect(copy.cellSize).toEqual([32, 16]);
  });

  it("solid cells collide as diamonds", async () => {
    const m = await isoMap();
    m.setCell(0, 0, 0);
    const root = new Node2D();
    root.addChild(m);
    const world = await PhysicsWorld2D.create();
    world.addTree(root);
    world.step(1 / 60);
    // The diamond of cell (0,0) is centred on (0,0): its centre is solid, its bounding box corner isn't.
    expect(world.pointQuery({ x: 0, y: 0 }).length).toBe(1);
    expect(world.pointQuery({ x: 12, y: 0 }).length).toBe(1);
    expect(world.pointQuery({ x: 14, y: 6 }).length).toBe(0);
  });
});

describe("iso tiles and lighting", () => {
  it("solid iso cells cast shadows from their diamond edges, outside edges only", async () => {
    const { tileOccluderSegments } = await import("../src/index");
    const m = await isoMap();
    m.setCell(0, 0, 0);
    m.setCell(1, 0, 0); // neighbours across the bottom-right edge
    const segs = tileOccluderSegments(m, { left: -100, right: 100, top: -100, bottom: 100 });
    expect(segs).toHaveLength(6);
    // Cell (0,0)'s top point is (0, -8) and its right point (16, 0).
    expect(segs).toContainEqual([0, -8, 16, 0]);
  });
});

describe("characters and tilemaps that change under them", () => {
  it("doesn't crash when the tiles a character stood on are rebuilt (building a wall next to it)", async () => {
    const { CharacterBody2D, CollisionShape2D } = await import("../src/index");
    setTextureLoader(async () => {
      const t = new THREE.Texture();
      (t as unknown as { image: unknown }).image = { width: 32, height: 16 };
      return t;
    });
    setJSONLoader(async () => ({ texture: "t.png", tileSize: [16, 16], tiles: { "0": { solid: true } }, terrains: [] }));
    const map = new TileMapLayer();
    map.tileSet = "t.tileset.json";
    await map.loaded;
    for (let x = -3; x <= 3; x++) map.setCell(x, 1, 0); // a floor
    const root = new Node2D();
    root.addChild(map);
    const c = new CharacterBody2D();
    const s = new CollisionShape2D();
    s.shape = { kind: "rect", size: [8, 8] };
    c.addChild(s);
    c.position.set(0, 10);
    root.addChild(c);
    const world = await PhysicsWorld2D.create();
    world.addTree(root);
    for (let i = 0; i < 40; i++) {
      c.velocity = { x: 0, y: 200 };
      c.moveAndSlide(1 / 60); // standing on the tiles
      if (i % 5 === 0) map.setCell(5 + i, -5, 0); // a tile placed elsewhere: the tile body is rebuilt
      world.step(1 / 60);
    }
    expect(c.isOnFloor()).toBe(true);
  });
});
