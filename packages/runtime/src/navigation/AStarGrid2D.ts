import type { TileMapLayer } from "../tiles/TileMapLayer";

export type Cell = { x: number; y: number };
type Point = { x: number; y: number };

/**
 * Grid pathfinding: mark walls with setSolid, then findPath(from, to) gives the shortest way around them.
 * Cells are cellSize pixels; cell (0, 0) starts at `origin` in the world.
 * `AStarGrid2D.fromTileMap(layer)` builds one from a tilemap's solid tiles.
 */
export class AStarGrid2D {
  /** Allow diagonal steps (never squeezing past a wall's corner). */
  diagonal = false;
  /** First cell of the grid (can be negative, e.g. from a tilemap). */
  start: Cell = { x: 0, y: 0 };
  private solid: Uint8Array;

  constructor(
    public readonly width: number,
    public readonly height: number,
    public readonly cellSize = 16,
    public readonly origin: Point = { x: 0, y: 0 },
  ) {
    this.solid = new Uint8Array(Math.max(0, width * height));
  }

  /** A grid covering a tilemap's painted area (plus one free cell all round), with its solid tiles marked. */
  static fromTileMap(layer: TileMapLayer): AStarGrid2D {
    const used = layer.getUsedCells();
    const xs = used.map((c) => c[0]);
    const ys = used.map((c) => c[1]);
    const minX = (used.length ? Math.min(...xs) : 0) - 1;
    const minY = (used.length ? Math.min(...ys) : 0) - 1;
    const maxX = (used.length ? Math.max(...xs) : 0) + 1;
    const maxY = (used.length ? Math.max(...ys) : 0) + 1;
    const [tw] = layer.tileSize;
    const g = new AStarGrid2D(maxX - minX + 1, maxY - minY + 1, tw, layer.globalPosition);
    g.start = { x: minX, y: minY };
    for (const [x, y] of used) if (layer.isSolid(x, y)) g.setSolid(x, y);
    return g;
  }

  inBounds(x: number, y: number): boolean {
    const i = x - this.start.x;
    const j = y - this.start.y;
    return i >= 0 && j >= 0 && i < this.width && j < this.height;
  }

  private index(x: number, y: number): number {
    return (y - this.start.y) * this.width + (x - this.start.x);
  }

  setSolid(x: number, y: number, solid = true): void {
    if (this.inBounds(x, y)) this.solid[this.index(x, y)] = solid ? 1 : 0;
  }

  /** Solid, or outside the grid. */
  isSolid(x: number, y: number): boolean {
    return !this.inBounds(x, y) || this.solid[this.index(x, y)] === 1;
  }

  /** The cell under a world point. */
  cellAt(p: Point): Cell {
    return { x: Math.floor((p.x - this.origin.x) / this.cellSize), y: Math.floor((p.y - this.origin.y) / this.cellSize) };
  }

  /** The middle of a cell, in world pixels. */
  cellCenter(c: Cell): Point {
    return { x: this.origin.x + (c.x + 0.5) * this.cellSize, y: this.origin.y + (c.y + 0.5) * this.cellSize };
  }

  /** The way from one world point to another, as cell centres (start included). Empty if there's no way. */
  findPath(from: Point, to: Point): Point[] {
    return this.findCellPath(this.cellAt(from), this.cellAt(to)).map((c) => this.cellCenter(c));
  }

  /** The way between two cells, both included. Empty if there's no way. */
  findCellPath(from: Cell, to: Cell): Cell[] {
    if (this.isSolid(from.x, from.y) || this.isSolid(to.x, to.y)) return [];
    const n = this.width * this.height;
    const g = new Float64Array(n).fill(Infinity);
    const came = new Int32Array(n).fill(-1);
    const closed = new Uint8Array(n);
    const startI = this.index(from.x, from.y);
    const goalI = this.index(to.x, to.y);
    const h = (x: number, y: number) => {
      const dx = Math.abs(x - to.x);
      const dy = Math.abs(y - to.y);
      return this.diagonal ? Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy) : dx + dy;
    };
    const heap = new MinHeap();
    g[startI] = 0;
    heap.push(startI, h(from.x, from.y));
    const steps = this.diagonal
      ? [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]
      : [[1, 0], [-1, 0], [0, 1], [0, -1]];
    while (heap.size) {
      const cur = heap.pop();
      if (cur === goalI) break;
      if (closed[cur]) continue;
      closed[cur] = 1;
      const cx = (cur % this.width) + this.start.x;
      const cy = Math.floor(cur / this.width) + this.start.y;
      for (const [dx, dy] of steps) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (this.isSolid(nx, ny)) continue;
        // No cutting corners: both side cells must be free for a diagonal step.
        if (dx && dy && (this.isSolid(cx + dx, cy) || this.isSolid(cx, cy + dy))) continue;
        const ni = this.index(nx, ny);
        const cost = g[cur] + (dx && dy ? Math.SQRT2 : 1);
        if (cost < g[ni] - 1e-9) {
          g[ni] = cost;
          came[ni] = cur;
          heap.push(ni, cost + h(nx, ny));
        }
      }
    }
    if (g[goalI] === Infinity) return [];
    const path: Cell[] = [];
    for (let i = goalI; i !== -1; i = came[i]) path.push({ x: (i % this.width) + this.start.x, y: Math.floor(i / this.width) + this.start.y });
    return path.reverse();
  }
}

class MinHeap {
  private items: number[] = [];
  private keys: number[] = [];
  get size() {
    return this.items.length;
  }
  push(item: number, key: number) {
    const a = this.items;
    const k = this.keys;
    a.push(item);
    k.push(key);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= k[i]) break;
      [a[p], a[i]] = [a[i], a[p]];
      [k[p], k[i]] = [k[i], k[p]];
      i = p;
    }
  }
  pop(): number {
    const a = this.items;
    const k = this.keys;
    const top = a[0];
    const lastA = a.pop()!;
    const lastK = k.pop()!;
    if (a.length) {
      a[0] = lastA;
      k[0] = lastK;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && k[l] < k[m]) m = l;
        if (r < a.length && k[r] < k[m]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        [k[m], k[i]] = [k[i], k[m]];
        i = m;
      }
    }
    return top;
  }
}
