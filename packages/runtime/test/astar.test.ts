import { describe, it, expect, afterEach } from "vitest";
import * as THREE from "three";
import { AStarGrid2D, TileMapLayer, setTextureLoader, setJSONLoader } from "../src/index";

afterEach(() => {
  setTextureLoader(null);
  setJSONLoader(null);
});

describe("AStarGrid2D", () => {
  it("finds the shortest way around walls, in cells", () => {
    const g = new AStarGrid2D(5, 5);
    for (let y = 0; y < 4; y++) g.setSolid(2, y); // a wall with a gap at the bottom
    const path = g.findCellPath({ x: 0, y: 0 }, { x: 4, y: 0 });
    expect(path[0]).toEqual({ x: 0, y: 0 });
    expect(path.at(-1)).toEqual({ x: 4, y: 0 });
    expect(path.some((c) => c.x === 2 && c.y === 4)).toBe(true); // through the gap
    expect(path).toHaveLength(13); // 4 down, 4 across, 4 up, plus the start
    for (const c of path) expect(g.isSolid(c.x, c.y)).toBe(false);
  });

  it("gives an empty path when there's no way through, or the goal is solid", () => {
    const g = new AStarGrid2D(3, 3);
    for (let y = 0; y < 3; y++) g.setSolid(1, y);
    expect(g.findCellPath({ x: 0, y: 0 }, { x: 2, y: 2 })).toEqual([]);
    expect(g.findCellPath({ x: 0, y: 0 }, { x: 1, y: 1 })).toEqual([]);
    expect(g.findCellPath({ x: 0, y: 0 }, { x: 9, y: 9 })).toEqual([]); // off the grid
  });

  it("diagonal moves are allowed but never cut a wall's corner", () => {
    const g = new AStarGrid2D(3, 3);
    g.diagonal = true;
    expect(g.findCellPath({ x: 0, y: 0 }, { x: 2, y: 2 })).toHaveLength(3);
    g.setSolid(1, 0);
    const p = g.findCellPath({ x: 0, y: 0 }, { x: 1, y: 1 });
    expect(p).toEqual([{ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }]);
  });

  it("findPath works in world pixels: cell centres, from cellSize and origin", () => {
    const g = new AStarGrid2D(4, 1, 16, { x: 100, y: 0 });
    expect(g.findPath({ x: 101, y: 3 }, { x: 150, y: 10 })).toEqual([
      { x: 108, y: 8 },
      { x: 124, y: 8 },
      { x: 140, y: 8 },
      { x: 156, y: 8 },
    ]);
  });

  it("fromTileMap marks the map's solid tiles (with a border of free cells around)", async () => {
    setTextureLoader(async () => {
      const t = new THREE.Texture();
      (t as unknown as { image: unknown }).image = { width: 32, height: 16 };
      return t;
    });
    setJSONLoader(async () => ({ texture: "t.png", tileSize: [16, 16], tiles: { "0": { solid: true } }, terrains: [] }));
    const map = new TileMapLayer();
    map.tileSet = "t.tileset.json";
    await map.loaded;
    map.setCell(0, 0, 0);
    map.setCell(3, 2, 0);
    map.setCell(1, 1, 1); // not solid
    const g = AStarGrid2D.fromTileMap(map);
    expect(g.cellSize).toBe(16);
    expect(g.isSolid(0, 0)).toBe(true);
    expect(g.isSolid(3, 2)).toBe(true);
    expect(g.isSolid(1, 1)).toBe(false);
    expect(g.cellAt({ x: 56, y: 40 })).toEqual({ x: 3, y: 2 });
    expect(g.inBounds(-1, -1)).toBe(true);
    expect(g.inBounds(4, 3)).toBe(true);
  });
});
