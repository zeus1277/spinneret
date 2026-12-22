/**
 * Voxel World's mesher: turns a chunk of tiny voxels into triangles.
 * - Only faces next to air (or see-through voxels) are drawn, also across chunk borders.
 * - Neighbouring faces of the same material and shading are merged into one bigger rectangle ("greedy meshing"),
 *   so a big flat field is a handful of triangles, not thousands.
 * - Each face corner is darkened by the voxels around it ("ambient occlusion"), which gives the soft shadows in
 *   corners and gaps that make voxel worlds look deep.
 * Positions are in metres from the world's origin.
 */
import { CHUNK, COLORS, VOXEL, MATERIALS, type VoxelGrid } from "./grid";

export type ChunkMesh = {
  positions: number[];
  normals: number[];
  colors: number[];
  /** Each corner's material (so the shader can draw the material's look). */
  materials: number[];
  /** Triangles of solid voxels. */
  indices: number[];
  /** Triangles of see-through voxels (glass), drawn with a see-through material. */
  clearIndices: number[];
  /** Triangles of liquids (water): see-through and not solid. */
  liquidIndices: number[];
  /** Triangles of glowing voxels (fire): bright and not solid. */
  glowIndices: number[];
};

/** How a material is drawn: 0 solid, 1 see-through (glass), 2 liquid (water), 3 glowing (fire). */
export const KIND = { solid: 0, clear: 1, liquid: 2, glow: 3 } as const;
export type Palette = { rgb: Float32Array; clear: Uint8Array; kind: Uint8Array };

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

/** Colours (as "#rrggbb", index = material id) → the mesher's palette. Glass is see-through, water liquid, fire glows. */
export function makePalette(colors: string[] = COLORS, kinds: Record<number, number> = { [MATERIALS.glass]: KIND.clear, [MATERIALS.water]: KIND.liquid, [MATERIALS.fire]: KIND.glow }): Palette {
  const rgb = new Float32Array(256 * 3);
  colors.forEach((hex, i) => {
    const n = parseInt(hex.replace("#", ""), 16);
    rgb[i * 3] = toLinear(((n >> 16) & 255) / 255);
    rgb[i * 3 + 1] = toLinear(((n >> 8) & 255) / 255);
    rgb[i * 3 + 2] = toLinear((n & 255) / 255);
  });
  const c = new Uint8Array(256), kind = new Uint8Array(256);
  for (const [id, k] of Object.entries(kinds)) {
    kind[Number(id)] = k;
    c[Number(id)] = k ? 1 : 0;
  }
  return { rgb, clear: c, kind };
}

/** How bright a corner is with 0, 1, 2 or 3 open sides around it. */
const AO = [0.56, 0.73, 0.88, 1];
const P = CHUNK + 2;
const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

export function meshChunk(g: VoxelGrid, cx: number, cy: number, cz: number, palette: Palette): ChunkMesh {
  const x0 = cx * CHUNK, y0 = cy * CHUNK, z0 = cz * CHUNK;
  // The chunk plus a one-voxel border from its neighbours.
  const pad = new Uint8Array(P * P * P);
  const own = g.chunk(cx, cy, cz);
  for (let y = -1; y <= CHUNK; y++) for (let z = -1; z <= CHUNK; z++) for (let x = -1; x <= CHUNK; x++) {
    const inside = x >= 0 && y >= 0 && z >= 0 && x < CHUNK && y < CHUNK && z < CHUNK;
    pad[x + 1 + (z + 1) * P + (y + 1) * P * P] = inside ? own[x + z * CHUNK + y * CHUNK * CHUNK] : g.get(x0 + x, y0 + y, z0 + z);
  }
  const at = (c: number[]) => pad[c[0] + 1 + (c[2] + 1) * P + (c[1] + 1) * P * P];
  const { rgb, clear, kind } = palette;
  const solid = (c: number[]) => {
    const m = at(c);
    return m !== 0 && !clear[m];
  };

  const out: ChunkMesh = { positions: [], normals: [], colors: [], materials: [], indices: [], clearIndices: [], liquidIndices: [], glowIndices: [] };
  const mask = new Int32Array(CHUNK * CHUNK);
  const c = [0, 0, 0], q = [0, 0, 0];

  for (let d = 0; d < 3; d++) {
    const u = (d + 1) % 3, v = (d + 2) % 3;
    for (const s of [1, -1]) {
      for (let i = 0; i < CHUNK; i++) {
        // Which faces show in this slice, keyed by material + corner shading.
        for (let b = 0; b < CHUNK; b++) for (let a = 0; a < CHUNK; a++) {
          c[d] = i; c[u] = a; c[v] = b;
          const m = at(c);
          let key = 0;
          if (m) {
            c[d] = i + s;
            const n = at(c);
            if (n === 0 || (clear[n] && n !== m)) {
              key = m;
              for (let k = 0; k < 4; k++) {
                q[d] = i + s;
                q[u] = a + CORNERS[k][0]; q[v] = b;
                const s1 = solid(q) ? 1 : 0;
                q[u] = a; q[v] = b + CORNERS[k][1];
                const s2 = solid(q) ? 1 : 0;
                q[u] = a + CORNERS[k][0];
                const cn = solid(q) ? 1 : 0;
                const ao = s1 && s2 ? 0 : 3 - s1 - s2 - cn;
                key |= ao << (8 + k * 2);
              }
            }
          }
          mask[a + b * CHUNK] = key;
        }
        // Merge equal faces into rectangles.
        for (let b = 0; b < CHUNK; b++) for (let a = 0; a < CHUNK; ) {
          const key = mask[a + b * CHUNK];
          if (!key) { a++; continue; }
          let w = 1;
          while (a + w < CHUNK && mask[a + w + b * CHUNK] === key) w++;
          let h = 1;
          grow: while (b + h < CHUNK) {
            for (let k = 0; k < w; k++) if (mask[a + k + (b + h) * CHUNK] !== key) break grow;
            h++;
          }
          for (let hb = 0; hb < h; hb++) for (let k = 0; k < w; k++) mask[a + k + (b + hb) * CHUNK] = 0;
          emit(out, d, u, v, s, i, a, b, w, h, key, x0, y0, z0, rgb, kind);
          a += w;
        }
      }
    }
  }
  return out;
}

function emit(out: ChunkMesh, d: number, u: number, v: number, s: number, i: number, a: number, b: number, w: number, h: number, key: number, x0: number, y0: number, z0: number, rgb: Float32Array, kind: Uint8Array) {
  const m = key & 255;
  const ao = [0, 1, 2, 3].map((k) => (key >> (8 + k * 2)) & 3);
  const plane = i + (s > 0 ? 1 : 0);
  const uv = [[a, b], [a + w, b], [a + w, b + h], [a, b + h]];
  // Counter-clockwise seen from outside: a→b→c→d goes round +d; reverse it for faces looking down -d.
  const order = s > 0 ? [0, 1, 2, 3] : [0, 3, 2, 1];
  const base = out.positions.length / 3;
  const origin = [x0, y0, z0];
  const p = [0, 0, 0];
  const nrm = [0, 0, 0];
  nrm[d] = s;
  for (const k of order) {
    p[d] = plane; p[u] = uv[k][0]; p[v] = uv[k][1];
    out.positions.push((p[0] + origin[0]) * VOXEL, (p[1] + origin[1]) * VOXEL, (p[2] + origin[2]) * VOXEL);
    out.normals.push(nrm[0], nrm[1], nrm[2]);
    const f = AO[ao[k]];
    out.colors.push(rgb[m * 3] * f, rgb[m * 3 + 1] * f, rgb[m * 3 + 2] * f);
    out.materials.push(m);
  }
  const A = order.map((k) => ao[k]);
  const k = kind[m];
  const list = k === KIND.clear ? out.clearIndices : k === KIND.liquid ? out.liquidIndices : k === KIND.glow ? out.glowIndices : out.indices;
  // Split the rectangle along the diagonal that keeps the shading smooth.
  if (A[0] + A[2] >= A[1] + A[3]) list.push(base, base + 1, base + 2, base, base + 2, base + 3);
  else list.push(base + 1, base + 2, base + 3, base + 1, base + 3, base);
}

/** Faces of a loose list of voxels (no merging), for see-through previews of shapes and blueprints. */
export function meshVoxels(list: { x: number; y: number; z: number }[]): { positions: number[]; normals: number[]; indices: number[] } {
  const set = new Set(list.map((v) => `${v.x},${v.y},${v.z}`));
  const out = { positions: [] as number[], normals: [] as number[], indices: [] as number[] };
  const n = [0, 0, 0], p = [0, 0, 0];
  for (const vox of list) {
    const c = [vox.x, vox.y, vox.z];
    for (let d = 0; d < 3; d++) for (const s of [1, -1]) {
      n[0] = n[1] = n[2] = 0;
      n[d] = s;
      if (set.has(`${c[0] + n[0]},${c[1] + n[1]},${c[2] + n[2]}`)) continue;
      const u = (d + 1) % 3, v = (d + 2) % 3;
      const order = s > 0 ? [[0, 0], [1, 0], [1, 1], [0, 1]] : [[0, 0], [0, 1], [1, 1], [1, 0]];
      const base = out.positions.length / 3;
      for (const [a, b] of order) {
        p[d] = c[d] + (s > 0 ? 1 : 0); p[u] = c[u] + a; p[v] = c[v] + b;
        out.positions.push(p[0] * VOXEL, p[1] * VOXEL, p[2] * VOXEL);
        out.normals.push(n[0], n[1], n[2]);
      }
      out.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  return out;
}
