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
export const DIG: Record<string, { tool: string; tier: number; drop?: string; hardness?: number }> = {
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
/** How hard each material is to break (Minecraft-like; seconds by hand ≈ hardness × 1.5). Missing: by its tool. */
export const HARDNESS: Record<string, number> = {
  grass: 0.6, dirt: 0.5, sand: 0.5, gravel: 0.6, snow: 0.2, clay: 0.6, leaves: 0.2, wood: 2, planks: 2, glass: 0.3,
  stone: 1.5, cobble: 2, sandstone: 0.8, brick: 2, coal_ore: 3, iron_ore: 3,
};
/** A material's hardness: its own, else by the tool that digs it. */
export function hardnessOf(name: string): number {
  const own = DIG[name]?.hardness ?? HARDNESS[name];
  if (own !== undefined) return own;
  const tool = DIG[name]?.tool;
  return tool === "pick" ? 1.5 : tool === "axe" ? 2 : tool === "shovel" ? 0.6 : 0.5;
}

/** The sea's top voxel (voxels): water fills the standard world below 24 m. */
export const WATER_LEVEL = 24 * 4 - 1;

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

  /** Like `get`, but never makes a chunk: 0 where the chunk hasn't been made yet. */
  peek(x: number, y: number, z: number): number {
    if (y < 0 || y >= this.height) return 0;
    const c = this.chunks.get(`${Math.floor(x / CHUNK)},${Math.floor(y / CHUNK)},${Math.floor(z / CHUNK)}`);
    return c ? c[idx(mod(x), mod(y), mod(z))] : 0;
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

  /** Is the chunk made already (or changed)? */
  isMade(key: string): boolean {
    return this.chunks.has(key);
  }
  /** Take a chunk made elsewhere (by a background worker). Ignored if this chunk is made already. */
  adopt(key: string, voxels: Uint8Array): void {
    if (!this.chunks.has(key) && voxels.length === VOLUME) this.chunks.set(key, voxels);
  }
  /** Was this chunk, or any chunk touching it, changed? (Then only the main world knows how it looks.) */
  editedNear(cx: number, cy: number, cz: number): boolean {
    if (!this.edited.size) return false;
    for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) for (let x = -1; x <= 1; x++) if (this.edited.has(`${cx + x},${cy + y},${cz + z}`)) return true;
    return false;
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

export { BIOMES, SEA, type WorldExtras } from "./worldgen";
export { minecraftGenerator as standardGenerator } from "./worldgen";
export const emptyExtras = (): import("./worldgen").WorldExtras => ({ ores: [], rocks: [], trees: [], structures: [] });
