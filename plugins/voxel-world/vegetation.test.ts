/** Vegetation: tall grass, ferns and mushrooms; vines on jungle and swamp trees; leaves that fall from the trees. */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { VoxelGrid, MATERIALS, flatGenerator } from "./grid";
import { meshChunk, makePalette, PLANT } from "./mesher";
import { treeShape } from "./trees";
import { FallingLeaves, type LeafWorld } from "./falling";

describe("vegetation", () => {
  it("open grass grows short and tall grass, ferns, flowers and the odd mushroom", () => {
    const g = new VoxelGrid({ generator: flatGenerator(4), height: 64 });
    const kinds = new Set<number>();
    for (let cz = 0; cz < 6; cz++) for (let cx = 0; cx < 6; cx++) for (const id of meshChunk(g, cx, 0, cz, makePalette()).materials) if (id >= 240) kinds.add(id);
    for (const id of [PLANT.grass, PLANT.tall, PLANT.fern, PLANT.redMushroom, PLANT.brownMushroom]) expect(kinds.has(id)).toBe(true);
    expect([...kinds].some((id) => id >= PLANT.red && id <= PLANT.white)).toBe(true);
  });

  it("tall grass stands about two blocks high; ordinary grass under one", () => {
    const g = new VoxelGrid({ generator: flatGenerator(4), height: 64 });
    const height = (want: number) => {
      let top = 0;
      for (let cz = 0; cz < 4; cz++) for (let cx = 0; cx < 4; cx++) {
        const m = meshChunk(g, cx, 0, cz, makePalette());
        for (let i = 0; i < m.materials.length; i++) if (m.materials[i] === want) top = Math.max(top, m.positions[i * 3 + 1]);
      }
      return top - 4 * 0.25; // metres above the grass (the ground is 4 voxels thick)
    };
    expect(height(PLANT.tall)).toBeGreaterThan(1.5);
    expect(height(PLANT.grass)).toBeLessThan(1);
  });

  it("jungle and swamp trees have vines hanging below their leaves, in the open", () => {
    for (const shape of ["jungle", "swamp_oak"] as const) {
      let seed = 0;
      const rnd = (i: number) => {
        const x = Math.sin((i + 1) * 12.9898 + seed * 78.233) * 43758.5453;
        return x - Math.floor(x);
      };
      const cells = treeShape(shape, rnd, MATERIALS.wood, MATERIALS.leaves);
      const at = new Map<string, number>();
      for (let i = 0; i < cells.length; i += 4) at.set(`${cells[i]},${cells[i + 1]},${cells[i + 2]}`, cells[i + 3]);
      // a vine: a column of at least 4 leaves with nothing beside it (on all four sides)
      let vines = 0;
      for (const [k, m] of at) {
        if (m !== MATERIALS.leaves) continue;
        const [x, y, z] = k.split(",").map(Number);
        let len = 0;
        while (at.get(`${x},${y - len},${z}`) === MATERIALS.leaves && ![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => at.has(`${x + dx},${y - len},${z + dz}`))) len++;
        if (len >= 4 && !at.has(`${x},${y - len},${z}`)) vines++;
      }
      expect(vines, shape).toBeGreaterThanOrEqual(6);
    }
  });

  // a tree: a block of leaves 20 voxels up over flat grass
  const world = (): { grid: VoxelGrid; w: LeafWorld } => {
    const grid = new VoxelGrid({ generator: flatGenerator(4), height: 64 });
    const list = [];
    for (let x = -8; x < 8; x++) for (let z = -8; z < 8; z++) for (let y = 20; y < 26; y++) list.push({ x, y, z });
    grid.apply(list, MATERIALS.leaves);
    return {
      grid,
      w: { voxel: 0.25, get: (x, y, z) => grid.get(x, y, z), isLeaf: (m) => m === MATERIALS.leaves, colorOf: () => new THREE.Color(0.2, 0.5, 0.2) },
    };
  };

  it("leaves fall from the underside of leaves near the player, drift down and land on the ground", () => {
    const { w } = world();
    const fall = new FallingLeaves();
    const centre = new THREE.Vector3(0, 1.5, 0);
    let most = 0;
    for (let i = 0; i < 60 * 13; i++) {
      fall.update(1 / 60, centre, w, 2, 1);
      most = Math.max(most, fall.count);
    }
    expect(fall.spotCount).toBeGreaterThan(0);
    expect(most).toBeGreaterThan(3);
    // ~13 s later the first ones are lying on the grass (its top is 1 m up) or have faded
    const lying = (fall as unknown as { leaves: { pos: THREE.Vector3; landed: number }[] }).leaves.filter((l) => l.landed > 0);
    expect(lying.length).toBeGreaterThan(0);
    for (const l of lying) expect(l.pos.y).toBeCloseTo(1.01, 2);
  });

  it("no leaves when it's off, or when there are no trees", () => {
    const { w } = world();
    const off = new FallingLeaves();
    for (let i = 0; i < 300; i++) off.update(1 / 60, new THREE.Vector3(0, 1.5, 0), w, 0, 1);
    expect(off.count).toBe(0);
    const bare = new FallingLeaves();
    const grid = new VoxelGrid({ generator: flatGenerator(4), height: 64 });
    for (let i = 0; i < 300; i++) bare.update(1 / 60, new THREE.Vector3(0, 1.5, 0), { ...w, get: (x, y, z) => grid.get(x, y, z) }, 2, 1);
    expect(bare.count).toBe(0);
  });

  it("cutting the leaves stops them falling from there", () => {
    const { grid, w } = world();
    const fall = new FallingLeaves();
    for (let i = 0; i < 120; i++) fall.update(1 / 60, new THREE.Vector3(0, 1.5, 0), w, 2, 1);
    expect(fall.spotCount).toBeGreaterThan(0);
    const list = [];
    for (let x = -8; x < 8; x++) for (let z = -8; z < 8; z++) for (let y = 20; y < 26; y++) list.push({ x, y, z });
    grid.apply(list, 0);
    for (let i = 0; i < 60 * 25; i++) fall.update(1 / 60, new THREE.Vector3(0, 1.5, 0), w, 2, 1);
    expect(fall.spotCount).toBe(0);
    expect(fall.count).toBe(0);
  });
});

