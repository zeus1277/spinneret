import type { TileMapLayer } from "@engine/runtime";

export type Cell = [number, number];
export type Brush = { kind: "tile"; tile: number } | { kind: "terrain"; terrain: number } | { kind: "erase" };
export type Bounds = { minX: number; minY: number; maxX: number; maxY: number };

/** Every cell in the rectangle between two corners (inclusive). */
export function rectCells(a: { x: number; y: number }, b: { x: number; y: number }): Cell[] {
  const out: Cell[] = [];
  for (let y = Math.min(a.y, b.y); y <= Math.max(a.y, b.y); y++)
    for (let x = Math.min(a.x, b.x); x <= Math.max(a.x, b.x); x++) out.push([x, y]);
  return out;
}

/**
 * Bucket fill: the cells connected to `start` that hold the same thing — the same terrain for terrain
 * cells (their tiles vary with their neighbours), otherwise the same tile (or empty). Kept inside `bounds`
 * so filling empty space can't run forever.
 */
export function fillCells(map: TileMapLayer, start: { x: number; y: number }, bounds: Bounds): Cell[] {
  const key = (x: number, y: number) => {
    const t = map.getTerrain(x, y);
    return t >= 0 ? `t${t}` : `c${map.getCell(x, y)}`;
  };
  const target = key(start.x, start.y);
  const seen = new Set<string>();
  const out: Cell[] = [];
  const stack: Cell[] = [[start.x, start.y]];
  while (stack.length) {
    const [x, y] = stack.pop()!;
    if (x < bounds.minX || y < bounds.minY || x > bounds.maxX || y > bounds.maxY) continue;
    const id = `${x},${y}`;
    if (seen.has(id)) continue;
    seen.add(id);
    if (key(x, y) !== target) continue;
    out.push([x, y]);
    stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  return out;
}

export function applyBrush(map: TileMapLayer, cells: Cell[], brush: Brush): void {
  for (const [x, y] of cells) {
    if (brush.kind === "tile") map.setCell(x, y, brush.tile);
    else if (brush.kind === "terrain") map.setTerrain(x, y, brush.terrain);
    else map.eraseCell(x, y);
  }
}

type Recorder = { recordStep(step: { undo(): void; redo(): void }): void };

/** Remember the map before a stroke; `end` turns everything painted since into one undo step. */
export function beginStroke(map: TileMapLayer) {
  const before = map.cells;
  return {
    end(store: Recorder) {
      const after = map.cells;
      if (JSON.stringify(before) === JSON.stringify(after)) return;
      store.recordStep({ undo: () => (map.cells = before), redo: () => (map.cells = after) });
    },
  };
}
