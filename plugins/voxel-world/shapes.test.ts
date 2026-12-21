/** Shape tools and blueprints: pure lists of voxels. */
import { describe, it, expect } from "vitest";
import { sphere, cube, box, wall, cylinder, cone, roof } from "./shapes";
import { capture, rotate, place, voxelsOf, blueprintFromJSON } from "./blueprint";
import { VoxelGrid, MATERIALS, flatGenerator } from "./grid";

const has = (list: { x: number; y: number; z: number }[], x: number, y: number, z: number) => list.some((v) => v.x === x && v.y === y && v.z === z);
const unique = (list: { x: number; y: number; z: number }[]) => new Set(list.map((v) => `${v.x},${v.y},${v.z}`)).size === list.length;

describe("shapes", () => {
  it("sphere and cube brushes around a point", () => {
    const s = sphere({ x: 10, y: 10, z: 10 }, 2);
    expect(has(s, 10, 10, 10)).toBe(true);
    expect(has(s, 12, 10, 10)).toBe(true);
    expect(has(s, 12, 12, 10)).toBe(false);
    expect(unique(s)).toBe(true);
    expect(cube({ x: 0, y: 0, z: 0 }, 1).length).toBe(27);
  });

  it("box from two corners, solid or hollow, corners in any order", () => {
    expect(box({ x: 4, y: 4, z: 4 }, { x: 0, y: 0, z: 0 }).length).toBe(125);
    const h = box({ x: 0, y: 0, z: 0 }, { x: 4, y: 4, z: 4 }, { hollow: true });
    expect(h.length).toBe(125 - 27);
    expect(has(h, 2, 2, 2)).toBe(false);
  });

  it("wall: a straight, gap-free wall between two points, from the lower to the higher y", () => {
    const w = wall({ x: 0, y: 0, z: 0 }, { x: 10, y: 3, z: 5 });
    expect(unique(w)).toBe(true);
    const base = w.filter((v) => v.y === 0).sort((a, b) => a.x - b.x || a.z - b.z);
    expect(base[0]).toMatchObject({ x: 0, z: 0 });
    expect(base[base.length - 1]).toMatchObject({ x: 10, z: 5 });
    for (let i = 1; i < base.length; i++) expect(Math.abs(base[i].x - base[i - 1].x) + Math.abs(base[i].z - base[i - 1].z)).toBeLessThanOrEqual(1); // no diagonal gaps
    expect(w.length).toBe(base.length * 4);
  });

  it("cylinder: round, solid or hollow, so many voxels high", () => {
    const solid = cylinder({ x: 0, y: 0, z: 0 }, 3, 4);
    const hollow = cylinder({ x: 0, y: 0, z: 0 }, 3, 4, { hollow: true });
    expect(has(solid, 0, 3, 0)).toBe(true);
    expect(has(hollow, 0, 1, 0)).toBe(false);
    expect(has(hollow, 3, 1, 0)).toBe(true);
    expect(Math.max(...solid.map((v) => v.y))).toBe(3);
    for (const v of solid) expect(Math.hypot(v.x, v.z)).toBeLessThanOrEqual(3.5);
    expect(solid.filter((v) => v.y === 0).length).toBe(solid.filter((v) => v.y === 3).length);
  });

  it("cone: narrows to a point", () => {
    const c = cone({ x: 0, y: 0, z: 0 }, 4, 6);
    const layer = (y: number) => c.filter((v) => v.y === y).length;
    expect(layer(0)).toBeGreaterThan(layer(3));
    expect(layer(5)).toBe(1);
    expect(has(c, 0, 5, 0)).toBe(true);
  });

  it("roof: slopes up from both long edges to a ridge along the middle", () => {
    const r = roof({ x: 0, y: 20, z: 0 }, { x: 8, y: 20, z: 12 }); // 9 wide (x), 13 long (z): ridge runs along z
    const top = (x: number) => Math.max(...r.filter((v) => v.x === x && v.z === 6).map((v) => v.y));
    expect(top(0)).toBe(20);
    expect(top(4)).toBe(24);
    expect(top(8)).toBe(20);
    expect(top(2)).toBe(22);
    expect(r.every((v) => v.z >= 0 && v.z <= 12)).toBe(true);
    expect(unique(r)).toBe(true);
  });
});

describe("blueprints", () => {
  const build = () => {
    const g = new VoxelGrid({ generator: flatGenerator(40) });
    g.apply(box({ x: 0, y: 40, z: 0 }, { x: 3, y: 41, z: 1 }), MATERIALS.brick); // 4 × 2 × 2
    g.set(3, 42, 1, MATERIALS.glass); // a marker on one corner
    return g;
  };

  it("captures the voxels between two corners and places them somewhere else", () => {
    const g = build();
    const bp = capture(g, { x: 0, y: 40, z: 0 }, { x: 3, y: 42, z: 1 }, "Wall bit");
    expect(bp.name).toBe("Wall bit");
    expect(bp.size).toEqual([4, 3, 2]);
    const keys = place(g, bp, { x: 20, y: 40, z: 20 });
    expect(keys.length).toBeGreaterThan(0);
    expect(g.get(20, 40, 20)).toBe(MATERIALS.brick);
    expect(g.get(23, 42, 21)).toBe(MATERIALS.glass);
    expect(g.get(20, 42, 20)).toBe(0); // air in the blueprint isn't placed over what's there… (it was air anyway)
  });

  it("air in a blueprint doesn't carve what's already there; bedrock is never placed", () => {
    const g = build();
    const bp = capture(g, { x: 0, y: 40, z: 0 }, { x: 3, y: 42, z: 1 }, "x");
    g.set(30, 42, 30, MATERIALS.stone);
    place(g, bp, { x: 30, y: 40, z: 30 });
    expect(g.get(30, 42, 30)).toBe(MATERIALS.stone);
    const deep = capture(g, { x: 0, y: 0, z: 0 }, { x: 1, y: 1, z: 1 }, "bedrock");
    place(g, deep, { x: 50, y: 60, z: 50 });
    expect(g.get(50, 60, 50)).toBe(0);
  });

  it("turns: a quarter turn swaps width and depth, four turns are the same blueprint", () => {
    const bp = capture(build(), { x: 0, y: 40, z: 0 }, { x: 3, y: 42, z: 1 }, "w");
    const r1 = rotate(bp, 1);
    expect(r1.size).toEqual([2, 3, 4]);
    expect(rotate(bp, 4)).toEqual(bp);
    expect(rotate(rotate(bp, 3), 1)).toEqual(bp);
    // the marker (x 3, z 1 of 4 × 2) moves to a corner, and it's the only glass
    const vs = voxelsOf(bp, { x: 0, y: 0, z: 0 }, 1);
    const glass = vs.filter((v) => v.m === MATERIALS.glass);
    expect(glass.length).toBe(1);
    expect(glass[0].y).toBe(2);
    expect([0, 1]).toContain(glass[0].x);
    expect([0, 3]).toContain(glass[0].z);
    expect(vs.filter((v) => v.m === MATERIALS.brick).length).toBe(16);
  });

  it("saves as small JSON and reads it back; bad files are a clear error", () => {
    const bp = capture(build(), { x: 0, y: 40, z: 0 }, { x: 3, y: 42, z: 1 }, "w");
    const json = JSON.stringify(bp);
    expect(json.length).toBeLessThan(200);
    expect(blueprintFromJSON(JSON.parse(json))).toEqual(bp);
    expect(() => blueprintFromJSON({ name: "x" })).toThrow(/isn't a blueprint/);
    expect(() => blueprintFromJSON({ name: "x", size: [2, 2, 2], data: [4, 3] })).toThrow(/isn't a blueprint/);
  });
});
