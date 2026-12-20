import { describe, it, expect, afterEach } from "vitest";
import * as THREE from "three";
import { AStarGrid2D, TileMapLayer, Node2D, setTextureLoader, setJSONLoader } from "../src/index";

afterEach(() => {
  setTextureLoader(null);
  setJSONLoader(null);
});

async function layer(name: string) {
  setTextureLoader(async () => {
    const t = new THREE.Texture();
    (t as unknown as { image: unknown }).image = { width: 64, height: 32 };
    return t;
  });
  setJSONLoader(async () => ({ texture: "t.png", tileSize: [32, 32], tiles: { "1": { solid: true } }, terrains: [] }));
  const m = new TileMapLayer();
  m.name = name;
  m.tileSet = "t.tileset.json";
  m.shape = "isometric";
  m.cellSize = [32, 16];
  m.position.set(100, 50);
  await m.loaded;
  return m;
}

async function field() {
  const root = new Node2D();
  const ground = await layer("Ground");
  for (let x = 0; x < 5; x++) for (let y = 0; y < 5; y++) ground.setCell(x, y, 0);
  const walls = await layer("Walls");
  root.addChild(ground);
  root.addChild(walls);
  return { root, ground, walls };
}

describe("AStarGrid2D on isometric maps", () => {
  it("converts through the layer: world points ↔ diamond cells", async () => {
    const { ground } = await field();
    const g = AStarGrid2D.fromTileMap(ground);
    expect(g.cellAt(ground.mapToGlobal({ x: 3, y: 1 }))).toEqual({ x: 3, y: 1 });
    expect(g.cellCenter({ x: 3, y: 1 })).toEqual(ground.mapToGlobal({ x: 3, y: 1 }));
    const path = g.findPath(ground.mapToGlobal({ x: 0, y: 0 }), ground.mapToGlobal({ x: 2, y: 0 }));
    expect(path).toEqual([0, 1, 2].map((x) => ground.mapToGlobal({ x, y: 0 })));
  });

  it("needsGround: cells with no ground tile are holes", async () => {
    const { ground } = await field();
    for (let y = 0; y < 4; y++) ground.eraseCell(2, y); // a river across, with a gap at y 4
    const g = AStarGrid2D.fromTileMap(ground, { needsGround: true });
    const cells = g.findCellPath({ x: 0, y: 0 }, { x: 4, y: 0 });
    expect(cells.some((c) => c.x === 2 && c.y === 4)).toBe(true);
    // Without needsGround the old behaviour holds: empty cells are open.
    expect(AStarGrid2D.fromTileMap(ground).findCellPath({ x: 0, y: 0 }, { x: 4, y: 0 })).toHaveLength(5);
  });

  it("walls on other layers and things that were built block the way, and it notices new ones", async () => {
    const { ground, walls, root } = await field();
    const g = AStarGrid2D.fromTileMap(ground, { needsGround: true, blockers: [walls] });
    walls.setCell(1, 0, 1); // a wall
    const chest = new Node2D();
    root.addChild(chest);
    ground.occupy(1, 1, chest); // a chest
    const cells = g.findCellPath({ x: 0, y: 0 }, { x: 2, y: 0 });
    expect(cells.some((c) => (c.x === 1 && c.y === 0) || (c.x === 1 && c.y === 1))).toBe(false);
    expect(cells.at(-1)).toEqual({ x: 2, y: 0 });
  });

  it("starts even from a blocked cell; allowPartial walks as close as it can to a blocked goal", async () => {
    const { ground, root } = await field();
    const g = AStarGrid2D.fromTileMap(ground, { needsGround: true });
    const me = new Node2D();
    root.addChild(me);
    ground.occupy(0, 0, me); // standing on my own cell
    const chest = new Node2D();
    root.addChild(chest);
    ground.occupy(3, 0, chest);
    expect(g.findCellPath({ x: 0, y: 0 }, { x: 2, y: 0 }).at(-1)).toEqual({ x: 2, y: 0 });
    expect(g.findCellPath({ x: 0, y: 0 }, { x: 3, y: 0 })).toEqual([]);
    const near = g.findCellPath({ x: 0, y: 0 }, { x: 3, y: 0 }, { allowPartial: true });
    expect(near.at(-1)).toEqual({ x: 2, y: 0 });
  });
});
