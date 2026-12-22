/**
 * Voxel World's data: a world of tiny voxels (0.25 m cubes, so a 1 m block is 4 × 4 × 4), like Lay of the Land.
 * Ground and buildings are made of the same voxels. Each voxel is one material id (0 = air).
 *
 * The world is kept in chunks of CHUNK³ voxels, made by the generator the first time they're needed.
 * Chunks you changed are kept and saved (run-length encoded); untouched far chunks are forgotten and made again.
 * Coordinates here are voxel coordinates: multiply by VOXEL for metres.
 */
import { Noise } from "@engine/runtime";

export const VOXEL = 0.25;
export const CHUNK = 32;
const AREA = CHUNK * CHUNK;
const VOLUME = AREA * CHUNK;

/** Material ids. 0 is air. Add your own with `addMaterial` on the world. */
export const MATERIALS: Record<string, number> = {
  air: 0, bedrock: 1, stone: 2, dirt: 3, grass: 4, sand: 5, sandstone: 6, snow: 7, wood: 8, leaves: 9,
  planks: 10, brick: 11, glass: 12, cobble: 13, gravel: 14, clay: 15, water: 16, fire: 17, coal_ore: 18, iron_ore: 19,
};
/** Colours of the materials (index = id). */
export const COLORS: string[] = [
  "#000000", "#2b2b30", "#7d7f86", "#7a5534", "#5f9e3c", "#dccb8e", "#c9a96b", "#f2f6fa", "#6b4a2b", "#3f7d31",
  "#b88a55", "#a8503d", "#bfe3f0", "#8a8c90", "#8f8a84", "#b3735a", "#2f6fc4", "#ff9a3c", "#5b5c63", "#a8836a",
];

/**
 * What it takes to dig each material in survival: the tool kind ("shovel", "pick", "axe" or "any") and the
 * tier (0 = by hand), and what it gives you (`drop`; "" gives nothing, missing gives the material itself).
 * Materials not listed (bedrock, water, fire) can't be dug. Change these to make your own progression.
 */
export const DIG: Record<string, { tool: string; tier: number; drop?: string }> = {
  grass: { tool: "shovel", tier: 0, drop: "dirt" },
  dirt: { tool: "shovel", tier: 0 },
  sand: { tool: "shovel", tier: 0 },
  gravel: { tool: "shovel", tier: 0 },
  snow: { tool: "shovel", tier: 0 },
  clay: { tool: "shovel", tier: 0 },
  leaves: { tool: "any", tier: 0 },
  wood: { tool: "axe", tier: 0 },
  planks: { tool: "axe", tier: 0 },
  glass: { tool: "pick", tier: 0, drop: "" },
  stone: { tool: "pick", tier: 1, drop: "cobble" },
  cobble: { tool: "pick", tier: 1 },
  sandstone: { tool: "pick", tier: 1 },
  brick: { tool: "pick", tier: 1 },
  coal_ore: { tool: "pick", tier: 1, drop: "coal" },
  iron_ore: { tool: "pick", tier: 2 },
};
/** Lakes fill low ground with water up to this height (voxels; 9.5 m). */
export const WATER_LEVEL = 38;

export function materialId(name: string | number): number {
  if (typeof name === "number") return name;
  const id = MATERIALS[name];
  if (id === undefined) throw new Error(`There's no material "${name}". Materials: ${Object.keys(MATERIALS).join(", ")}.`);
  return id;
}
export function materialName(id: number): string {
  if (!id) return "";
  for (const k in MATERIALS) if (MATERIALS[k] === id) return k;
  return String(id);
}

/** Fills one chunk: out[x + z*CHUNK + y*CHUNK*CHUNK] for local x, y, z. (cx, cy, cz) is the chunk. */
export type ChunkGenerator = (cx: number, cy: number, cz: number, out: Uint8Array) => void;
export type Voxel = { x: number; y: number; z: number };

export const chunkKey = (x: number, y: number, z: number) => `${Math.floor(x / CHUNK)},${Math.floor(y / CHUNK)},${Math.floor(z / CHUNK)}`;
const idx = (lx: number, ly: number, lz: number) => lx + lz * CHUNK + ly * AREA;
const mod = (v: number) => ((v % CHUNK) + CHUNK) % CHUNK;

export class VoxelGrid {
  generator: ChunkGenerator;
  /** World height in voxels (a whole number of chunks). Below 0 is solid bedrock, above is air. */
  readonly height: number;
  /** Voxels at or below this height can't be changed. */
  bedrockLevel: number;
  private chunks = new Map<string, Uint8Array>();
  private edited = new Set<string>();

  constructor(opts: { generator?: ChunkGenerator; height?: number; bedrockLevel?: number } = {}) {
    this.generator = opts.generator ?? flatGenerator(40);
    this.height = Math.max(1, Math.round((opts.height ?? 160) / CHUNK)) * CHUNK;
    this.bedrockLevel = opts.bedrockLevel ?? 1;
  }

  get chunksHigh(): number {
    return this.height / CHUNK;
  }

  /** The chunk's voxels (made now if needed). */
  chunk(cx: number, cy: number, cz: number): Uint8Array {
    const key = `${cx},${cy},${cz}`;
    let c = this.chunks.get(key);
    if (!c) {
      c = new Uint8Array(VOLUME);
      if (cy >= 0 && cy < this.chunksHigh) this.generator(cx, cy, cz, c);
      this.chunks.set(key, c);
    }
    return c;
  }

  get(x: number, y: number, z: number): number {
    if (y < 0) return MATERIALS.bedrock;
    if (y >= this.height) return 0;
    return this.chunk(Math.floor(x / CHUNK), Math.floor(y / CHUNK), Math.floor(z / CHUNK))[idx(mod(x), mod(y), mod(z))];
  }

  /** Change one voxel. Returns the chunks to redraw ([] if nothing changed or it isn't allowed). */
  set(x: number, y: number, z: number, material: number): string[] {
    if (!this.write(x, y, z, material)) return [];
    return [...this.around(x, y, z, new Set())];
  }

  /** Set every voxel in the list to one material (0 removes). Returns each chunk to redraw once. */
  apply(list: Iterable<Voxel>, material: number): string[] {
    const keys = new Set<string>();
    for (const v of list) if (this.write(v.x, v.y, v.z, material)) this.around(v.x, v.y, v.z, keys);
    return [...keys];
  }

  /** Can this voxel be changed? (Not bedrock, inside the world.) */
  canChange(x: number, y: number, z: number): boolean {
    return y > this.bedrockLevel && y < this.height && this.get(x, y, z) !== MATERIALS.bedrock;
  }

  private write(x: number, y: number, z: number, material: number): boolean {
    x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
    if (!this.canChange(x, y, z)) return false;
    const cx = Math.floor(x / CHUNK), cy = Math.floor(y / CHUNK), cz = Math.floor(z / CHUNK);
    const c = this.chunk(cx, cy, cz);
    const i = idx(mod(x), mod(y), mod(z));
    if (c[i] === material) return false;
    c[i] = material;
    this.edited.add(`${cx},${cy},${cz}`);
    return true;
  }

  /** The voxel's chunk, plus neighbours it touches (its faces and shading show in them). */
  private around(x: number, y: number, z: number, keys: Set<string>): Set<string> {
    x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
    const offs = (v: number) => (mod(v) === 0 ? [0, -1] : mod(v) === CHUNK - 1 ? [0, 1] : [0]);
    const cx = Math.floor(x / CHUNK), cy = Math.floor(y / CHUNK), cz = Math.floor(z / CHUNK);
    for (const dx of offs(x)) for (const dy of offs(y)) for (const dz of offs(z)) {
      const ny = cy + dy;
      if (ny >= 0 && ny < this.chunksHigh) keys.add(`${cx + dx},${ny},${cz + dz}`);
    }
    return keys;
  }

  /** The highest solid voxel in a column (-1 if none). */
  topAt(x: number, z: number): number {
    x = Math.floor(x); z = Math.floor(z);
    for (let cy = this.chunksHigh - 1; cy >= 0; cy--) {
      const c = this.chunk(Math.floor(x / CHUNK), cy, Math.floor(z / CHUNK));
      const lx = mod(x), lz = mod(z);
      for (let ly = CHUNK - 1; ly >= 0; ly--) if (c[idx(lx, ly, lz)]) return cy * CHUNK + ly;
    }
    return -1;
  }

  loadedChunks(): string[] {
    return [...this.chunks.keys()];
  }
  isEdited(key: string): boolean {
    return this.edited.has(key);
  }

  /** Forget chunks not in `keep` that were never changed (they'll be made again when needed). */
  unloadExcept(keep: Set<string>): void {
    for (const k of this.chunks.keys()) if (!keep.has(k) && !this.edited.has(k)) this.chunks.delete(k);
  }

  /** Everything changed, run-length encoded ([material, count, material, count…] per chunk). */
  save(): { version: 1; height: number; chunks: Record<string, number[]> } {
    const chunks: Record<string, number[]> = {};
    for (const k of this.edited) {
      const c = this.chunks.get(k)!;
      const runs: number[] = [];
      for (let i = 0; i < VOLUME; ) {
        let n = 1;
        while (i + n < VOLUME && c[i + n] === c[i]) n++;
        runs.push(c[i], n);
        i += n;
      }
      chunks[k] = runs;
    }
    return { version: 1, height: this.height, chunks };
  }

  load(data: { chunks?: Record<string, number[]> } | null | undefined): void {
    if (!data?.chunks) return;
    for (const [k, runs] of Object.entries(data.chunks)) {
      const c = new Uint8Array(VOLUME);
      let i = 0;
      for (let r = 0; r + 1 < runs.length; r += 2) {
        c.fill(runs[r], i, Math.min(VOLUME, i + runs[r + 1]));
        i += runs[r + 1];
      }
      this.chunks.set(k, c);
      this.edited.add(k);
    }
  }
}

/** Flat ground: grass on top (y = height - 1), dirt, stone, bedrock at the bottom. Good for tests and building. */
export function flatGenerator(height: number): ChunkGenerator {
  return (cx, cy, cz, out) => {
    for (let ly = 0; ly < CHUNK; ly++) {
      const y = cy * CHUNK + ly;
      const m = y <= 1 ? MATERIALS.bedrock : y >= height ? 0 : y === height - 1 ? MATERIALS.grass : y >= height - 12 ? MATERIALS.dirt : MATERIALS.stone;
      if (m) out.fill(m, ly * AREA, (ly + 1) * AREA);
    }
  };
}

const hash = (x: number, z: number, s: number) => {
  let h = (x * 374761393 + z * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** Biomes of the standard world. */
export const BIOMES = { plains: 0, forest: 1, desert: 2, mountains: 3 } as const;

/**
 * The standard world from a seed: rolling hills, forests with trees, deserts, snowy mountains, layers of
 * dirt and stone, caves, and bedrock at the bottom.
 */
/**
 * Extra things the standard world puts in, besides its own (read as chunks are made, so add them before the world
 * starts, or call `regenerate()`):
 * - ores: pockets of a material in the stone, between two heights (voxels), `rarity` 0–1 per 1 m pocket;
 * - rocks: big patches of another stone (granite, marble…) in the stone, `size` in metres, `amount` 0–1;
 * - trees: kinds of tree, each a wood and leaves, in some biomes; `weight` says how common it is.
 */
export type WorldExtras = {
  ores: { material: number; rarity: number; minY: number; maxY: number }[];
  rocks: { material: number; size: number; amount: number; minY: number; maxY: number }[];
  trees: { wood: number; leaves: number; biomes: number[]; weight: number; height?: number }[];
};
export const emptyExtras = (): WorldExtras => ({ ores: [], rocks: [], trees: [] });

export function standardGenerator(seed: string, worldHeight = 160, extras: WorldExtras = emptyExtras()): ChunkGenerator & { columnAt(x: number, z: number): { top: number; biome: number } } {
  const land = new Noise(seed + ":land");
  const hills = new Noise(seed + ":hills");
  const peaks = new Noise(seed + ":peaks");
  const climate = new Noise(seed + ":climate");
  const caves = new Noise(seed + ":caves");
  const water = new Noise(seed + ":water");
  const cache = new Map<number, { top: number; biome: number }>();

  const column = (x: number, z: number) => {
    const key = x * 73856093 ^ z * 19349663;
    const hit = cache.get(key);
    if (hit) return hit;
    const mx = x * VOXEL, mz = z * VOXEL; // metres
    let metres = 12 + land.fbm(mx / 160, mz / 160, { octaves: 3 }) * 6 + hills.fbm(mx / 35, mz / 35, { octaves: 3 }) * 2.5;
    const p = peaks.fbm(mx / 110, mz / 110, { octaves: 3 });
    const mountain = Math.max(0, p - 0.18) * 55;
    metres += mountain;
    const heat = climate.fbm(mx / 260 + 40, mz / 260, { octaves: 2 });
    const wet = climate.fbm(mx / 200 - 70, mz / 200 + 30, { octaves: 2 });
    // Lakes: some low basins. Rivers: winding valleys along the lines where a noise crosses zero.
    if (mountain < 3) {
      const basin = Math.max(0, water.fbm(mx / 90 + 300, mz / 90, { octaves: 2 }) - 0.22) * 28;
      metres -= basin;
      const rv = Math.abs(water.fbm(mx / 240, mz / 240 - 300, { octaves: 3 }));
      if (rv < 0.045) {
        const t = 1 - rv / 0.045;
        const k = t * t * (3 - 2 * t);
        metres = metres * (1 - k) + (WATER_LEVEL * VOXEL - 1.6) * k;
      }
    }
    const biome = mountain > 4 ? BIOMES.mountains : heat > 0.22 ? BIOMES.desert : wet > 0.08 ? BIOMES.forest : BIOMES.plains;
    const top = Math.max(12, Math.min(worldHeight - 24, Math.round(metres / VOXEL)));
    const c = { top, biome };
    if (cache.size > 200000) cache.clear();
    cache.set(key, c);
    return c;
  };

  const gen = ((cx, cy, cz, out) => {
    const x0 = cx * CHUNK, y0 = cy * CHUNK, z0 = cz * CHUNK;
    // Caves: 3D noise every 4 voxels, blended in between.
    const G = CHUNK / 4 + 1;
    const cave = new Float32Array(G * G * G);
    for (let gy = 0; gy < G; gy++) for (let gz = 0; gz < G; gz++) for (let gx = 0; gx < G; gx++)
      cave[gx + gz * G + gy * G * G] = caves.fbm3d(((x0 + gx * 4) * VOXEL) / 9, ((y0 + gy * 4) * VOXEL) / 5, ((z0 + gz * 4) * VOXEL) / 9, { octaves: 2 });
    const caveAt = (lx: number, ly: number, lz: number) => {
      const fx = lx / 4, fy = ly / 4, fz = lz / 4;
      const ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz);
      const tx = fx - ix, ty = fy - iy, tz = fz - iz;
      const s = (a: number, b: number, c: number) => cave[ix + a + (iz + c) * G + (iy + b) * G * G];
      const l = (a: number, b: number, t: number) => a + (b - a) * t;
      return l(l(l(s(0, 0, 0), s(1, 0, 0), tx), l(s(0, 0, 1), s(1, 0, 1), tx), tz), l(l(s(0, 1, 0), s(1, 1, 0), tx), l(s(0, 1, 1), s(1, 1, 1), tx), tz), ty);
    };

    for (let lz = 0; lz < CHUNK; lz++) for (let lx = 0; lx < CHUNK; lx++) {
      const x = x0 + lx, z = z0 + lz;
      const { top, biome } = column(x, z);
      if (y0 > Math.max(top, WATER_LEVEL)) continue;
      const beach = top <= WATER_LEVEL + 2 && biome !== BIOMES.mountains;
      for (let ly = 0; ly < CHUNK; ly++) {
        const y = y0 + ly;
        if (y > top) {
          if (y > WATER_LEVEL) break;
          out[idx(lx, ly, lz)] = MATERIALS.water; // a lake
          continue;
        }
        let m: number;
        const depth = top - y;
        if (y <= 1 || (y <= 3 && hash(x, z, y) < 0.5)) m = MATERIALS.bedrock;
        else if (depth > 10 && y > 5 && caveAt(lx, ly, lz) > 0.3) m = 0;
        else if (beach && depth < 6) m = top < WATER_LEVEL - 6 && depth < 2 ? (hash(x, z, 7) < 0.5 ? MATERIALS.clay : MATERIALS.gravel) : MATERIALS.sand;
        else if (biome === BIOMES.desert) m = depth < 8 ? MATERIALS.sand : depth < 20 ? MATERIALS.sandstone : MATERIALS.stone;
        else if (biome === BIOMES.mountains) m = top * VOXEL > 26 && depth < 2 ? MATERIALS.snow : depth < 3 && top * VOXEL <= 26 ? MATERIALS.grass : MATERIALS.stone;
        else m = depth === 0 ? MATERIALS.grass : depth < 12 ? MATERIALS.dirt : depth < 14 && hash(x, z, y) < 0.3 ? MATERIALS.gravel : MATERIALS.stone;
        if (m === MATERIALS.stone) {
          // Ore in pockets of about 1 m: coal anywhere in the stone, iron deeper down.
          const pocket = hash((x >> 2) * 31 + (y >> 2), (z >> 2) * 17 - (y >> 2), 11);
          if (pocket < 0.012 && hash(x * 3 + y, z * 5 - y, 12) > 0.35) m = MATERIALS.coal_ore;
          else if (pocket > 0.993 && y < 30 && hash(x * 7 - y, z * 3 + y, 13) > 0.4) m = MATERIALS.iron_ore;
          else {
            // other kinds of stone in big patches, then the game's own ores
            for (let r = 0; r < extras.rocks.length; r++) {
              const k = extras.rocks[r], c = Math.max(1, Math.round(k.size / VOXEL));
              if (y < k.minY || y > k.maxY) continue;
              if (hash(Math.floor(x / c) * 13 + r, Math.floor(z / c) * 7 - Math.floor(y / c) * 3, 40 + r) < k.amount * 0.35) {
                m = k.material;
                break;
              }
            }
            for (let o = 0; o < extras.ores.length; o++) {
              const k = extras.ores[o];
              if (y < k.minY || y > k.maxY) continue;
              const p = hash((x >> 2) * 29 + (y >> 2) * 5 + o * 101, (z >> 2) * 23 - (y >> 2), 60 + o);
              if (p < k.rarity * 0.05 && hash(x * 5 + y, z * 3 - y, 70 + o) > 0.35) {
                m = k.material;
                break;
              }
            }
          }
        }
        out[idx(lx, ly, lz)] = m;
      }
    }

    // Trees in forests (and a few on the plains): one may stand in each 6 m square, at a random spot in it.
    const CELL = 24, R = 10;
    for (let tz = Math.floor((z0 - R) / CELL); tz <= Math.floor((z0 + CHUNK + R) / CELL); tz++)
      for (let tx = Math.floor((x0 - R) / CELL); tx <= Math.floor((x0 + CHUNK + R) / CELL); tx++) {
        const bx = tx * CELL + 4 + Math.floor(hash(tx, tz, 1) * (CELL - 8));
        const bz = tz * CELL + 4 + Math.floor(hash(tx, tz, 2) * (CELL - 8));
        const col = column(bx, bz);
        const chance = col.top <= WATER_LEVEL + 2 ? 0 : col.biome === BIOMES.forest ? 0.75 : col.biome === BIOMES.plains ? 0.08 : 0;
        if (hash(tx, tz, 3) >= chance) continue;
        // which kind of tree: the game's own kinds for this biome, or the standard one
        const kinds = extras.trees.filter((k) => k.biomes.includes(col.biome));
        let wood = MATERIALS.wood, leaves = MATERIALS.leaves, tall = 0;
        if (kinds.length) {
          const total = kinds.reduce((n, k) => n + k.weight, 0);
          let pick = hash(tx, tz, 6) * total;
          for (const k of kinds) {
            pick -= k.weight;
            if (pick <= 0) {
              wood = k.wood;
              leaves = k.leaves;
              tall = k.height ?? 0;
              break;
            }
          }
        }
        const trunk = (tall ? Math.round(tall / VOXEL) - 4 : 14) + Math.floor(hash(tx, tz, 4) * 8);
        const base = col.top + 1;
        const leafY = base + trunk;
        const r = 6 + Math.floor(hash(tx, tz, 5) * 4);
        for (let ly = 0; ly < CHUNK; ly++) {
          const y = y0 + ly;
          if (y < base || y > leafY + r) continue;
          for (let lz = 0; lz < CHUNK; lz++) for (let lx = 0; lx < CHUNK; lx++) {
            const x = x0 + lx, z = z0 + lz;
            const i = idx(lx, ly, lz);
            if (y < leafY && x >= bx && x <= bx + 1 && z >= bz && z <= bz + 1) out[i] = wood;
            else if (!out[i]) {
              const dx = x - bx - 0.5, dy = (y - leafY) * 1.2, dz = z - bz - 0.5;
              if (dx * dx + dy * dy + dz * dz <= r * r && hash(x * 7 + y, z, 9) > 0.12) out[i] = leaves;
            }
          }
        }
      }
  }) as ChunkGenerator & { columnAt(x: number, z: number): { top: number; biome: number } };
  gen.columnAt = column;
  return gen;
}
