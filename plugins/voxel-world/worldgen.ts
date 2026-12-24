/**
 * The standard world, made like Minecraft's: continents and oceans with beaches, plains and hills, steep
 * mountains with snowy peaks, winding rivers, about a dozen biomes, big open caves and long tunnels, ores at
 * their own depths, and trees of many kinds. Everything sits on the 1 m block grid (4 × 4 × 4 voxels), so
 * blocks look whole; you can still dig and build voxel by voxel.
 *
 * The same seed always makes the same world. Heights here are in blocks (1 m) unless they say voxels.
 */
import { Noise } from "@engine/runtime";
import { CHUNK, MATERIALS, type ChunkGenerator } from "./grid";
import { treeShape, TREE_REACH, TREE_SHAPES, TREE_TOP, type TreeShape } from "./trees";
import { planRegion, REGION, type Design, type Plan, type StructureRule } from "./structures";

/** One block is this many voxels across. */
export const B = 4;
/** Sea level, in blocks (metres): water fills everything below it. */
export const SEA = 24;

/** The biomes (their numbers are what `addTree` biome names turn into). */
export const BIOMES = {
  plains: 0,
  forest: 1,
  desert: 2,
  mountains: 3,
  ocean: 4,
  beach: 5,
  river: 6,
  birch_forest: 7,
  dark_forest: 8,
  taiga: 9,
  snowy_plains: 10,
  savanna: 11,
  jungle: 12,
  swamp: 13,
  snowy_peaks: 14,
} as const;

/** Extra things the game puts in the world (see WorldExtras in grid.ts). */
export type WorldExtras = {
  ores: { material: number; rarity: number; minY: number; maxY: number }[];
  rocks: { material: number; size: number; amount: number; minY: number; maxY: number }[];
  trees: { wood: number; leaves: number; biomes: number[]; weight: number; height?: number; shape?: TreeShape }[];
  /** Villages, windmills, towers, wells, ruins and dungeons the game wants (none unless it asks). */
  structures?: StructureRule[];
  /** The game's own building designs: village houses ("village") and buildings on their own ("alone"). */
  buildings?: Design[];
  /** How the world is shaped (from the player's new-world settings). */
  settings?: WorldSettings;
};

/**
 * New-world settings. Amounts are multipliers (1 = normal, 0 = none).
 * - type: "standard", or "amplified" (much taller mountains and hills; give the world more height).
 * - biomeSize: how big biomes are (0.25–4).
 * - caves, ores, trees, structures: how many (caves 0–2, ores 0–3, trees 0–3, structures 0–3).
 */
export type WorldSettings = { type?: "standard" | "amplified"; biomeSize?: number; caves?: number; ores?: number; trees?: number; structures?: number };
const clampTo = (v: number | undefined, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);

const hash = (x: number, z: number, s: number) => {
  let h = (x * 374761393 + z * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const hash3 = (x: number, y: number, z: number, s: number) => hash(x * 73 + y * 7919, z * 31 - y * 4421, s);
const smooth = (a: number, b: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Piecewise-linear map through (x, y) points: how "continentalness" becomes the height of the land. */
function spline(points: [number, number][], v: number) {
  if (v <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i];
    if (v <= x1) {
      const [x0, y0] = points[i - 1];
      return lerp(y0, y1, (v - x0) / (x1 - x0));
    }
  }
  return points[points.length - 1][1];
}

/** Ocean floor → coast → lowland → inland, by continentalness (about -1 to 1). In blocks. */
const CONTINENT: [number, number][] = [
  [-0.6, 7],
  [-0.32, 11],
  [-0.16, 17],
  [-0.07, 22],
  [-0.025, 24.5],
  [0.03, 26],
  [0.25, 29],
  [0.6, 36],
];

export interface Column {
  /** The top block's height (blocks). */
  height: number;
  /** The top voxel (voxels): what `columnAt` reports as `top`. */
  top: number;
  biome: number;
  /** True for river beds. */
  river: boolean;
}

/** Built-in tree kinds per biome, when the game hasn't given its own. */
const DEFAULT_TREES: Record<number, { shape: TreeShape; weight: number }[]> = {
  [BIOMES.plains]: [{ shape: "oak", weight: 1 }],
  [BIOMES.forest]: [{ shape: "oak", weight: 4 }, { shape: "big_oak", weight: 1 }],
  [BIOMES.birch_forest]: [{ shape: "birch", weight: 1 }],
  [BIOMES.dark_forest]: [{ shape: "dark_oak", weight: 3 }, { shape: "oak", weight: 1 }],
  [BIOMES.taiga]: [{ shape: "spruce", weight: 3 }, { shape: "tall_spruce", weight: 1 }],
  [BIOMES.snowy_plains]: [{ shape: "spruce", weight: 1 }],
  [BIOMES.savanna]: [{ shape: "acacia", weight: 3 }, { shape: "oak", weight: 1 }],
  [BIOMES.jungle]: [{ shape: "jungle", weight: 1 }, { shape: "jungle_bush", weight: 2 }, { shape: "oak", weight: 1 }],
  [BIOMES.swamp]: [{ shape: "swamp_oak", weight: 1 }],
  [BIOMES.mountains]: [{ shape: "spruce", weight: 1 }],
};
/** How likely a tree is in each tree spot (one spot per CELL × CELL blocks). */
const TREE_CHANCE: Record<number, number> = {
  [BIOMES.plains]: 0.04,
  [BIOMES.forest]: 0.55,
  [BIOMES.birch_forest]: 0.55,
  [BIOMES.dark_forest]: 0.85,
  [BIOMES.taiga]: 0.45,
  [BIOMES.snowy_plains]: 0.04,
  [BIOMES.savanna]: 0.06,
  [BIOMES.jungle]: 0.9,
  [BIOMES.swamp]: 0.22,
  [BIOMES.mountains]: 0.05,
};
const CELL = 5; // blocks between tree spots

export function minecraftGenerator(
  seed: string,
  worldHeight = 384,
  extras: WorldExtras = { ores: [], rocks: [], trees: [] },
): ChunkGenerator & { columnAt(x: number, z: number): { top: number; biome: number } } & { structuresNear(bx: number, bz: number, blocks: number): Plan[] } {
  const n = (k: string) => new Noise(`${seed}:${k}`);
  const cont = n("continents"), ero = n("erosion"), ridge = n("ridges"), detail = n("detail");
  const temp = n("temperature"), humid = n("humidity"), riv = n("rivers"), riv2 = n("rivers2");
  const cheese = n("cheese"), spagA = n("spagA"), spagB = n("spagB");
  const maxBlocks = Math.floor(worldHeight / B) - 6;
  const set = extras.settings ?? {};
  const amplified = set.type === "amplified";
  const biomeSize = clampTo(set.biomeSize, 0.25, 4, 1);
  const caveAmount = clampTo(set.caves, 0, 2, 1);
  const oreAmount = clampTo(set.ores, 0, 3, 1);
  const treeAmount = clampTo(set.trees, 0, 3, 1);
  const structureAmount = clampTo(set.structures, 0, 3, 1);
  const landScale = Math.sqrt(biomeSize); // bigger biomes also mean somewhat bigger continents

  const cache = new Map<number, Column>();
  /** Everything about one 1 m column of the world (bx, bz in blocks). */
  const column = (bx: number, bz: number): Column => {
    const key = (bx + 1048576) * 2097152 + (bz + 1048576); // exact (no clashes) for ±1,000 km
    const hit = cache.get(key);
    if (hit) return hit;
    const c = cont.fbm(bx / (900 * landScale), bz / (900 * landScale), { octaves: 5 }) * 1.6 + 0.1;
    const e = ero.fbm(bx / 420 + 50, bz / 420, { octaves: 3 }) * 1.8;
    const r = 1 - Math.abs(ridge.fbm(bx / 200, bz / 200 - 80, { octaves: 4 }) * 2);
    let h = spline(CONTINENT, c);
    const inland = smooth(-0.04, 0.2, c);
    // Mountains: where the land is far inland and erosion is low, ridged peaks rise.
    const mountain = inland * smooth(0.15, -0.55, e) * Math.pow(Math.max(0, r), 1.7);
    h += mountain * (amplified ? 110 : 58);
    // Hills and bumps everywhere on land (gentler on low, eroded ground).
    h += detail.fbm(bx / 48, bz / 48, { octaves: 3 }) * (2 + 5 * inland * smooth(0.6, -0.2, e)) * (amplified ? 3 : 1);
    // Rivers wind along the lines where a noise crosses zero, carving down to just below the sea.
    const rv = Math.abs(riv.fbm(bx / 520, bz / 520, { octaves: 3 }) + riv2.fbm(bx / 130, bz / 130, { octaves: 2 }) * 0.06);
    const width = 0.012 + 0.006 * smooth(0, 0.4, c);
    let river = false;
    if (h > SEA - 1 && rv < width * 2.2 && mountain < 0.55) {
      const k = 1 - smooth(width * 0.55, width * 2.2, rv);
      const bed = SEA - 2 - 2 * (1 - rv / width);
      h = lerp(h, Math.min(h, bed), k);
      river = rv < width;
    }
    const height = Math.max(2, Math.min(maxBlocks, Math.floor(h)));

    // Climate: temperature falls with height, as on a real mountain.
    const t = temp.fbm(bx / (700 * biomeSize) + 200, bz / (700 * biomeSize), { octaves: 3 }) * 1.7 - Math.max(0, height - SEA - 12) / (amplified ? 140 : 70);
    const w = humid.fbm(bx / (600 * biomeSize) - 300, bz / (600 * biomeSize) + 100, { octaves: 3 }) * 1.7;
    let biome: number;
    if (height < SEA - 1 && !river) biome = BIOMES.ocean;
    else if (river) biome = BIOMES.river;
    else if (height <= SEA + 1 && c < -0.01) biome = t > 0.3 ? BIOMES.desert : BIOMES.beach;
    else if (height > SEA + 34) biome = t < 0.1 || height > SEA + (amplified ? 80 : 46) ? BIOMES.snowy_peaks : BIOMES.mountains;
    else if (height > SEA + 22 && mountain > 0.3) biome = BIOMES.mountains;
    else if (t < -0.48) biome = BIOMES.snowy_plains;
    else if (t < -0.26) biome = BIOMES.taiga;
    else if (t > 0.26) biome = w < -0.05 ? BIOMES.desert : w < 0.22 ? BIOMES.savanna : BIOMES.jungle;
    else if (w < -0.18) biome = BIOMES.plains;
    else if (w < 0.04) biome = BIOMES.forest;
    else if (w < 0.18) biome = BIOMES.birch_forest;
    else if (w > 0.26 && height <= SEA + 4) biome = BIOMES.swamp;
    else biome = BIOMES.dark_forest;
    // Swamps sit just above the water; let them dip into puddles.
    let hh = height;
    if (biome === BIOMES.swamp && detail.fbm(bx / 9, bz / 9, { octaves: 1 }) > 0.15) hh = Math.min(hh, SEA - 1);
    const col = { height: hh, top: hh * B + B - 1, biome, river };
    if (cache.size > 250000) cache.clear();
    cache.set(key, col);
    return col;
  };

  /** What the ground is made of, `d` blocks under the top of a column. */
  const ground = (col: Column, bx: number, by: number, bz: number, d: number): number => {
    const M = MATERIALS;
    const b = col.biome;
    if (by <= 0 || (by === 1 && hash(bx, bz, 1) < 0.6) || (by === 2 && hash(bx, bz, 2) < 0.25)) return M.bedrock;
    const underwater = col.height < SEA;
    if (underwater || b === BIOMES.river || b === BIOMES.ocean) {
      if (d < 2) {
        const k = hash(bx, bz, 3);
        return col.height < SEA - 8 ? (k < 0.55 ? M.gravel : M.sand) : k < 0.12 ? M.clay : k < 0.4 ? M.gravel : M.sand;
      }
      return d < 4 && b !== BIOMES.ocean ? M.sand : M.stone;
    }
    if (b === BIOMES.desert) return d < 4 ? M.sand : d < 8 ? M.sandstone : M.stone;
    if (b === BIOMES.beach) return d < 3 ? M.sand : d < 5 ? M.sandstone : M.stone;
    if (b === BIOMES.snowy_peaks) return d < 1 ? M.snow : M.stone;
    if (b === BIOMES.mountains) {
      // Grass on the lower, gentler slopes; bare stone higher up, snow on top of the highest.
      if (col.height > SEA + 40 && d < 1) return M.snow;
      if (col.height < SEA + 26 && d < 1) return M.grass;
      if (col.height < SEA + 26 && d < 3) return M.dirt;
      return M.stone;
    }
    if (b === BIOMES.snowy_plains) return d === 0 ? M.snow : d < 4 ? M.dirt : M.stone;
    if (b === BIOMES.swamp && d === 0 && hash(bx, bz, 4) < 0.08) return M.clay;
    return d === 0 ? M.grass : d < 4 ? M.dirt : M.stone;
  };

  /** Ores and other stones, in blocks of stone (by in blocks). */
  const ore = (bx: number, by: number, bz: number): number => {
    const M = MATERIALS;
    const yv = by * B;
    // A vein: blocks around a seed spot in 3 m cells.
    const vein = (s: number, odds: number) => {
      const cx = Math.floor(bx / 3), cy = Math.floor(by / 3), cz = Math.floor(bz / 3);
      if (hash3(cx, cy, cz, s) >= odds) return false;
      return hash3(bx, by, bz, s + 1) < 0.5;
    };
    if (!oreAmount) return M.stone;
    if (by < 64 && vein(10, (by < 40 ? 0.1 : 0.06) * oreAmount)) return M.coal_ore;
    if (by < 44 && vein(20, 0.07 * oreAmount)) return M.iron_ore;
    for (let r = 0; r < extras.rocks.length; r++) {
      const k = extras.rocks[r];
      if (yv < k.minY || yv > k.maxY) continue;
      const s = Math.max(2, Math.round(k.size));
      if (hash3(Math.floor(bx / s), Math.floor(by / s), Math.floor(bz / s), 40 + r) < k.amount * 0.3) return k.material;
    }
    for (let o = 0; o < extras.ores.length; o++) {
      const k = extras.ores[o];
      if (yv < k.minY || yv > k.maxY) continue;
      if (vein(60 + o * 3, k.rarity * 0.12 * oreAmount)) return k.material;
    }
    return M.stone;
  };

  /** Is this block a cave? Big open caves (cheese) and long tunnels (spaghetti). */
  const cave = (bx: number, by: number, bz: number, col: Column): boolean => {
    if (by < 4 || !caveAmount) return false;
    const below = col.height - by;
    // Keep a roof under the sea, rivers and beaches, so the water doesn't drain away.
    if (below < (col.height < SEA + 3 ? 6 : 1)) return false;
    if (below < 5 && !(hash(bx >> 3, bz >> 3, 9) < 0.35)) return false; // only some caves open to the surface
    const deep = smooth(col.height - 2, col.height - 14, by);
    const ch = cheese.fbm3d(bx / 46, by / 26, bz / 46, { octaves: 2 });
    if (ch > 0.36 - 0.06 * (1 - by / 60) + (1 - caveAmount) * 0.14 && deep > 0.5) return true;
    const a = spagA.fbm3d(bx / 70, by / 38, bz / 70, { octaves: 1 });
    const b = spagB.fbm3d(bx / 70 + 40, by / 38, bz / 70, { octaves: 1 });
    return Math.abs(a) < 0.045 * caveAmount && Math.abs(b) < 0.06 * caveAmount;
  };

  // Structures: planned once per region (from the seed), then copied into each chunk they reach.
  let seedNum = 0;
  for (let i = 0; i < seed.length; i++) seedNum = (Math.imul(seedNum, 31) + seed.charCodeAt(i)) | 0;
  const seeded = (x: number, z: number, s: number) => hash(x, z, s + (seedNum & 0xffff) * 977);
  // read when used (the game's structures can arrive after the generator is made), scaled by the settings
  let rulesFrom: StructureRule[] | undefined, rulesLen = -1, rulesCache: StructureRule[] = [], designsFrom: Design[] | undefined;
  const rulesNow = (): StructureRule[] => {
    const src = extras.structures;
    if (src !== rulesFrom || (src?.length ?? 0) !== rulesLen || extras.buildings !== designsFrom) {
      rulesFrom = src;
      rulesLen = src?.length ?? 0;
      designsFrom = extras.buildings; // (a new list each time one is added or replaced)
      rulesCache = structureAmount ? (src ?? []).map((r) => ({ ...r, chance: Math.min(1, r.chance * structureAmount) })) : [];
      regions.clear();
    }
    return rulesCache;
  };
  const regions = new Map<number, Plan[]>();
  const land = (bx: number, bz: number) => column(bx, bz);
  const plansAt = (rx: number, rz: number): Plan[] => {
    const rules = rulesNow();
    if (!rules.length) return [];
    const key = (rx + 1048576) * 2097152 + (rz + 1048576);
    let p = regions.get(key);
    if (!p) {
      p = planRegion(rx, rz, rules, land, seeded, SEA, extras.buildings ?? []);
      if (regions.size > 400) regions.clear();
      regions.set(key, p);
    }
    return p;
  };
  /** Plans of the regions around a block (and their neighbours: big structures reach over region edges). */
  const plansNear = (bx: number, bz: number): Plan[] => {
    const rx = Math.floor(bx / REGION), rz = Math.floor(bz / REGION), out: Plan[] = [];
    for (let z = rz - 1; z <= rz + 1; z++) for (let x = rx - 1; x <= rx + 1; x++) out.push(...plansAt(x, z));
    return out;
  };
  const keptClear = (bx: number, bz: number) => rulesNow().length > 0 && plansNear(bx, bz).some((p) => p.keepout.some(([x0, z0, x1, z1]) => bx >= x0 && bx <= x1 && bz >= z0 && bz <= z1));

  // Trees: one may grow in each CELL × CELL spot, at a random place in it. Trees are made voxel by voxel.
  type Tree = { x: number; z: number; base: number; voxels: Int16Array };
  const trees = new Map<number, Tree | null>();
  const treeAt = (tx: number, tz: number): Tree | null => {
    const key = (tx + 1048576) * 2097152 + (tz + 1048576);
    if (trees.has(key)) return trees.get(key)!;
    let tree: Tree | null = null;
    const bx = tx * CELL + Math.floor(hash(tx, tz, 21) * CELL);
    const bz = tz * CELL + Math.floor(hash(tx, tz, 22) * CELL);
    const col = column(bx, bz);
    const chance = col.height >= SEA && !keptClear(bx, bz) ? Math.min(1, (TREE_CHANCE[col.biome] ?? 0) * treeAmount) : 0;
    if (hash(tx, tz, 23) < chance) {
      const own = extras.trees.filter((k) => k.biomes.includes(col.biome));
      const kinds = own.length
        ? own.map((k) => ({ ...k, shape: k.shape ?? ("oak" as TreeShape) }))
        : (DEFAULT_TREES[col.biome] ?? []).map((k) => ({ ...k, wood: MATERIALS.wood, leaves: MATERIALS.leaves, height: undefined }));
      const total = kinds.reduce((s, k) => s + k.weight, 0);
      let pick = hash(tx, tz, 24) * total;
      const kind = kinds.find((k) => (pick -= k.weight) <= 0) ?? kinds[0];
      if (kind) {
        const rnd = (i: number) => hash(tx * 7 + i, tz * 13 - i, 25);
        const shape = TREE_SHAPES.includes(kind.shape) ? kind.shape : "oak";
        tree = { x: bx * B + 2, z: bz * B + 2, base: col.top + 1, voxels: treeShape(shape, rnd, kind.wood, kind.leaves, kind.height) };
      }
    }
    if (trees.size > 6000) trees.clear();
    trees.set(key, tree);
    return tree;
  };

  const extrasLeaves = new Set(extras.trees.map((k) => k.leaves));
  const isLeaves = (m: number) => m === MATERIALS.leaves || extrasLeaves.has(m);

  const gen = ((cx, cy, cz, out) => {
    const x0 = cx * CHUNK, y0 = cy * CHUNK, z0 = cz * CHUNK;
    const BC = CHUNK / B; // blocks across a chunk
    const bx0 = x0 / B, by0 = y0 / B, bz0 = z0 / B;
    const blocks = new Uint8Array(BC * BC * BC);
    const at = (lx: number, ly: number, lz: number) => lx + lz * BC + ly * BC * BC;
    for (let lz = 0; lz < BC; lz++)
      for (let lx = 0; lx < BC; lx++) {
        const bx = bx0 + lx, bz = bz0 + lz;
        const col = column(bx, bz);
        for (let ly = 0; ly < BC; ly++) {
          const by = by0 + ly;
          let m = 0;
          if (by <= col.height) {
            const d = col.height - by;
            m = ground(col, bx, by, bz, d);
            if (m !== MATERIALS.bedrock && cave(bx, by, bz, col)) m = 0;
            else if (m === MATERIALS.stone) m = ore(bx, by, bz);
          } else if (by < SEA) m = MATERIALS.water;
          blocks[at(lx, ly, lz)] = m;
        }
      }
    // Blocks → voxels.
    for (let ly = 0; ly < BC; ly++)
      for (let lz = 0; lz < BC; lz++)
        for (let lx = 0; lx < BC; lx++) {
          const m = blocks[at(lx, ly, lz)];
          if (!m) continue;
          for (let vy = 0; vy < B; vy++)
            for (let vz = 0; vz < B; vz++) {
              const row = lx * B + (lz * B + vz) * CHUNK + (ly * B + vy) * CHUNK * CHUNK;
              out.fill(m, row, row + B);
            }
        }
    // Trees that reach into this chunk, voxel by voxel: wood replaces leaves and air, leaves only fill air.
    const R = Math.ceil(TREE_REACH / B / CELL) + 1;
    for (let tz = Math.floor(bz0 / CELL) - R; tz <= Math.floor((bz0 + BC) / CELL) + R; tz++)
      for (let tx = Math.floor(bx0 / CELL) - R; tx <= Math.floor((bx0 + BC) / CELL) + R; tx++) {
        const t = treeAt(tx, tz);
        if (!t || t.base > y0 + CHUNK || t.base + TREE_TOP < y0) continue;
        if (t.x + TREE_REACH < x0 || t.x - TREE_REACH > x0 + CHUNK || t.z + TREE_REACH < z0 || t.z - TREE_REACH > z0 + CHUNK) continue;
        const v = t.voxels;
        for (let i = 0; i < v.length; i += 4) {
          const lx = t.x + v[i] - x0, ly = t.base + v[i + 1] - y0, lz = t.z + v[i + 2] - z0;
          if (lx < 0 || ly < 0 || lz < 0 || lx >= CHUNK || ly >= CHUNK || lz >= CHUNK) continue;
          const k = lx + lz * CHUNK + ly * CHUNK * CHUNK;
          const m = v[i + 3], was = out[k];
          if (isLeaves(m) ? was === 0 : was === 0 || isLeaves(was)) out[k] = m;
        }
      }
    // Structures: their blocks that fall in this chunk (air clears; later blocks win).
    if (rulesNow().length)
      for (const plan of plansNear(bx0 + BC / 2, bz0 + BC / 2)) {
        const list = plan.byChunk.get(`${cx},${cy},${cz}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i += 4) {
          const lx = (list[i] - bx0) * B, ly = (list[i + 1] - by0) * B, lz = (list[i + 2] - bz0) * B, m = list[i + 3];
          for (let vy = 0; vy < B; vy++)
            for (let vz = 0; vz < B; vz++) {
              const row = lx + (lz + vz) * CHUNK + (ly + vy) * CHUNK * CHUNK;
              out.fill(m, row, row + B);
            }
        }
        // then the voxels of the game's own building designs
        const vox = plan.voxels?.get(`${cx},${cy},${cz}`);
        if (vox)
          for (let i = 0; i < vox.length; i += 4) out[vox[i] - bx0 * B + (vox[i + 2] - bz0 * B) * CHUNK + (vox[i + 1] - by0 * B) * CHUNK * CHUNK] = vox[i + 3];
      }
  }) as ChunkGenerator & { columnAt(x: number, z: number): { top: number; biome: number } } & { structuresNear(bx: number, bz: number, blocks: number): Plan[] };

  /** The structures within `blocks` of (bx, bz) (whole regions, so maybe a little farther). */
  gen.structuresNear = (bx: number, bz: number, blocks: number) => {
    const out: Plan[] = [];
    const r = Math.ceil(blocks / REGION);
    const rx = Math.floor(bx / REGION), rz = Math.floor(bz / REGION);
    for (let z = rz - r; z <= rz + r; z++) for (let x = rx - r; x <= rx + r; x++) out.push(...plansAt(x, z));
    return out;
  };

  gen.columnAt = (x: number, z: number) => {
    const c = column(Math.floor(x / B), Math.floor(z / B));
    return { top: c.top, biome: c.biome };
  };
  return gen;
}
