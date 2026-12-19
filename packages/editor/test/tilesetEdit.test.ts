import { describe, it, expect } from "vitest";
import {
  newTileSet,
  blockTerrain,
  toggleSolid,
  addTerrain,
  removeTerrain,
  tileMask,
  setTileMask,
} from "../src/tiles/tilesetEdit";

describe("tileset editing", () => {
  it("newTileSet points at the image with a tile size and no terrains", () => {
    expect(newTileSet("assets/tiles.png", 16, 8)).toEqual({ texture: "assets/tiles.png", tileSize: [16, 8], tiles: {}, terrains: [] });
  });

  it("blockTerrain maps the 16 masks to a 4×4 block in reading order", () => {
    const m = blockTerrain(10, 8); // block starts at column 2, row 1 of an 8-wide sheet
    expect(m["0"]).toBe(10);
    expect(m["3"]).toBe(13);
    expect(m["4"]).toBe(18);
    expect(m["15"]).toBe(10 + 3 + 3 * 8);
    expect(Object.keys(m)).toHaveLength(16);
  });

  it("toggleSolid flips a tile and doesn't leave empty entries", () => {
    const ts = newTileSet("t.png", 16, 16);
    toggleSolid(ts, 4);
    expect(ts.tiles["4"]).toEqual({ solid: true });
    toggleSolid(ts, 4);
    expect(ts.tiles["4"]).toBeUndefined();
  });

  it("terrains: add, remove", () => {
    const ts = newTileSet("t.png", 16, 16);
    expect(addTerrain(ts, "Grass")).toBe(0);
    expect(addTerrain(ts, "Stone")).toBe(1);
    expect(ts.terrains[1]).toMatchObject({ name: "Stone", tiles: {} });
    removeTerrain(ts, 0);
    expect(ts.terrains.map((t) => t.name)).toEqual(["Stone"]);
  });

  it("a tile's sides: read, change, remove", () => {
    const ts = newTileSet("t.png", 16, 16);
    addTerrain(ts, "Grass");
    expect(tileMask(ts, 0, 7)).toBeNull();
    setTileMask(ts, 0, 7, 2 | 8);
    expect(tileMask(ts, 0, 7)).toBe(10);
    setTileMask(ts, 0, 7, 15);
    expect(ts.terrains[0].tiles).toEqual({ "15": 7 });
    // another tile taking the same sides replaces it
    setTileMask(ts, 0, 9, 15);
    expect(tileMask(ts, 0, 7)).toBeNull();
    setTileMask(ts, 0, 9, null);
    expect(ts.terrains[0].tiles).toEqual({});
  });
});

describe("one-way tiles", () => {
  it("toggleOneWay marks a tile as one-way (and solid), and back", async () => {
    const { newTileSet, toggleOneWay } = await import("../src/tiles/tilesetEdit");
    const ts = newTileSet("t.png", 16, 16);
    toggleOneWay(ts, 3);
    expect(ts.tiles["3"]).toEqual({ solid: true, oneWay: true });
    toggleOneWay(ts, 3);
    expect(ts.tiles["3"]).toEqual({ solid: true });
  });
});
