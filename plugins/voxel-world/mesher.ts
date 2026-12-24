/**
 * Voxel World's mesher: turns a chunk of tiny voxels into triangles.
 * - Only faces next to air (or see-through voxels) are drawn, also across chunk borders.
 * - Neighbouring faces of the same material and shading are merged into one bigger rectangle ("greedy meshing"),
 *   so a big flat field is a handful of triangles, not thousands.
 * - Each face corner is darkened by the voxels around it ("ambient occlusion"), which gives the soft shadows in
 *   corners and gaps that make voxel worlds look deep.
 * Positions are in metres from the world's origin.
 */
import { CHUNK as CHUNK_SIZE, COLORS, VOXEL as VOXEL_SIZE, MATERIALS, type VoxelGrid } from "./grid";

// local copies: read in the hottest loops
const CHUNK: number = CHUNK_SIZE;
const VOXEL: number = VOXEL_SIZE;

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
  /** Triangles of little plants (grass tufts, flowers) on top of grassy blocks: decoration, not solid. */
  plantIndices?: number[];
  /** Blocks drawn by a model of their own: [bx, by, bz, material, …] (voxel coordinates of each 1 m block's corner). */
  modelBlocks?: number[];
};

/** Plants on top of grassy blocks, by their material id in the mesh: tall grass and four flowers. */
export const PLANT = { grass: 240, red: 241, yellow: 242, blue: 243, white: 244, tall: 245, fern: 246, redMushroom: 247, brownMushroom: 248 } as const;
const PLANT_COLORS: Record<number, [number, number, number]> = {
  [PLANT.red]: [0.75, 0.06, 0.05],
  [PLANT.yellow]: [0.9, 0.7, 0.05],
  [PLANT.blue]: [0.15, 0.3, 0.85],
  [PLANT.white]: [0.85, 0.85, 0.8],
  [PLANT.redMushroom]: [0.78, 0.1, 0.08],
  [PLANT.brownMushroom]: [0.55, 0.38, 0.24],
};

/** How a material is drawn: 0 solid, 1 see-through (glass), 2 liquid (water), 3 glowing (fire), 4 by a model of its own (each 1 m block of it). */
export const KIND = { solid: 0, clear: 1, liquid: 2, glow: 3, model: 4 } as const;
/** plants[m]: how thickly little plants grow on top of material m (0–255; grass by default). */
export type Palette = { rgb: Float32Array; clear: Uint8Array; kind: Uint8Array; plants?: Uint8Array };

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
  const plants = new Uint8Array(256);
  plants[MATERIALS.grass] = 255;
  return { rgb, clear: c, kind, plants };
}

/** How bright a corner is with 0, 1, 2 or 3 open sides around it. */
const AO = [0.56, 0.73, 0.88, 1];
const P = CHUNK + 2;
const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

/** Where each axis steps in the padded copy: x by 1, y by a whole layer, z by a row. */
const STRIDE = [1, P * P, P];

/**
 * The chunk plus a one-voxel border from its neighbours. A neighbour is only read where this chunk has voxels
 * touching it (otherwise nothing there can show), so the empty sky above the land is never made just to look at it.
 */
function padded(g: VoxelGrid, cx: number, cy: number, cz: number, clear: Uint8Array): { pad: Uint8Array; any: boolean; buried: boolean } {
  const pad = new Uint8Array(P * P * P);
  const own = g.chunk(cx, cy, cz);
  const L = CHUNK - 1, A = CHUNK * CHUNK;
  let any = false, open = false;
  for (let y = 0; y < CHUNK; y++)
    for (let z = 0; z < CHUNK; z++) {
      const src = z * CHUNK + y * A, dst = 1 + (z + 1) * P + (y + 1) * P * P;
      for (let x = 0; x < CHUNK; x++) {
        const m = own[src + x];
        if (m) any = true;
        if (!m || clear[m]) open = true;
        pad[dst + x] = m;
      }
    }
  if (!any) return { pad, any, buried: false };
  // the voxels of `own` on the side(s) facing a neighbour: is any of them filled?
  const touches = (ox: number, oy: number, oz: number) => {
    const xs = ox ? [ox > 0 ? L : 0] : null, ys = oy ? [oy > 0 ? L : 0] : null, zs = oz ? [oz > 0 ? L : 0] : null;
    const X = xs ?? [...Array(CHUNK).keys()], Y = ys ?? [...Array(CHUNK).keys()], Z = zs ?? [...Array(CHUNK).keys()];
    for (const y of Y) for (const z of Z) for (const x of X) if (own[x + z * CHUNK + y * A]) return true;
    return false;
  };
  for (let oy = -1; oy <= 1; oy++)
    for (let oz = -1; oz <= 1; oz++)
      for (let ox = -1; ox <= 1; ox++) {
        if (!ox && !oy && !oz) continue;
        if (!touches(ox, oy, oz)) continue;
        const ny = cy + oy;
        const fill = ny < 0 ? MATERIALS.bedrock : ny >= g.chunksHigh ? 0 : -1;
        const nb = fill < 0 ? g.chunk(cx + ox, ny, cz + oz) : null;
        // the border cells this neighbour supplies (in padded coordinates 0..P-1)
        const r = (o: number) => (o < 0 ? [0, 0] : o > 0 ? [P - 1, P - 1] : [1, CHUNK]);
        const [x0, x1] = r(ox), [y0, y1] = r(oy), [z0, z1] = r(oz);
        for (let py = y0; py <= y1; py++)
          for (let pz = z0; pz <= z1; pz++)
            for (let px = x0; px <= x1; px++) {
              const lx = (px - 1 + CHUNK) % CHUNK, ly = (py - 1 + CHUNK) % CHUNK, lz = (pz - 1 + CHUNK) % CHUNK;
              pad[px + pz * P + py * P * P] = nb ? nb[lx + lz * CHUNK + ly * A] : fill;
            }
      }
  // Buried: every voxel inside and every voxel just across each side blocks the view, so no face can show.
  let buried = !open;
  if (buried) {
    for (let a = 1; a <= CHUNK && buried; a++)
      for (let b = 1; b <= CHUNK; b++) {
        const xs = pad[0 + a * P + b * P * P], xe = pad[P - 1 + a * P + b * P * P];
        const zs = pad[a + 0 * P + b * P * P], ze = pad[a + (P - 1) * P + b * P * P];
        const ys = pad[a + b * P], ye = pad[a + b * P + (P - 1) * P * P];
        if (!xs || clear[xs] || !xe || clear[xe] || !zs || clear[zs] || !ze || clear[ze] || !ys || clear[ys] || !ye || clear[ye]) {
          buried = false;
          break;
        }
      }
  }
  return { pad, any, buried };
}

export function meshChunk(g: VoxelGrid, cx: number, cy: number, cz: number, palette: Palette): ChunkMesh {
  const x0 = cx * CHUNK, y0 = cy * CHUNK, z0 = cz * CHUNK;
  const out: ChunkMesh = { positions: [], normals: [], colors: [], materials: [], indices: [], clearIndices: [], liquidIndices: [], glowIndices: [], plantIndices: [] };
  const { rgb, clear, kind } = palette;
  const { pad, any, buried } = padded(g, cx, cy, cz, clear);
  if (!any || buried) return out; // all air, or solid all through with nothing open around it
  // opaque[m]: blocks the view (so it hides faces and darkens corners)
  const opaque = new Uint8Array(256);
  for (let m = 1; m < 256; m++) opaque[m] = clear[m] ? 0 : 1;
  const mask = new Int32Array(CHUNK * CHUNK);

  for (let d = 0; d < 3; d++) {
    const u = (d + 1) % 3, v = (d + 2) % 3;
    const sd = STRIDE[d], su = STRIDE[u], sv = STRIDE[v];
    for (const s of [1, -1]) {
      const step = s * sd;
      for (let i = 0; i < CHUNK; i++) {
        // Which faces show in this slice, keyed by material + corner shading.
        let found = false;
        for (let b = 0; b < CHUNK; b++) {
          let o = (i + 1) * sd + 1 * su + (b + 1) * sv;
          for (let a = 0; a < CHUNK; a++, o += su) {
            const m = pad[o];
            let key = 0;
            if (m && kind[m] !== KIND.model) {
              const q = o + step; // the cell the face looks into
              const n = pad[q];
              if (n === 0 || (clear[n] && n !== m)) {
                key = m;
                for (let k = 0; k < 4; k++) {
                  const du = CORNERS[k][0] * su, dv = CORNERS[k][1] * sv;
                  const s1 = opaque[pad[q + du]], s2 = opaque[pad[q + dv]], cn = opaque[pad[q + du + dv]];
                  const ao = s1 && s2 ? 0 : 3 - s1 - s2 - cn;
                  key |= ao << (8 + k * 2);
                }
                found = true;
              }
            }
            mask[a + b * CHUNK] = key;
          }
        }
        if (!found) continue;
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
  if (palette.plants) plantsOn(out, pad, palette.plants, rgb, x0, y0, z0);
  modelBlocksIn(out, pad, kind, x0, y0, z0);
  return out;
}

const AO_K = [0, 1, 2, 3];
const ORDER_UP = [0, 1, 2, 3], ORDER_DOWN = [0, 3, 2, 1];
const P3 = [0, 0, 0];
function emit(out: ChunkMesh, d: number, u: number, v: number, s: number, i: number, a: number, b: number, w: number, h: number, key: number, x0: number, y0: number, z0: number, rgb: Float32Array, kind: Uint8Array) {
  const m = key & 255;
  const plane = i + (s > 0 ? 1 : 0);
  // Counter-clockwise seen from outside: a→b→c→d goes round +d; reverse it for faces looking down -d.
  const order = s > 0 ? ORDER_UP : ORDER_DOWN;
  const base = out.positions.length / 3;
  const nx = d === 0 ? s : 0, ny = d === 1 ? s : 0, nz = d === 2 ? s : 0;
  const r = rgb[m * 3], gg = rgb[m * 3 + 1], bb = rgb[m * 3 + 2];
  const pos = out.positions, nor = out.normals, col = out.colors, mat = out.materials;
  let A0 = 0, A1 = 0, A2 = 0, A3 = 0;
  for (let j = 0; j < 4; j++) {
    const k = order[j];
    const ao = (key >> (8 + AO_K[k] * 2)) & 3;
    if (j === 0) A0 = ao; else if (j === 1) A1 = ao; else if (j === 2) A2 = ao; else A3 = ao;
    P3[d] = plane;
    P3[u] = k === 1 || k === 2 ? a + w : a;
    P3[v] = k >= 2 ? b + h : b;
    pos.push((P3[0] + x0) * VOXEL, (P3[1] + y0) * VOXEL, (P3[2] + z0) * VOXEL);
    nor.push(nx, ny, nz);
    const f = AO[ao];
    col.push(r * f, gg * f, bb * f);
    mat.push(m);
  }
  const k = kind[m];
  const list = k === KIND.clear ? out.clearIndices : k === KIND.liquid ? out.liquidIndices : k === KIND.glow ? out.glowIndices : out.indices;
  // Split the rectangle along the diagonal that keeps the shading smooth.
  if (A0 + A2 >= A1 + A3) list.push(base, base + 1, base + 2, base, base + 2, base + 3);
  else list.push(base + 1, base + 2, base + 3, base + 1, base + 3, base);
}

/** Where the blocks drawn by a model of their own are (each whole 1 m block, at its corner voxel). */
function modelBlocksIn(out: ChunkMesh, pad: Uint8Array, kind: Uint8Array, x0: number, y0: number, z0: number): void {
  const PP = P * P;
  for (let y = 0; y < CHUNK; y++) {
    if (((y0 + y) % 4 + 4) % 4) continue;
    for (let z = 0; z < CHUNK; z++) {
      if (((z0 + z) % 4 + 4) % 4) continue;
      for (let x = 0; x < CHUNK; x++) {
        if (((x0 + x) % 4 + 4) % 4) continue;
        const m = pad[x + 1 + (z + 1) * P + (y + 1) * PP];
        if (m && kind[m] === KIND.model) (out.modelBlocks ??= []).push(x0 + x, y0 + y, z0 + z, m);
      }
    }
  }
}

/** A whole-number hash of a block column, 0–1 (the same for a world every time). */
function plantHash(x: number, z: number, s: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(z, 668265263) + Math.imul(s, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Little plants on top of grassy blocks (1 m = 4 voxels): two crossed planes each, drawn by the plant material. The
 * plane's "normal" carries where on the plant a corner is (across, up), since plants are lit from above anyway.
 */
function plantsOn(out: ChunkMesh, pad: Uint8Array, plants: Uint8Array, rgb: Float32Array, x0: number, y0: number, z0: number): void {
  const list = (out.plantIndices ??= []);
  const PP = P * P;
  for (let y = 0; y < CHUNK; y++) {
    if ((y0 + y) % 4 !== 3) continue; // the top voxel of a block
    for (let z = 0; z < CHUNK; z += 4)
      for (let x = 0; x < CHUNK; x += 4) {
        const bx = x0 + x, bz = z0 + z;
        if (((bx % 4) + 4) % 4 || ((bz % 4) + 4) % 4) continue;
        const m = pad[x + 1 + (z + 1) * P + (y + 1) * PP];
        const dense = plants[m];
        if (!dense) continue;
        // open sky just above (two voxels checked: a corner and the middle)
        if (pad[x + 1 + (z + 1) * P + (y + 2) * PP] || pad[x + 3 + (z + 3) * P + (y + 2) * PP]) continue;
        const r = plantHash(bx >> 2, bz >> 2, 7);
        if (r > 0.42 * (dense / 255)) continue;
        const f = plantHash(bx >> 2, bz >> 2, 8);
        // mostly grass; some of it tall, some ferns; flowers; now and then a mushroom
        const id =
          f < 0.6 ? PLANT.grass : f < 0.7 ? PLANT.tall : f < 0.77 ? PLANT.fern : f < 0.83 ? PLANT.red : f < 0.89 ? PLANT.yellow :
          f < 0.93 ? PLANT.blue : f < 0.97 ? PLANT.white : f < 0.985 ? PLANT.redMushroom : PLANT.brownMushroom;
        const grassy = id === PLANT.grass || id === PLANT.tall || id === PLANT.fern;
        const mushroom = id === PLANT.redMushroom || id === PLANT.brownMushroom;
        const tall =
          id === PLANT.grass ? 2.2 + plantHash(bx, bz, 9) * 1.6 : id === PLANT.tall ? 6.2 + plantHash(bx, bz, 9) * 1.4 :
          id === PLANT.fern ? 3.2 + plantHash(bx, bz, 9) * 0.8 : mushroom ? 1.7 : 2.6;
        const cx = bx + 2 + (plantHash(bx, bz, 10) - 0.5) * 1.2, cz = bz + 2 + (plantHash(bx, bz, 11) - 0.5) * 1.2, base = y0 + y + 1;
        const w = id === PLANT.tall ? 1.9 : id === PLANT.fern ? 2.0 : mushroom ? 1.0 : 1.5;
        const g = id === PLANT.fern ? 0.88 : 1.05; // ferns a little darker than the grass
        const col = grassy ? [rgb[m * 3] * g, rgb[m * 3 + 1] * g, rgb[m * 3 + 2] * g] : PLANT_COLORS[id];
        for (const [dx, dz] of [[1, 1], [1, -1]]) {
          const b = out.positions.length / 3;
          const corners: [number, number, number, number][] = [
            [-1, 0, 0, 0],
            [1, 0, 1, 0],
            [1, 1, 1, 1],
            [-1, 1, 0, 1],
          ];
          for (const [side, up, u, v] of corners) {
            out.positions.push((cx + side * w * dx * 0.7071) * VOXEL, (base + up * tall) * VOXEL, (cz + side * w * dz * 0.7071) * VOXEL);
            out.normals.push(u, v, 0);
            out.colors.push(col[0], col[1], col[2]);
            out.materials.push(id);
          }
          list.push(b, b + 1, b + 2, b, b + 2, b + 3);
        }
      }
  }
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

/** A chunk's triangles packed for the graphics card (and for sending between threads without copying). */
export type PackedMesh = {
  positions: Float32Array;
  normals: Float32Array;
  colors: Float32Array;
  materials: Float32Array;
  /** All triangles: solid, then see-through, then liquid, then glowing, then plants. */
  index: Uint32Array;
  /** How many indices each of those five parts has. */
  parts: [number, number, number, number, number];
  /** Blocks drawn by a model of their own: [bx, by, bz, material, …]. */
  blocks: Int32Array;
};

export function packMesh(m: ChunkMesh): PackedMesh {
  const parts = [m.indices, m.clearIndices, m.liquidIndices, m.glowIndices, m.plantIndices ?? []];
  const index = new Uint32Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    index.set(p, o);
    o += p.length;
  }
  return {
    positions: new Float32Array(m.positions),
    normals: new Float32Array(m.normals),
    colors: new Float32Array(m.colors),
    materials: new Float32Array(m.materials),
    index,
    parts: [m.indices.length, m.clearIndices.length, m.liquidIndices.length, m.glowIndices.length, (m.plantIndices ?? []).length],
    blocks: new Int32Array(m.modelBlocks ?? []),
  };
}

/** The buffers to hand over when sending a packed mesh to another thread. */
export function meshBuffers(m: PackedMesh): ArrayBuffer[] {
  return [m.positions.buffer, m.normals.buffer, m.colors.buffer, m.materials.buffer, m.index.buffer, m.blocks.buffer] as ArrayBuffer[];
}
