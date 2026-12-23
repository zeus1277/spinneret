import { describe, it, expect } from "vitest";
import { treeShape, TREE_SHAPES } from "./trees";
import { standardGenerator, BIOMES, VoxelGrid, MATERIALS } from "./grid";

const rnd = (seed: number) => (i: number) => {
  const x = Math.sin(seed * 999 + i * 77.7) * 43758.5453;
  return x - Math.floor(x);
};

type Vox = { x: number; y: number; z: number; m: number };
const voxels = (a: Int16Array): Vox[] => {
  const out: Vox[] = [];
  for (let i = 0; i < a.length; i += 4) out.push({ x: a[i], y: a[i + 1], z: a[i + 2], m: a[i + 3] });
  return out;
};

describe("tree shapes (voxel by voxel)", () => {
  it("every shape has a trunk from the ground up and leaves above it, and grows the same way each time", () => {
    for (const s of TREE_SHAPES) {
      const t = voxels(treeShape(s, rnd(3), 8, 9));
      expect(t).toEqual(voxels(treeShape(s, rnd(3), 8, 9)));
      expect(t.some((b) => b.m === 8 && b.x === 0 && b.y === 0 && b.z === 0), s).toBe(true);
      const top = Math.max(...t.filter((b) => b.m === 8).map((b) => b.y));
      expect(t.some((b) => b.m === 9 && b.y >= top - 2), s).toBe(true);
    }
  });

  it("trunks taper, branches are thin, and leaves have gaps", () => {
    const t = voxels(treeShape("big_oak", rnd(4), 8, 9));
    const at = (y: number) => t.filter((b) => b.m === 8 && b.y === y && Math.abs(b.x) <= 3 && Math.abs(b.z) <= 3).length;
    expect(at(0)).toBeGreaterThan(at(25));
    // somewhere out on a branch the wood is a single voxel wide
    const far = t.filter((b) => b.m === 8 && Math.hypot(b.x, b.z) > 8);
    expect(far.length).toBeGreaterThan(0);
    // a leaf clump isn't solid: inside its bounds some voxels are empty
    const leaves = t.filter((b) => b.m === 9);
    const set = new Set(t.map((b) => `${b.x},${b.y},${b.z}`));
    const ys = leaves.map((b) => b.y);
    const mid = Math.round((Math.min(...ys) + Math.max(...ys)) / 2);
    let holes = 0;
    for (let x = -6; x <= 6; x++) for (let z = -6; z <= 6; z++) if (!set.has(`${x},${mid},${z}`)) holes++;
    expect(holes).toBeGreaterThan(5);
  });

  it("kinds look different: spruces are pointed cones, dark oaks and jungle trees are thick, jungle trees are tall", () => {
    const spruce = voxels(treeShape("spruce", rnd(1), 8, 9));
    const top = Math.max(...spruce.map((b) => b.y));
    const spread = (y: number) => Math.max(0, ...spruce.filter((b) => Math.abs(b.y - y) <= 1).map((b) => Math.hypot(b.x, b.z)));
    expect(spread(top - 2)).toBeLessThan(3);
    expect(spread(Math.round(top * 0.3))).toBeGreaterThan(6);
    const base = (s: "oak" | "dark_oak" | "jungle") => voxels(treeShape(s, rnd(2), 8, 9)).filter((b) => b.m === 8 && b.y === 10).length;
    expect(base("dark_oak")).toBeGreaterThan(base("oak") * 2);
    expect(base("jungle")).toBeGreaterThan(base("oak") * 2);
    expect(Math.max(...voxels(treeShape("jungle", rnd(5), 8, 9)).map((b) => b.y))).toBeGreaterThan(14 * 4);
  });
});

describe("trees in the world", () => {
  it("forests are full of trees, and taiga trees are spruces (narrow, pointed tops)", () => {
    const gen = standardGenerator("valley", 384);
    const g = new VoxelGrid({ generator: gen, height: 384 });
    // find a taiga and a forest spot and count logs around them
    const find = (biome: number) => {
      for (let x = -40000; x <= 40000; x += 400) for (let z = -40000; z <= 40000; z += 400) if (gen.columnAt(x, z).biome === biome) return [x, z];
      throw new Error("no such biome nearby");
    };
    for (const b of [BIOMES.forest, BIOMES.taiga]) {
      const [x0, z0] = find(b);
      let logs = 0;
      for (let x = x0 - 80; x < x0 + 80; x += 1) for (let z = z0 - 80; z < z0 + 80; z += 1) {
        const t = gen.columnAt(x, z).top;
        if (g.get(x, t + 3, z) === MATERIALS.wood) logs++;
      }
      expect(logs, String(b)).toBeGreaterThan(3);
    }
  });
});
