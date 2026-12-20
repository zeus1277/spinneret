/**
 * Block World's data: an endless grid of cells on stacked levels (0 = the surface, 1 = one level down, …).
 * Each cell has a floor (grass, water, stone floor…) and maybe a block standing on it (stone, a tree, a torch).
 * The world is kept in chunks of CHUNK × CHUNK cells per level, made by the generator the first time they're
 * needed. Chunks you changed are kept (and saved); untouched ones can be forgotten and made again later.
 * Nothing here draws: the BlockWorld node does that.
 */

import { Noise } from "@engine/runtime";

export const CHUNK = 16;

export type BlockDef = {
  id: string;
  /** Which tile of the tileset draws it. */
  tile: number;
  /** "block" stands on a floor and blocks the way; "floor" is the ground itself. */
  layer: "block" | "floor";
  /** Hits needed to break it (with power 1). */
  hardness: number;
  /** The item you get for breaking it (null = nothing). */
  drop: string | null;
  /** For floors: can you stand on it (water can't be). */
  walkable: boolean;
  /** A light this block gives, in pixels (0 = none): torches. */
  light: number;
};

export type Cell = { floor: string | null; block: string | null };
export type Generator = (x: number, y: number, level: number) => Cell;

type Chunk = { floor: Int16Array; block: Int16Array; changed: boolean };

export type SavedWorld = { seed: string; palette: string[]; chunks: Record<string, { floor: number[]; block: number[] }> };

/** Same numbers for the same cell and seed, without keeping anything. 0 … 1. */
export function cellRandom(seed: string, x: number, y: number, level: number, salt = 0): number {
  let h = 2166136261 ^ salt;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (x | 0), 0x27d4eb2d);
  h = Math.imul(h ^ (y | 0), 0x165667b1);
  h = Math.imul(h ^ (level | 0), 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

export class BlockData {
  readonly seed: string;
  /** Makes the cells of a new chunk. Replace it to make your own kind of world. */
  generator: Generator = () => ({ floor: null, block: null });
  private defs = new Map<string, BlockDef>();
  private ids: string[] = [];
  private index = new Map<string, number>();
  private chunks = new Map<string, Chunk>();
  private damage = new Map<string, number>();

  constructor(seed: string | number = "world") {
    this.seed = String(seed);
  }

  defineBlock(def: { id: string; tile: number; layer?: "block" | "floor"; hardness?: number; drop?: string | null; walkable?: boolean; light?: number }): BlockDef {
    const d: BlockDef = {
      id: def.id,
      tile: def.tile,
      layer: def.layer ?? "block",
      hardness: Math.max(0, def.hardness ?? 1),
      drop: def.drop === undefined ? (def.layer === "floor" ? null : def.id) : def.drop,
      walkable: def.walkable ?? true,
      light: Math.max(0, def.light ?? 0),
    };
    this.defs.set(d.id, d);
    if (!this.index.has(d.id)) {
      this.index.set(d.id, this.ids.length);
      this.ids.push(d.id);
    }
    return d;
  }
  block(id: string): BlockDef | null {
    return this.defs.get(id) ?? null;
  }
  allBlocks(): BlockDef[] {
    return [...this.defs.values()];
  }

  chunkKeyOf(x: number, y: number, level: number): string {
    return `${Math.floor(x / CHUNK)},${Math.floor(y / CHUNK)},${level}`;
  }

  private chunkAt(x: number, y: number, level: number): Chunk {
    const key = this.chunkKeyOf(x, y, level);
    let c = this.chunks.get(key);
    if (!c) {
      c = this.makeChunk(Math.floor(x / CHUNK), Math.floor(y / CHUNK), level);
      this.chunks.set(key, c);
    }
    return c;
  }

  private makeChunk(cx: number, cy: number, level: number): Chunk {
    const floor = new Int16Array(CHUNK * CHUNK).fill(-1);
    const block = new Int16Array(CHUNK * CHUNK).fill(-1);
    for (let j = 0; j < CHUNK; j++)
      for (let i = 0; i < CHUNK; i++) {
        const cell = this.generator(cx * CHUNK + i, cy * CHUNK + j, level);
        floor[j * CHUNK + i] = cell.floor != null ? (this.index.get(cell.floor) ?? -1) : -1;
        block[j * CHUNK + i] = cell.block != null ? (this.index.get(cell.block) ?? -1) : -1;
      }
    return { floor, block, changed: false };
  }

  private slot(x: number, y: number): number {
    const i = ((x % CHUNK) + CHUNK) % CHUNK;
    const j = ((y % CHUNK) + CHUNK) % CHUNK;
    return j * CHUNK + i;
  }

  getFloor(x: number, y: number, level: number): string | null {
    const v = this.chunkAt(x, y, level).floor[this.slot(x, y)];
    return v >= 0 ? this.ids[v] : null;
  }
  getBlock(x: number, y: number, level: number): string | null {
    const v = this.chunkAt(x, y, level).block[this.slot(x, y)];
    return v >= 0 ? this.ids[v] : null;
  }
  setFloor(x: number, y: number, level: number, id: string | null): void {
    const c = this.chunkAt(x, y, level);
    c.floor[this.slot(x, y)] = id == null ? -1 : (this.index.get(id) ?? -1);
    c.changed = true;
  }
  setBlock(x: number, y: number, level: number, id: string | null): void {
    const c = this.chunkAt(x, y, level);
    c.block[this.slot(x, y)] = id == null ? -1 : (this.index.get(id) ?? -1);
    c.changed = true;
    this.damage.delete(`${x},${y},${level}`);
  }

  /** Can something stand here: a walkable floor and no block. */
  isOpen(x: number, y: number, level: number): boolean {
    const f = this.getFloor(x, y, level);
    return !!f && (this.defs.get(f)?.walkable ?? false) && !this.getBlock(x, y, level);
  }

  /**
   * Hit the block in a cell. Once its hits reach its hardness it breaks: returns the item it drops (or the
   * block's id when it drops nothing, "" for nothing at all). null while it holds.
   */
  hit(x: number, y: number, level: number, power = 1): string | null {
    const id = this.getBlock(x, y, level);
    if (!id) return null;
    const def = this.defs.get(id)!;
    const key = `${x},${y},${level}`;
    const done = (this.damage.get(key) ?? 0) + Math.max(0, power);
    if (done < def.hardness) {
      this.damage.set(key, done);
      return null;
    }
    this.setBlock(x, y, level, null);
    return def.drop ?? "";
  }

  /** How broken a block is, 0 … 1 (for cracks). */
  damageAt(x: number, y: number, level: number): number {
    const id = this.getBlock(x, y, level);
    const def = id ? this.defs.get(id) : null;
    return def && def.hardness > 0 ? Math.min(1, (this.damage.get(`${x},${y},${level}`) ?? 0) / def.hardness) : 0;
  }

  /** Put a block on an open cell. */
  place(x: number, y: number, level: number, id: string): boolean {
    const def = this.defs.get(id);
    if (!def || def.layer !== "block" || !this.isOpen(x, y, level)) return false;
    this.setBlock(x, y, level, id);
    return true;
  }

  /** Open a hole down to the next level: a "hole" floor here, an emptied cell with a "ladder" below. */
  digDown(x: number, y: number, level: number): boolean {
    if (!this.isOpen(x, y, level) || !this.defs.has("hole") || !this.defs.has("ladder")) return false;
    this.setFloor(x, y, level, "hole");
    this.setBlock(x, y, level + 1, null);
    this.setFloor(x, y, level + 1, "ladder");
    return true;
  }

  /** The lights placed in one chunk (torches): cell and range. */
  lightsIn(key: string): { x: number; y: number; range: number }[] {
    const c = this.chunks.get(key);
    if (!c) return [];
    const [cx, cy] = key.split(",").map(Number);
    const out: { x: number; y: number; range: number }[] = [];
    for (let s = 0; s < c.block.length; s++) {
      const v = c.block[s];
      const light = v >= 0 ? (this.defs.get(this.ids[v])?.light ?? 0) : 0;
      if (light > 0) out.push({ x: cx * CHUNK + (s % CHUNK), y: cy * CHUNK + Math.floor(s / CHUNK), range: light });
    }
    return out;
  }

  /** Every cell of a chunk (for drawing it). */
  chunkCells(key: string): { x: number; y: number; floor: BlockDef | null; block: BlockDef | null }[] {
    const [cx, cy, level] = key.split(",").map(Number);
    const c = this.chunkAt(cx * CHUNK, cy * CHUNK, level);
    const out = [];
    for (let s = 0; s < c.block.length; s++) {
      const f = c.floor[s], b = c.block[s];
      out.push({
        x: cx * CHUNK + (s % CHUNK),
        y: cy * CHUNK + Math.floor(s / CHUNK),
        floor: f >= 0 ? (this.defs.get(this.ids[f]) ?? null) : null,
        block: b >= 0 ? (this.defs.get(this.ids[b]) ?? null) : null,
      });
    }
    return out;
  }

  loadedChunks(): string[] {
    return [...this.chunks.keys()];
  }

  /** Forget unchanged chunks that aren't in `keep` (they're made again from the seed when needed). */
  unloadExcept(keep: Set<string>): void {
    for (const [key, c] of this.chunks) if (!c.changed && !keep.has(key)) this.chunks.delete(key);
  }

  /** The changed chunks as plain data (for SaveData). */
  save(): SavedWorld {
    const chunks: SavedWorld["chunks"] = {};
    for (const [key, c] of this.chunks) if (c.changed) chunks[key] = { floor: [...c.floor], block: [...c.block] };
    return { seed: this.seed, palette: [...this.ids], chunks };
  }

  /** Put back changes saved with save(). Blocks are matched by id, so adding new block types later is fine. */
  load(data: SavedWorld): void {
    const map = (data.palette ?? []).map((id) => this.index.get(id) ?? -1);
    for (const [key, c] of Object.entries(data.chunks ?? {})) {
      const conv = (arr: number[]) => Int16Array.from(arr, (v) => (v >= 0 ? (map[v] ?? -1) : -1));
      this.chunks.set(key, { floor: conv(c.floor), block: conv(c.block), changed: true });
    }
  }
}

/** Tile numbers in the plugin's blocks.png. */
export const TILES = { grass: 0, sand: 1, water: 2, stone_floor: 3, dirt_floor: 4, hole: 5, ladder: 6, stone: 8, dirt: 9, coal_ore: 10, iron_ore: 11, tree: 12, torch: 13, wood_wall: 14, boulder: 15 };

/**
 * The standard blocks and world: grass, sand and water with trees and boulders on top; dirt, stone, caves,
 * coal and iron below. Every level down is a little harder.
 */
export function useDefaultBlocks(w: BlockData): void {
  const T = TILES;
  w.defineBlock({ id: "grass", tile: T.grass, layer: "floor" });
  w.defineBlock({ id: "sand", tile: T.sand, layer: "floor" });
  w.defineBlock({ id: "water", tile: T.water, layer: "floor", walkable: false });
  w.defineBlock({ id: "stone_floor", tile: T.stone_floor, layer: "floor" });
  w.defineBlock({ id: "dirt_floor", tile: T.dirt_floor, layer: "floor" });
  w.defineBlock({ id: "hole", tile: T.hole, layer: "floor" });
  w.defineBlock({ id: "ladder", tile: T.ladder, layer: "floor" });
  w.defineBlock({ id: "stone", tile: T.stone, hardness: 3 });
  w.defineBlock({ id: "dirt", tile: T.dirt, hardness: 2 });
  w.defineBlock({ id: "coal_ore", tile: T.coal_ore, hardness: 3, drop: "coal" });
  w.defineBlock({ id: "iron_ore", tile: T.iron_ore, hardness: 4, drop: "iron_ore" });
  w.defineBlock({ id: "tree", tile: T.tree, hardness: 2, drop: "wood" });
  w.defineBlock({ id: "boulder", tile: T.boulder, hardness: 3, drop: "stone" });
  w.defineBlock({ id: "torch", tile: T.torch, hardness: 1, light: 100 });
  w.defineBlock({ id: "wood_wall", tile: T.wood_wall, hardness: 2 });
  w.generator = defaultGenerator(w.seed);
}

/** The standard world's generator for a seed. */
export function defaultGenerator(seed: string): Generator {
  const land = new Noise(seed + ":land");
  const caves = new Noise(seed + ":caves");
  return (x, y, level) => {
    const r = cellRandom(seed, x, y, level);
    if (level === 0) {
      const h = land.fbm(x / 28, y / 28, { octaves: 4 });
      if (h < -0.22) return { floor: "water", block: null };
      if (h < -0.12) return { floor: "sand", block: null };
      if (h > -0.05 && r < 0.07) return { floor: "grass", block: "tree" };
      if (r > 0.985) return { floor: "grass", block: "boulder" };
      return { floor: "grass", block: null };
    }
    const floor = level === 1 ? "dirt_floor" : "stone_floor";
    if (caves.fbm(x / 9 + level * 31.7, y / 9, { octaves: 3 }) > 0.3) return { floor, block: null };
    const ore = cellRandom(seed, x, y, level, 7);
    if (level >= 2 && ore < 0.025) return { floor, block: "iron_ore" };
    if (ore > 0.96) return { floor, block: "coal_ore" };
    return { floor, block: level === 1 && r < 0.6 ? "dirt" : "stone" };
  };
}
