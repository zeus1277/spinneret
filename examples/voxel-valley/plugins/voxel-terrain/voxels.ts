/**
 * Voxel Terrain's data: smooth ground made of voxels. Every point of a 1-metre grid holds a density (above 0 =
 * solid ground, below 0 = air) and a material (grass, dirt, stone…). The surface is drawn where density
 * crosses 0, smoothed between the points ("surface nets"), so the ground is hills, slopes and caves, not cubes.
 * Placed blocks (for building) are whole 1-metre cubes kept separately.
 *
 * The world is kept in chunks of SIZE × SIZE × SIZE points, made by the generator when first needed. Changed
 * chunks are kept and saved; untouched far chunks are forgotten and made again later.
 */
import { Noise } from "@engine/runtime";

export const SIZE = 16;

/** Material ids. 0 is nothing. Add your own after these (see `colors` on VoxelData). */
export const MATERIALS = { air: 0, grass: 1, dirt: 2, stone: 3, sand: 4, bedrock: 5, wood: 6, snow: 7, planks: 8, brick: 9 } as const;

/** The colour each material is drawn with. */
export const DEFAULT_COLORS: Record<number, string> = {
  1: "#5fa64a",
  2: "#8a6240",
  3: "#8d8d96",
  4: "#dcc88f",
  5: "#2f2f36",
  6: "#a0743f",
  7: "#f2f4f7",
  8: "#c79a5a",
  9: "#b3523f",
};

export type Sample = { density: number; material: number };
export type Generator = (x: number, y: number, z: number) => Sample;
type Chunk = { density: Float32Array; material: Uint8Array; changed: boolean };
type V3 = { x: number; y: number; z: number };

export type SavedVoxels = {
  seed: string;
  chunks: Record<string, { density: number[]; material: number[] }>;
  blocks: [number, number, number, number][];
};

const idx = (i: number, j: number, k: number) => (k * SIZE + j) * SIZE + i;
const mod = (n: number) => ((n % SIZE) + SIZE) % SIZE;

export class VoxelData {
  readonly seed: string;
  generator: Generator = (_x, y) => ({ density: -y, material: MATERIALS.stone });
  /** Points at or below this height are bedrock: digging leaves them alone. */
  bedrockLevel = 1;
  colors: Record<number, string> = { ...DEFAULT_COLORS };
  private chunks = new Map<string, Chunk>();
  /** Placed blocks: "x,y,z" → material. */
  private blocks = new Map<string, number>();

  constructor(seed: string | number = "world") {
    this.seed = String(seed);
  }

  chunkKeyOf(x: number, y: number, z: number): string {
    return `${Math.floor(x / SIZE)},${Math.floor(y / SIZE)},${Math.floor(z / SIZE)}`;
  }

  private chunkAt(x: number, y: number, z: number): Chunk {
    const key = this.chunkKeyOf(x, y, z);
    let c = this.chunks.get(key);
    if (!c) {
      const [cx, cy, cz] = key.split(",").map(Number);
      const density = new Float32Array(SIZE * SIZE * SIZE);
      const material = new Uint8Array(SIZE * SIZE * SIZE);
      for (let k = 0; k < SIZE; k++)
        for (let j = 0; j < SIZE; j++)
          for (let i = 0; i < SIZE; i++) {
            const s = this.generator(cx * SIZE + i, cy * SIZE + j, cz * SIZE + k);
            density[idx(i, j, k)] = s.density;
            material[idx(i, j, k)] = s.material;
          }
      c = { density, material, changed: false };
      this.chunks.set(key, c);
    }
    return c;
  }

  density(x: number, y: number, z: number): number {
    return this.chunkAt(x, y, z).density[idx(mod(x), mod(y), mod(z))];
  }
  material(x: number, y: number, z: number): number {
    return this.chunkAt(x, y, z).material[idx(mod(x), mod(y), mod(z))];
  }
  private set(x: number, y: number, z: number, density: number, material?: number) {
    const c = this.chunkAt(x, y, z);
    const n = idx(mod(x), mod(y), mod(z));
    c.density[n] = density;
    if (material !== undefined) c.material[n] = material;
    c.changed = true;
  }

  /** The chunks whose meshes use a point: its own, and the ones just below it on each axis (they read one step past their edge). */
  private touched(out: Set<string>, x: number, y: number, z: number) {
    for (const dx of [0, -1, 1]) for (const dy of [0, -1, 1]) for (const dz of [0, -1, 1]) out.add(this.chunkKeyOf(x + dx, y + dy, z + dz));
  }

  private brush(c: V3, radius: number, fn: (x: number, y: number, z: number, strength: number) => void): string[] {
    const out = new Set<string>();
    const r = Math.max(0.5, radius);
    for (let x = Math.floor(c.x - r - 1); x <= Math.ceil(c.x + r + 1); x++)
      for (let y = Math.floor(c.y - r - 1); y <= Math.ceil(c.y + r + 1); y++)
        for (let z = Math.floor(c.z - r - 1); z <= Math.ceil(c.z + r + 1); z++) {
          const d = Math.hypot(x - c.x, y - c.y, z - c.z);
          if (d > r + 1) continue;
          if (y <= this.bedrockLevel) continue; // bedrock stays
          fn(x, y, z, Math.min(1, Math.max(0, r + 0.5 - d)));
          this.touched(out, x, y, z);
        }
    return [...out];
  }

  /** Dig a smooth round hole. Returns the chunks to redraw. */
  dig(center: V3, radius: number): string[] {
    return this.brush(center, radius, (x, y, z, s) => {
      if (s <= 0) return;
      this.set(x, y, z, Math.min(this.density(x, y, z), -s * 1.5 + (1 - s) * this.density(x, y, z)));
    });
  }

  /** Add smooth ground of a material. Returns the chunks to redraw. */
  fill(center: V3, radius: number, material: number): string[] {
    return this.brush(center, radius, (x, y, z, s) => {
      if (s <= 0) return;
      const was = this.density(x, y, z);
      const now = Math.max(was, s * 1.5 + (1 - s) * was);
      this.set(x, y, z, now, now > 0 && was <= 0 ? material : undefined);
    });
  }

  /** Paint the ground's material without changing its shape. */
  paint(center: V3, radius: number, material: number): string[] {
    return this.brush(center, radius, (x, y, z, s) => {
      if (s > 0.3 && this.density(x, y, z) > -1) this.set(x, y, z, this.density(x, y, z), material);
    });
  }

  blockAt(cell: V3): number {
    return this.blocks.get(`${Math.floor(cell.x)},${Math.floor(cell.y)},${Math.floor(cell.z)}`) ?? 0;
  }
  /** Put a block in an empty cell (not inside the ground). Returns the chunks to redraw ([] if it can't go there). */
  placeBlock(cell: V3, material: number): string[] {
    const x = Math.floor(cell.x), y = Math.floor(cell.y), z = Math.floor(cell.z);
    if (!material || this.blockAt({ x, y, z })) return [];
    // Inside the ground: the cell's middle is solid.
    let solid = 0;
    for (const [a, b, c] of [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 0], [1, 0, 1], [0, 1, 1], [1, 1, 1]]) if (this.density(x + a, y + b, z + c) > 0) solid++;
    if (solid >= 6) return [];
    this.blocks.set(`${x},${y},${z}`, material);
    this.chunkAt(x, y, z).changed = true;
    return this.blockChunks(x, y, z);
  }
  /** A block's chunk, and the chunks of blocks touching it (their hidden faces change). */
  blockChunks(x: number, y: number, z: number): string[] {
    const keys = new Set([this.chunkKeyOf(x, y, z)]);
    for (const [a, b, c] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]])
      if (this.blockAt({ x: x + a, y: y + b, z: z + c })) keys.add(this.chunkKeyOf(x + a, y + b, z + c));
    return [...keys];
  }
  /** Take a block away. Returns its material (0 if there was none). */
  removeBlock(cell: V3): number {
    const k = `${Math.floor(cell.x)},${Math.floor(cell.y)},${Math.floor(cell.z)}`;
    const m = this.blocks.get(k) ?? 0;
    if (m) {
      this.blocks.delete(k);
      this.chunkAt(cell.x, cell.y, cell.z).changed = true;
    }
    return m;
  }
  /** The blocks in one chunk. */
  blocksIn(key: string): [number, number, number, number][] {
    const out: [number, number, number, number][] = [];
    for (const [k, m] of this.blocks) {
      const [x, y, z] = k.split(",").map(Number);
      if (this.chunkKeyOf(x, y, z) === key) out.push([x, y, z, m]);
    }
    return out;
  }

  loadedChunks(): string[] {
    return [...this.chunks.keys()];
  }
  /** Forget unchanged chunks not in `keep`. */
  unloadExcept(keep: Set<string>): void {
    for (const [k, c] of this.chunks) if (!c.changed && !keep.has(k)) this.chunks.delete(k);
  }

  /** What changed, as plain data (densities rounded to save space). */
  save(): SavedVoxels {
    const chunks: SavedVoxels["chunks"] = {};
    for (const [k, c] of this.chunks)
      if (c.changed) chunks[k] = { density: Array.from(c.density, (d) => Math.round(d * 100) / 100), material: Array.from(c.material) };
    const blocks = [...this.blocks].map(([k, m]) => [...k.split(",").map(Number), m] as [number, number, number, number]);
    return { seed: this.seed, chunks, blocks };
  }
  load(data: SavedVoxels): void {
    for (const [k, c] of Object.entries(data.chunks ?? {}))
      this.chunks.set(k, { density: Float32Array.from(c.density), material: Uint8Array.from(c.material), changed: true });
    for (const [x, y, z, m] of data.blocks ?? []) this.blocks.set(`${x},${y},${z}`, m);
  }
}

export type ChunkMesh = { positions: number[]; normals: number[]; colors: number[]; indices: number[]; blockQuads: number };

const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255);

/**
 * The smooth surface of one chunk (plus its blocks), in world coordinates. Cells from -1 to SIZE-1 get a vertex
 * where the surface passes through them; each grid edge belongs to the chunk of its lower point, so neighbouring
 * chunks share the vertices along their border and meet without gaps.
 */
export function meshChunk(v: VoxelData, cx: number, cy: number, cz: number): ChunkMesh {
  const ox = cx * SIZE, oy = cy * SIZE, oz = cz * SIZE;
  const N = SIZE + 3; // points -1 … SIZE+1
  const d = new Float32Array(N * N * N);
  const P = (i: number, j: number, k: number) => ((k + 1) * N + (j + 1)) * N + (i + 1);
  let any = false, allSolid = true, allAir = true;
  for (let k = -1; k <= SIZE + 1; k++)
    for (let j = -1; j <= SIZE + 1; j++)
      for (let i = -1; i <= SIZE + 1; i++) {
        const val = v.density(ox + i, oy + j, oz + k);
        d[P(i, j, k)] = val;
        if (val > 0) allAir = false;
        else allSolid = false;
      }
  const out: ChunkMesh = { positions: [], normals: [], colors: [], indices: [], blockQuads: 0 };
  any = !allAir && !allSolid;
  const C = SIZE + 1; // cells -1 … SIZE-1
  const cellVert = new Int32Array(C * C * C).fill(-1);
  const CI = (i: number, j: number, k: number) => ((k + 1) * C + (j + 1)) * C + (i + 1);
  const color = (m: number) => hex(v.colors[m] ?? "#ff00ff");
  if (any) {
    const corners = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
    const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    for (let k = -1; k < SIZE; k++)
      for (let j = -1; j < SIZE; j++)
        for (let i = -1; i < SIZE; i++) {
          const vals = corners.map(([a, b, c]) => d[P(i + a, j + b, k + c)]);
          const solid = vals.filter((x) => x > 0).length;
          if (solid === 0 || solid === 8) continue;
          let sx = 0, sy = 0, sz = 0, n = 0;
          for (const [a, b] of edges) {
            const va = vals[a], vb = vals[b];
            if (va > 0 === vb > 0) continue;
            const t = va / (va - vb);
            sx += corners[a][0] + (corners[b][0] - corners[a][0]) * t;
            sy += corners[a][1] + (corners[b][1] - corners[a][1]) * t;
            sz += corners[a][2] + (corners[b][2] - corners[a][2]) * t;
            n++;
          }
          const px = i + sx / n, py = j + sy / n, pz = k + sz / n;
          // Normal: from the density's slope (solid → air).
          const g = (a: number, b: number, c: number) => d[P(Math.min(SIZE + 1, Math.max(-1, a)), Math.min(SIZE + 1, Math.max(-1, b)), Math.min(SIZE + 1, Math.max(-1, c)))];
          const ri = Math.round(px), rj = Math.round(py), rk = Math.round(pz);
          let nx = g(ri - 1, rj, rk) - g(ri + 1, rj, rk), ny = g(ri, rj - 1, rk) - g(ri, rj + 1, rk), nz = g(ri, rj, rk - 1) - g(ri, rj, rk + 1);
          const len = Math.hypot(nx, ny, nz) || 1;
          nx /= len;
          ny /= len;
          nz /= len;
          // Colour: the most solid corner's material.
          let best = 0;
          for (let c = 1; c < 8; c++) if (vals[c] > vals[best]) best = c;
          const m = v.material(ox + i + corners[best][0], oy + j + corners[best][1], oz + k + corners[best][2]);
          cellVert[CI(i, j, k)] = out.positions.length / 3;
          out.positions.push(ox + px, oy + py, oz + pz);
          out.normals.push(nx, ny, nz);
          out.colors.push(...color(m));
        }
    // Faces: one quad for every grid edge (owned by this chunk) the surface crosses.
    const quad = (a: number, b: number, c: number, e: number, flip: boolean) => {
      if (a < 0 || b < 0 || c < 0 || e < 0) return;
      if (flip) out.indices.push(a, b, c, b, e, c);
      else out.indices.push(a, c, b, b, c, e);
    };
    for (let k = 0; k < SIZE; k++)
      for (let j = 0; j < SIZE; j++)
        for (let i = 0; i < SIZE; i++) {
          const here = d[P(i, j, k)] > 0;
          // edge along x: to (i+1, j, k); the 4 cells around it share j-1..j, k-1..k
          if (here !== d[P(i + 1, j, k)] > 0) quad(cellVert[CI(i, j - 1, k - 1)], cellVert[CI(i, j, k - 1)], cellVert[CI(i, j - 1, k)], cellVert[CI(i, j, k)], here);
          if (here !== d[P(i, j + 1, k)] > 0) quad(cellVert[CI(i - 1, j, k - 1)], cellVert[CI(i - 1, j, k)], cellVert[CI(i, j, k - 1)], cellVert[CI(i, j, k)], here);
          if (here !== d[P(i, j, k + 1)] > 0) quad(cellVert[CI(i - 1, j - 1, k)], cellVert[CI(i, j - 1, k)], cellVert[CI(i - 1, j, k)], cellVert[CI(i, j, k)], here);
        }
  }
  // Blocks: cubes, skipping faces that touch another block.
  const FACES: [number[], number[][]][] = [
    [[1, 0, 0], [[1, 0, 0], [1, 1, 0], [1, 0, 1], [1, 1, 1]]],
    [[-1, 0, 0], [[0, 0, 1], [0, 1, 1], [0, 0, 0], [0, 1, 0]]],
    [[0, 1, 0], [[0, 1, 0], [0, 1, 1], [1, 1, 0], [1, 1, 1]]],
    [[0, -1, 0], [[0, 0, 1], [0, 0, 0], [1, 0, 1], [1, 0, 0]]],
    [[0, 0, 1], [[1, 0, 1], [1, 1, 1], [0, 0, 1], [0, 1, 1]]],
    [[0, 0, -1], [[0, 0, 0], [0, 1, 0], [1, 0, 0], [1, 1, 0]]],
  ];
  for (const [x, y, z, m] of v.blocksIn(`${cx},${cy},${cz}`)) {
    const [r, g, b] = color(m);
    for (const [[nx, ny, nz], quadPts] of FACES) {
      if (v.blockAt({ x: x + nx, y: y + ny, z: z + nz })) continue;
      const base = out.positions.length / 3;
      // a little darker on the sides and bottom, like light from above
      const shade = ny > 0 ? 1 : ny < 0 ? 0.6 : nx !== 0 ? 0.82 : 0.72;
      for (const [a, b2, c] of quadPts) {
        out.positions.push(x + a, y + b2, z + c);
        out.normals.push(nx, ny, nz);
        out.colors.push(r * shade, g * shade, b * shade);
      }
      out.indices.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
      out.blockQuads++;
    }
  }
  return out;
}

/**
 * The standard world for a seed: rolling hills (grass on dirt on stone, sand low down, snow up high), caves
 * underground, and bedrock at the bottom.
 */
export function standardGenerator(seed: string): Generator {
  const land = new Noise(seed + ":land");
  const caves = new Noise(seed + ":caves");
  return (x, y, z) => {
    if (y <= 1) return { density: 1, material: MATERIALS.bedrock };
    const h = 20 + land.fbm(x / 70, z / 70, { octaves: 4 }) * 12 + land.get(x / 18 + 100, z / 18) * 2;
    let density = Math.max(-1, Math.min(1, h - y));
    const depth = h - y;
    if (depth > 3 && y > 2 && caves.fbm3d(x / 16, y / 10, z / 16, { octaves: 2 }) > 0.32) density = -1; // a cave
    const material = depth < 1.2 ? (h < 15 ? MATERIALS.sand : h > 29 ? MATERIALS.snow : MATERIALS.grass) : depth < 4 ? MATERIALS.dirt : MATERIALS.stone;
    return { density, material };
  };
}
