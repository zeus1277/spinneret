import { describe, it, expect, vi, afterEach } from "vitest";
import * as THREE from "three";
import {
  Node2D,
  Sprite2D,
  TileMapLayer,
  SpriteBatcher,
  collectDrawables,
  setTextureLoader,
  setJSONLoader,
  serializeScene,
  deserializeScene,
  type TileSetData,
} from "../src/index";

// A 4×4 tileset of 16px tiles; terrain 0 uses tile index = mask (0..15).
const TILESET: TileSetData = {
  texture: "assets/tiles.png",
  tileSize: [16, 16],
  tiles: { "5": { solid: true } },
  terrains: [
    { name: "Grass", color: "#5fb045", tiles: Object.fromEntries(Array.from({ length: 16 }, (_, m) => [String(m), m])) },
    { name: "Stone", color: "#8b8fa8", tiles: { "15": 3, "0": 2 } },
  ],
};

function setup(tileset: TileSetData | null = TILESET) {
  setTextureLoader(async () => {
    const t = new THREE.Texture();
    (t as unknown as { image: unknown }).image = { width: 64, height: 64 };
    return t;
  });
  setJSONLoader(async () => {
    if (!tileset) throw new Error("missing");
    return structuredClone(tileset);
  });
}

async function layer(tileset: TileSetData | null = TILESET) {
  setup(tileset);
  const l = new TileMapLayer();
  l.tileSet = "assets/tiles.tileset.json";
  await l.loaded;
  return l;
}

afterEach(() => {
  setTextureLoader(null);
  setJSONLoader(null);
});

describe("TileMapLayer cells", () => {
  it("set, get and erase", async () => {
    const l = await layer();
    l.setCell(2, 3, 7);
    expect(l.getCell(2, 3)).toBe(7);
    expect(l.getCell(0, 0)).toBe(-1);
    l.eraseCell(2, 3);
    expect(l.getCell(2, 3)).toBe(-1);
    l.setCell(-4, -1, 1);
    expect(l.getUsedCells()).toEqual([[-4, -1]]);
  });

  it("saves cells compactly and loads them back", async () => {
    const l = await layer();
    l.setCell(0, 0, 3);
    l.setTerrain(5, 5, 0);
    const json = serializeScene(l);
    expect(json.root.props.cells).toEqual([
      [0, 0, 3],
      [5, 5, 0, 0],
    ]);
    const back = deserializeScene(json) as TileMapLayer;
    await back.loaded;
    expect(back.getCell(0, 0)).toBe(3);
    expect(back.getTerrain(5, 5)).toBe(0);
  });

  it("converts between pixels and cells", async () => {
    const l = await layer();
    expect(l.localToMap({ x: 31, y: 16 })).toEqual({ x: 1, y: 1 });
    expect(l.localToMap({ x: -1, y: -17 })).toEqual({ x: -1, y: -2 });
    expect(l.mapToLocal({ x: 2, y: 0 })).toEqual({ x: 40, y: 8 });
  });
});

describe("auto-tiling", () => {
  it("picks tiles from which sides have the same terrain (N=1, E=2, S=4, W=8)", async () => {
    const l = await layer();
    l.setTerrain(0, 0, 0);
    l.setTerrain(1, 0, 0);
    l.setTerrain(2, 0, 0);
    expect([l.getCell(0, 0), l.getCell(1, 0), l.getCell(2, 0)]).toEqual([2, 10, 8]);
    l.setTerrain(1, 1, 0);
    expect(l.getCell(1, 0)).toBe(2 + 8 + 4);
    expect(l.getCell(1, 1)).toBe(1);
  });

  it("erasing re-tiles the neighbours", async () => {
    const l = await layer();
    for (const x of [0, 1, 2]) l.setTerrain(x, 0, 0);
    l.eraseCell(1, 0);
    expect([l.getCell(0, 0), l.getCell(2, 0)]).toEqual([0, 0]);
  });

  it("different terrains don't connect", async () => {
    const l = await layer();
    l.setTerrain(0, 0, 0);
    l.setTerrain(1, 0, 1);
    expect(l.getCell(0, 0)).toBe(0);
    // stone has no tile for mask 0... it does (2); and its fallback for unknown masks is the full tile (15 → 3)
    l.setTerrain(2, 0, 1);
    expect(l.getCell(1, 0)).toBe(3);
  });

  it("terrains painted before the tileset loads are tiled once it does", async () => {
    setup();
    const l = new TileMapLayer();
    l.setTerrain(0, 0, 0);
    l.setTerrain(1, 0, 0);
    l.tileSet = "assets/tiles.tileset.json";
    await l.loaded;
    expect(l.getCell(0, 0)).toBe(2);
  });
});

describe("drawing", () => {
  it("chunks: painting across a border rebuilds both chunks, later only the touched one", async () => {
    const l = await layer();
    l.setCell(15, 0, 1);
    l.setCell(16, 0, 1);
    expect(l.updateMeshes().sort()).toEqual(["0,0", "1,0"]);
    expect(l.chunkGroup.children).toHaveLength(2);
    l.setCell(3, 3, 2);
    expect(l.updateMeshes()).toEqual(["0,0"]);
    expect(l.updateMeshes()).toEqual([]);
  });

  it("a chunk mesh has one quad per cell with that tile's UVs", async () => {
    const l = await layer();
    l.setCell(1, 0, 5); // column 1, row 1 of a 4×4 sheet
    l.updateMeshes();
    const mesh = l.chunkGroup.children[0] as THREE.Mesh;
    const pos = mesh.geometry.getAttribute("position");
    const uv = mesh.geometry.getAttribute("uv");
    expect(mesh.geometry.index!.count).toBe(6);
    expect([pos.getX(0), pos.getY(0), pos.getX(2), pos.getY(2)]).toEqual([16, 0, 32, 16]);
    expect(uv.getX(0)).toBeCloseTo(0.25, 2);
    expect(uv.getY(0)).toBeCloseTo(0.75, 2);
  });

  it("tilemaps and sprites draw in zIndex order", async () => {
    const l = await layer();
    l.setCell(0, 0, 1);
    const root = new Node2D();
    const s = new Sprite2D();
    s.texture = "x.png";
    await s.loaded;
    const back = l;
    back.zIndex = -1;
    root.addChild(s);
    root.addChild(back);
    expect(collectDrawables(root).map((d) => d.constructor.name)).toEqual(["TileMapLayer", "Sprite2D"]);
    const batcher = new SpriteBatcher();
    batcher.update(root);
    const tileOrder = (back.chunkGroup.children[0] as THREE.Mesh).renderOrder;
    const spriteOrder = batcher.group.children[0].renderOrder;
    expect(tileOrder).toBeLessThan(spriteOrder);
  });

  it("a missing tileset leaves the map empty with one error", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const l = await layer(null);
    l.setCell(0, 0, 1);
    expect(() => l.updateMeshes()).not.toThrow();
    expect(l.chunkGroup.children).toHaveLength(0);
    expect(err).toHaveBeenCalledTimes(1);
    err.mockRestore();
  });

  it("reload() re-reads the tileset after it was edited", async () => {
    const l = await layer();
    l.setTerrain(0, 0, 0);
    setJSONLoader(async () => ({ ...structuredClone(TILESET), tiles: { "0": { solid: true } } }));
    expect(l.isSolid(0, 0)).toBe(false);
    await l.reload();
    expect(l.isSolid(0, 0)).toBe(true);
  });

  it("globalToMap finds the cell under a world point, even when the layer is moved", () => {
    const l = new TileMapLayer();
    l.position.set(100, 50);
    l.object3d.updateMatrixWorld(true);
    expect(l.globalToMap({ x: 120, y: 60 })).toEqual({ x: 1, y: 0 });
    expect(l.globalToMap({ x: 99, y: 49 })).toEqual({ x: -1, y: -1 });
  });
});
