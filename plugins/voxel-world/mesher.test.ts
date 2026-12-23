/** Voxel World's mesher: merged faces, hidden faces culled (across chunks too), corner shading, glass. */
import { describe, it, expect } from "vitest";
import { VoxelGrid, MATERIALS, VOXEL, flatGenerator, standardGenerator } from "./grid";
import { meshChunk, makePalette } from "./mesher";

const empty = () => new VoxelGrid({ generator: () => {} });
const palette = makePalette();
const quads = (m: { indices: number[]; clearIndices: number[]; liquidIndices: number[]; glowIndices: number[] }) => (m.indices.length + m.clearIndices.length + m.liquidIndices.length + m.glowIndices.length) / 6;

function checkWinding(m: { positions: number[]; normals: number[]; indices: number[] }) {
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = [m.indices[t], m.indices[t + 1], m.indices[t + 2]];
    const p = (i: number) => [m.positions[i * 3], m.positions[i * 3 + 1], m.positions[i * 3 + 2]];
    const [A, B, C] = [p(a), p(b), p(c)];
    const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const dot = n[0] * m.normals[a * 3] + n[1] * m.normals[a * 3 + 1] + n[2] * m.normals[a * 3 + 2];
    expect(dot).toBeGreaterThan(0);
  }
}

describe("meshChunk", () => {
  it("one voxel is a 0.25 m cube: 6 faces, facing out", () => {
    const g = empty();
    g.set(3, 40, 3, MATERIALS.stone);
    const m = meshChunk(g, 0, 1, 0, palette);
    expect(quads(m)).toBe(6);
    expect(m.positions.length).toBe(24 * 3);
    const xs = m.positions.filter((_, i) => i % 3 === 0);
    expect(Math.min(...xs)).toBeCloseTo(3 * VOXEL);
    expect(Math.max(...xs)).toBeCloseTo(4 * VOXEL);
    checkWinding(m);
  });

  it("merges faces: a 4×4×4 block is still 6 faces; different materials don't merge", () => {
    const g = empty();
    const list = [];
    for (let x = 0; x < 4; x++) for (let y = 40; y < 44; y++) for (let z = 0; z < 4; z++) list.push({ x, y, z });
    g.apply(list, MATERIALS.brick);
    expect(quads(meshChunk(g, 0, 1, 0, palette))).toBe(6);
    const h = empty();
    h.set(5, 40, 5, MATERIALS.brick);
    h.set(6, 40, 5, MATERIALS.stone);
    expect(quads(meshChunk(h, 0, 1, 0, palette))).toBe(10);
  });

  it("flat ground is one face per chunk, and faces between chunks are hidden", () => {
    const g = new VoxelGrid({ generator: flatGenerator(40) });
    const m = meshChunk(g, 0, 1, 0, palette);
    expect(quads(m)).toBe(1);
    expect(m.positions[1]).toBeCloseTo(40 * VOXEL);
    expect(quads(meshChunk(g, 0, 0, 0, palette))).toBe(0); // all buried
    const e = empty();
    e.set(31, 40, 3, MATERIALS.stone);
    e.set(32, 40, 3, MATERIALS.stone);
    expect(quads(meshChunk(e, 0, 1, 0, palette))).toBe(5); // the face toward x = 32 is hidden
    expect(quads(meshChunk(e, 1, 1, 0, palette))).toBe(5);
  });

  it("shades corners: the floor next to a wall is darker at the wall", () => {
    const g = new VoxelGrid({ generator: flatGenerator(40) });
    g.set(10, 40, 10, MATERIALS.stone); // a voxel standing on the floor
    const m = meshChunk(g, 0, 1, 0, palette);
    // floor vertices at y = 40, touching the voxel's base, are darker than far floor vertices
    let darkest = 1, brightest = 0;
    for (let i = 0; i < m.positions.length / 3; i++) {
      if (Math.abs(m.positions[i * 3 + 1] - 40 * VOXEL) > 1e-6 || m.normals[i * 3 + 1] < 0.5) continue;
      const g2 = m.colors[i * 3 + 1];
      darkest = Math.min(darkest, g2);
      brightest = Math.max(brightest, g2);
    }
    expect(darkest).toBeLessThan(brightest * 0.9);
    checkWinding(m);
  });

  it("glass is see-through: its faces are kept apart, and ground behind it still shows", () => {
    const g = new VoxelGrid({ generator: flatGenerator(40) });
    g.set(4, 39, 4, MATERIALS.glass); // a glass voxel in the floor
    const m = meshChunk(g, 0, 1, 0, palette);
    expect(m.clearIndices.length / 6).toBe(1); // the glass top (its sides touch ground, hidden)
    // the dirt under the glass and the grass around it show faces toward the glass
    expect(m.indices.length / 6).toBeGreaterThan(1);
  });

  it("water is drawn as liquid and fire as glow, apart from solid faces; ground under water still shows", () => {
    const g = new VoxelGrid({ generator: flatGenerator(40) });
    g.set(4, 40, 4, MATERIALS.water);
    g.set(9, 40, 9, MATERIALS.fire);
    const m = meshChunk(g, 0, 1, 0, palette);
    expect(m.liquidIndices.length / 6).toBe(5); // the water voxel's top and four sides (its bottom sits on grass)
    expect(m.glowIndices.length / 6).toBe(5);
    // the grass under them still has its top face: the floor stays one whole face (water and fire cast no shade)
    expect(m.indices.length / 6).toBe(1);
  });

  it("meshes a standard-world chunk quickly", () => {
    const g = new VoxelGrid({ generator: standardGenerator("speed") });
    for (let cy = 0; cy < 5; cy++) meshChunk(g, 0, cy, 0, palette); // warm up (and make the chunks)
    const t = performance.now();
    let n = 0;
    for (let cy = 0; cy < 5; cy++) n += quads(meshChunk(g, 0, cy, 0, palette));
    expect((performance.now() - t) / 5).toBeLessThan(process.env.CI ? 100 : 25) // GitHub's machines are slower;
    expect(n).toBeGreaterThan(50);
  });
});
