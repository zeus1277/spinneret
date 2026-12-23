import { describe, it, expect } from "vitest";
import { findFelled, strandedLeaves } from "./fell";

const W = 8, L = 9, S = 2; // wood, leaves, stone
function world() {
  const cells = new Map<string, number>();
  const g = {
    get: (x: number, y: number, z: number) => (y < 0 ? S : cells.get(`${x},${y},${z}`) ?? 0),
    set: (x: number, y: number, z: number, m: number) => (m ? cells.set(`${x},${y},${z}`, m) : cells.delete(`${x},${y},${z}`)),
  };
  // a tree: a 2 × 2 trunk 12 tall, a thin branch out to x = 8 at y = 10, leaves round the top and the branch end
  for (let y = 0; y < 12; y++) for (const [x, z] of [[0, 0], [1, 0], [0, 1], [1, 1]]) g.set(x, y, z, W);
  for (let x = 2; x <= 8; x++) g.set(x, 10, 0, W);
  for (let x = -3; x <= 4; x++) for (let z = -3; z <= 4; z++) for (let y = 12; y <= 14; y++) g.set(x, y, z, L);
  for (let x = 7; x <= 9; x++) for (let z = -1; z <= 1; z++) g.set(x, 11, z, L);
  return g;
}
const isW = (m: number) => m === W, isL = (m: number) => m === L, solid = (m: number) => m > 0;

describe("felling trees", () => {
  it("a standing tree stays: nothing falls when you take a bit off the trunk", () => {
    const g = world();
    g.set(0, 3, 0, 0);
    expect(findFelled(g, [{ x: 0, y: 3, z: 0 }], isW, isL, solid)).toEqual([]);
  });

  it("cutting right through the trunk brings the top down: thick trunk wood and thin branch wood", () => {
    const g = world();
    const cut = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, z]) => ({ x, y: 4, z }));
    for (const v of cut) g.set(v.x, v.y, v.z, 0);
    const felled = findFelled(g, cut, isW, isL, solid);
    expect(felled).toHaveLength(1);
    const w = felled[0].wood.get(W)!;
    expect(w.thick + w.thin).toBe(7 * 4 + 7); // the trunk above the cut, and the branch
    expect(w.thin).toBeGreaterThanOrEqual(6);
    expect(w.thick).toBeGreaterThanOrEqual(20);
  });

  it("cutting a branch off brings just the branch down", () => {
    const g = world();
    g.set(3, 10, 0, 0);
    const felled = findFelled(g, [{ x: 3, y: 10, z: 0 }], isW, isL, solid);
    expect(felled).toHaveLength(1);
    expect(felled[0].voxels).toHaveLength(5); // x = 4 … 8
    expect(felled[0].wood.get(W)).toEqual({ thick: 0, thin: 5 });
  });

  it("leaves far from any wood fade; leaves near wood stay", () => {
    const g = world();
    // take the branch away: the leaves at its end are stranded, the crown on the trunk isn't
    for (let x = 2; x <= 8; x++) g.set(x, 10, 0, 0);
    const box = { min: { x: -4, y: 9, z: -4 }, max: { x: 10, y: 15, z: 5 } };
    const gone = strandedLeaves(g, box, isW, isL, 4);
    expect(gone.length).toBeGreaterThan(0);
    expect(gone.every((v) => v.x >= 6)).toBe(true);
    // and with the whole tree gone, every leaf fades
    for (let y = 0; y < 12; y++) for (const [x, z] of [[0, 0], [1, 0], [0, 1], [1, 1]]) g.set(x, y, z, 0);
    expect(strandedLeaves(g, box, isW, isL, 4).length).toBe(8 * 8 * 3 + 9);
  });
});
