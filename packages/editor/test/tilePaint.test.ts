import { describe, it, expect } from "vitest";
import { Node2D, TileMapLayer } from "@engine/runtime";
import { createEditorStore } from "../src/state/editorStore";
import { rectCells, fillCells, applyBrush, beginStroke } from "../src/tiles/paint";

describe("rectCells", () => {
  it("covers the rectangle between two corners in any order", () => {
    const cells = rectCells({ x: 2, y: 1 }, { x: 0, y: 2 });
    expect(cells).toHaveLength(6);
    expect(cells).toContainEqual([0, 1]);
    expect(cells).toContainEqual([2, 2]);
  });
});

describe("fillCells", () => {
  it("fills the connected region of the same tile, stopping at other tiles", () => {
    const map = new TileMapLayer();
    // A wall of tile 5 at x = 3 splits the area.
    for (let y = -1; y <= 1; y++) map.setCell(3, y, 5);
    const cells = fillCells(map, { x: 0, y: 0 }, { minX: -2, minY: -1, maxX: 5, maxY: 1 });
    expect(cells).toContainEqual([2, 0]);
    expect(cells).not.toContainEqual([3, 0]);
    expect(cells).not.toContainEqual([4, 0]);
    expect(cells).toHaveLength(5 * 3);
  });

  it("matches terrain cells by terrain, not by their (varying) tile", () => {
    const map = new TileMapLayer();
    map.setTerrain(0, 0, 0);
    map.setTerrain(1, 0, 0);
    const cells = fillCells(map, { x: 0, y: 0 }, { minX: -5, minY: -5, maxX: 5, maxY: 5 });
    expect(cells.sort()).toEqual([
      [0, 0],
      [1, 0],
    ]);
  });

  it("never runs past the bounds", () => {
    const map = new TileMapLayer();
    const cells = fillCells(map, { x: 0, y: 0 }, { minX: 0, minY: 0, maxX: 9, maxY: 9 });
    expect(cells).toHaveLength(100);
  });
});

describe("painting strokes", () => {
  it("applyBrush paints tiles, terrains and erases", () => {
    const map = new TileMapLayer();
    applyBrush(map, [[0, 0], [1, 0]], { kind: "tile", tile: 7 });
    expect(map.getCell(1, 0)).toBe(7);
    applyBrush(map, [[2, 0]], { kind: "terrain", terrain: 0 });
    expect(map.getTerrain(2, 0)).toBe(0);
    applyBrush(map, [[0, 0]], { kind: "erase" });
    expect(map.getCell(0, 0)).toBe(-1);
  });

  it("a whole stroke is one undo step", () => {
    const root = new Node2D();
    const store = createEditorStore(root);
    const map = new TileMapLayer();
    root.addChild(map);
    map.setCell(9, 9, 1);
    const stroke = beginStroke(map);
    applyBrush(map, [[0, 0]], { kind: "tile", tile: 2 });
    applyBrush(map, [[1, 0]], { kind: "tile", tile: 2 });
    applyBrush(map, [[9, 9]], { kind: "erase" });
    stroke.end(store);
    expect(store.getState().dirty).toBe(true);
    store.undo();
    expect(map.getUsedCells()).toEqual([[9, 9]]);
    expect(map.getCell(9, 9)).toBe(1);
    store.redo();
    expect(map.getCell(0, 0)).toBe(2);
    expect(map.getCell(1, 0)).toBe(2);
    expect(map.getCell(9, 9)).toBe(-1);
  });

  it("a stroke that changed nothing adds no undo step", () => {
    const store = createEditorStore(new Node2D());
    const map = new TileMapLayer();
    beginStroke(map).end(store);
    expect(store.getState().canUndo).toBe(false);
  });
});
