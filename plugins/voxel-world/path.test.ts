/** Paths: a start, an end and a bend; lay a ribbon or sweep a blueprint along them. */
import { describe, it, expect } from "vitest";
import { VoxelPath, ribbonCells, sweepCells } from "./path";

const key = (c: { x: number; y: number; z: number }) => `${c.x},${c.y},${c.z}`;
const set = (cells: { x: number; y: number; z: number }[]) => new Set(cells.map(key));
/** Every cell of the set can reach every other through faces (no gaps). */
function connected(cells: { x: number; y: number; z: number }[]): boolean {
  const s = set(cells), seen = new Set<string>([key(cells[0])]), todo = [cells[0]];
  while (todo.length) {
    const c = todo.pop()!;
    for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const n = { x: c.x + dx, y: c.y + dy, z: c.z + dz }, k = key(n);
      if (s.has(k) && !seen.has(k)) seen.add(k), todo.push(n);
    }
  }
  return seen.size === s.size;
}

describe("VoxelPath", () => {
  it("starts and ends at the cells' centres and passes through the bend", () => {
    const p = new VoxelPath({ x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0 }, { x: 5, y: 0, z: 4 });
    expect(p.at(0)).toEqual({ x: 0.5, y: 0.5, z: 0.5 });
    expect(p.at(1)).toEqual({ x: 10.5, y: 0.5, z: 0.5 });
    const m = p.at(0.5);
    expect(m.x).toBeCloseTo(5.5);
    expect(m.z).toBeCloseTo(4.5);
  });
  it("a straight path is as long as the distance; a == b and a bend on the line are fine", () => {
    expect(new VoxelPath({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 12 }).length).toBeCloseTo(12, 3);
    expect(new VoxelPath({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 12 }, { x: 0, y: 0, z: 6 }).length).toBeCloseTo(12, 3);
    const dot = new VoxelPath({ x: 3, y: 4, z: 5 }, { x: 3, y: 4, z: 5 });
    expect(dot.length).toBe(0);
    expect(ribbonCells(dot, 1, 1)).toEqual([{ x: 3, y: 4, z: 5 }]);
  });
  it("saves and loads", () => {
    const p = new VoxelPath({ x: 0, y: 1, z: 0 }, { x: 8, y: 1, z: 8 }, { x: 8, y: 1, z: 0 });
    const q = VoxelPath.from(JSON.parse(JSON.stringify(p.toJSON())));
    expect(q.at(0.3)).toEqual(p.at(0.3));
  });
  it("refuses paths over 256 cells", () => {
    expect(() => new VoxelPath({ x: 0, y: 0, z: 0 }, { x: 300, y: 0, z: 0 })).toThrow(/256/);
  });
});

describe("ribbons", () => {
  it("a straight row is exactly the cells from a to b", () => {
    const cells = ribbonCells(new VoxelPath({ x: 2, y: 0, z: 1 }, { x: 6, y: 0, z: 1 }), 1, 1);
    expect([...set(cells)].sort()).toEqual(["2,0,1", "3,0,1", "4,0,1", "5,0,1", "6,0,1"]);
  });
  it("a diagonal row has no gaps and isn't doubled up", () => {
    const cells = ribbonCells(new VoxelPath({ x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 10 }), 1, 1);
    expect(connected(cells)).toBe(true);
    expect(cells.length).toBeLessThanOrEqual(22);
  });
  it("a 90° bend has no gaps, at any width and height, and is the same on both sides", () => {
    for (const [w, h] of [[1, 1], [3, 1], [2, 4]]) {
      const path = new VoxelPath({ x: 0, y: 0, z: 0 }, { x: 12, y: 0, z: 12 }, { x: 10, y: 0, z: 2 });
      const cells = ribbonCells(path, w, h);
      expect(connected(cells)).toBe(true);
      for (const c of cells) expect(c.y).toBeGreaterThanOrEqual(0);
      expect(Math.max(...cells.map((c) => c.y))).toBe(h - 1);
    }
    // mirror image: the bend the other way gives the mirrored cells
    const a = ribbonCells(new VoxelPath({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 12 }, { x: 4, y: 0, z: 6 }), 1, 1);
    const b = ribbonCells(new VoxelPath({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 12 }, { x: -4, y: 0, z: 6 }), 1, 1);
    expect(set(b)).toEqual(set(a.map((c) => ({ x: -c.x, y: c.y, z: c.z }))));
  });
  it("a tight hairpin bend has no gaps", () => {
    for (const bend of [{ x: 5, y: 0, z: 20 }, { x: 2, y: 0, z: -15 }, { x: 30, y: 0, z: 3 }]) {
      const cells = ribbonCells(new VoxelPath({ x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0 }, bend), 1, 3);
      expect(connected(cells)).toBe(true);
    }
  });
  it("going downhill stays connected", () => {
    const cells = ribbonCells(new VoxelPath({ x: 0, y: 10, z: 0 }, { x: 8, y: 0, z: 0 }), 1, 1);
    expect(connected(cells)).toBe(true);
    expect(set(cells).has("0,10,0")).toBe(true);
    expect(set(cells).has("8,0,0")).toBe(true);
  });
});

describe("sweeping a blueprint", () => {
  // 2 long, 1 tall, 3 across: a sleeper (2) with rails (1) at the sides, then a gap
  const bp = { size: [2, 1, 3] as [number, number, number], get: (x: number, _y: number, z: number) => (x === 0 ? (z === 1 ? 2 : 1) : z === 1 ? 0 : 1) };
  it("repeats along a straight path, centred across it", () => {
    const out = sweepCells(new VoxelPath({ x: 0, y: 0, z: 5 }, { x: 3, y: 0, z: 5 }), bp);
    const m = new Map(out.map((v) => [key(v.cell), v.m]));
    expect(m.get("0,0,5")).toBe(2);
    expect(m.get("1,0,5")).toBeUndefined();
    expect(m.get("2,0,5")).toBe(2);
    expect(m.get("1,0,4")).toBe(1);
    expect(m.get("1,0,6")).toBe(1);
    expect(out.length).toBe(4 * 2 + 2);
  });
  it("round a bend the outer rail has no gaps", () => {
    const path = new VoxelPath({ x: 0, y: 0, z: 0 }, { x: 16, y: 0, z: 16 }, { x: 13, y: 0, z: 3 });
    const rails = sweepCells(path, bp).filter((v) => v.m === 1).map((v) => v.cell);
    // the rails are two separate lines, each without gaps
    const s = set(rails);
    const start = rails.reduce((a, c) => (c.x + c.z < a.x + a.z ? c : a));
    const seen = new Set([key(start)]), todo = [start];
    while (todo.length) {
      const c = todo.pop()!;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const k = key({ x: c.x + dx, y: c.y, z: c.z + dz });
        if (s.has(k) && !seen.has(k)) seen.add(k), todo.push({ x: c.x + dx, y: c.y, z: c.z + dz });
      }
    }
    expect(seen.size).toBeGreaterThan(18);
  });
  it("works with a blueprint 1 cell long, and never gives NaN", () => {
    const one = { size: [1, 2, 1] as [number, number, number], get: () => 3 };
    const out = sweepCells(new VoxelPath({ x: 0, y: 5, z: 0 }, { x: 6, y: 0, z: 9 }, { x: 1, y: 3, z: 6 }), one);
    expect(out.length).toBeGreaterThan(10);
    for (const v of out) for (const n of [v.cell.x, v.cell.y, v.cell.z]) expect(Number.isInteger(n)).toBe(true);
  });
});
