import { describe, it, expect } from "vitest";
import { VoxelData, SIZE, MATERIALS, meshChunk, standardGenerator } from "./voxels";

/** A flat world: ground up to y = 10 (stone below 8, dirt, grass on top), bedrock at the bottom. */
function flat() {
  const v = new VoxelData("t");
  v.generator = (x, y, z) => ({ density: Math.max(-1, Math.min(1, 10 - y)), material: y <= 1 ? MATERIALS.bedrock : y < 8 ? MATERIALS.stone : y < 9.5 ? MATERIALS.dirt : MATERIALS.grass });
  return v;
}

describe("voxel data", () => {
  it("samples come from the generator, chunk by chunk, negative coordinates too", () => {
    const v = flat();
    expect(v.density(0, 5, 0)).toBeGreaterThan(0);
    expect(v.density(0, 15, 0)).toBeLessThan(0);
    expect(v.density(-40, 5, -3)).toBeGreaterThan(0);
    expect(v.material(3, 3, 3)).toBe(MATERIALS.stone);
    expect(v.chunkKeyOf(-1, 0, 0)).toBe("-1,0,0");
    expect(v.chunkKeyOf(SIZE, 0, 0)).toBe("1,0,0");
  });

  it("digging makes a smooth round hole and reports every chunk whose mesh changes", () => {
    const v = flat();
    const changed = v.dig({ x: 16, y: 10, z: 16 }, 3);
    expect(v.density(16, 9, 16)).toBeLessThan(0); // the middle is air now
    expect(v.density(16, 4, 16)).toBeGreaterThan(0); // well below is still solid
    // (16, 10, 16) is on chunk corners: the chunks around it must be redrawn
    for (const k of ["1,0,1", "0,0,1", "1,0,0", "0,0,0"]) expect(changed).toContain(k);
  });

  it("fill adds smooth ground of a material", () => {
    const v = flat();
    v.fill({ x: 5, y: 12, z: 5 }, 2, MATERIALS.sand);
    expect(v.density(5, 12, 5)).toBeGreaterThan(0);
    expect(v.material(5, 12, 5)).toBe(MATERIALS.sand);
  });

  it("bedrock can't be dug", () => {
    const v = flat();
    v.dig({ x: 0, y: 1, z: 0 }, 4);
    expect(v.density(0, 1, 0)).toBeGreaterThan(0);
    expect(v.density(0, 0, 0)).toBeGreaterThan(0);
  });

  it("blocks are placed in whole cells, on air only, and can be taken away", () => {
    const v = flat();
    expect(v.placeBlock({ x: 2, y: 12, z: 2 }, MATERIALS.wood)).toEqual(["0,0,0"]);
    expect(v.blockAt({ x: 2, y: 12, z: 2 })).toBe(MATERIALS.wood);
    expect(v.placeBlock({ x: 2, y: 12, z: 2 }, MATERIALS.wood)).toEqual([]); // taken
    expect(v.placeBlock({ x: 2, y: 3, z: 2 }, MATERIALS.wood)).toEqual([]); // inside the ground
    expect(v.removeBlock({ x: 2, y: 12, z: 2 })).toBe(MATERIALS.wood);
    expect(v.blockAt({ x: 2, y: 12, z: 2 })).toBe(0);
  });

  it("only changed chunks are saved, and loading brings them back", () => {
    const v = flat();
    v.dig({ x: 4, y: 10, z: 4 }, 2);
    v.placeBlock({ x: 40, y: 11, z: 40 }, MATERIALS.wood);
    v.density(100, 0, 100); // looked at only
    const saved = JSON.parse(JSON.stringify(v.save()));
    const again = flat();
    again.load(saved);
    expect(again.density(4, 10, 4)).toBeCloseTo(v.density(4, 10, 4), 1);
    expect(again.blockAt({ x: 40, y: 11, z: 40 })).toBe(MATERIALS.wood);
    expect(Object.keys(saved.chunks).length).toBeLessThan(12);
  });

  it("far chunks are forgotten, edits are kept", () => {
    const v = flat();
    v.dig({ x: 4, y: 10, z: 4 }, 2);
    v.density(200, 5, 200);
    const before = v.loadedChunks().length;
    v.unloadExcept(new Set());
    expect(v.loadedChunks().length).toBeLessThan(before);
    expect(v.density(4, 10, 4)).toBeLessThan(0);
  });
});

describe("smooth mesh (surface nets)", () => {
  it("flat ground makes a flat surface at its height, with upward normals and the top material's colour", () => {
    const v = flat();
    const m = meshChunk(v, 0, 0, 0);
    expect(m.indices.length).toBeGreaterThan(0);
    for (let i = 1; i < m.positions.length; i += 3) expect(m.positions[i]).toBeCloseTo(10, 0);
    for (let i = 1; i < m.normals.length; i += 3) expect(m.normals[i]).toBeGreaterThan(0.9);
    expect(m.colors.length).toBe(m.positions.length);
  });

  it("neighbouring chunks meet without gaps (the shared edge's vertices are the same)", () => {
    const v = flat();
    v.dig({ x: 16, y: 10, z: 8 }, 3); // a hole across the border at x = 16
    const a = meshChunk(v, 0, 0, 0), b = meshChunk(v, 1, 0, 0);
    const near16 = (m: typeof a) => {
      const pts = new Set<string>();
      for (let i = 0; i < m.positions.length; i += 3) if (Math.abs(m.positions[i] - 15.5) < 0.51) pts.add(m.positions.slice(i, i + 3).map((n) => n.toFixed(3)).join(","));
      return pts;
    };
    // vertices of the cell column between x = 15 and 16 are made by both chunks: same places
    const sa = near16(a), sb = near16(b);
    let shared = 0;
    for (const p of sa) if (sb.has(p)) shared++;
    expect(shared).toBeGreaterThan(3);
  });

  it("an empty or completely solid chunk has no surface", () => {
    const v = flat();
    expect(meshChunk(v, 0, 3, 0).indices.length).toBe(0); // all air
    expect(meshChunk(v, 0, -2, 0).indices.length).toBe(0); // all solid
  });

  it("blocks are drawn as cubes and their hidden faces are skipped", () => {
    const v = flat();
    v.placeBlock({ x: 3, y: 12, z: 3 }, MATERIALS.wood);
    const one = meshChunk(v, 0, 0, 0).blockQuads;
    v.placeBlock({ x: 4, y: 12, z: 3 }, MATERIALS.wood);
    expect(meshChunk(v, 0, 0, 0).blockQuads).toBe(one * 2 - 2); // the touching faces are gone
  });
});

describe("the standard world", () => {
  it("has hills of grass over dirt over stone, caves underground and bedrock at the bottom", () => {
    const v = new VoxelData("hills");
    v.generator = standardGenerator("hills");
    let air = 0, stone = 0;
    for (let x = 0; x < 48; x += 3)
      for (let z = 0; z < 48; z += 3) {
        expect(v.density(x, 0, z)).toBeGreaterThan(0);
        expect(v.material(x, 0, z)).toBe(MATERIALS.bedrock);
        for (let y = 2; y < 18; y += 2) {
          if (v.density(x, y, z) < 0) air++;
          if (v.material(x, y, z) === MATERIALS.stone) stone++;
        }
      }
    expect(stone).toBeGreaterThan(400);
    expect(air).toBeGreaterThan(10); // caves
    expect(new VoxelData("hills").generator === v.generator).toBe(false);
  });
});

describe("triangle winding", () => {
  it("every triangle of flat ground faces up (the side that gets drawn), and so do blocks' tops", () => {
    const v = flat();
    v.placeBlock({ x: 3, y: 12, z: 3 }, MATERIALS.wood);
    v.dig({ x: 9, y: 9, z: 9 }, 3); // a hole: its walls face every way
    const m = meshChunk(v, 0, 0, 0);
    let up = 0, down = 0;
    for (let t = 0; t < m.indices.length; t += 3) {
      const [a, b, c] = [m.indices[t], m.indices[t + 1], m.indices[t + 2]].map((i) => m.positions.slice(i * 3, i * 3 + 3));
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      // compare with the vertex normal: the face must point the same way
      const vn = m.normals.slice(m.indices[t] * 3, m.indices[t] * 3 + 3);
      if (n[0] * vn[0] + n[1] * vn[1] + n[2] * vn[2] > 0) up++;
      else down++;
    }
    expect(down).toBe(0);
    expect(up).toBeGreaterThan(100);
  });
});
