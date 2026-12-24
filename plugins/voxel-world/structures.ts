/**
 * Generated structures: villages, windmills, watchtowers, wells, ruins and dungeons, built from the game's own blocks
 * as the world is made (the same for a seed, like trees). The world is split into regions; each region may hold one
 * structure on the surface and one dungeon underground. A structure is planned once per region as a list of blocks
 * (1 m), then each chunk copies the part that falls in it.
 *
 * Moving parts (a windmill's sails) are "props": the world draws them as moving objects. Chests are "loot spots":
 * the game decides what's in them.
 */

import { decode, rotate } from "./blueprint";

/** The kinds the engine can build. "building" is one of the game's own building designs, standing on its own. */
export const STRUCTURE_KINDS = ["village", "windmill", "watchtower", "well", "ruin", "dungeon", "building"] as const;
export type StructureKind = (typeof STRUCTURE_KINDS)[number];

/**
 * Which block each part is made of (material ids). Parts: wall, frame (corner posts, beams), roof, floor,
 * foundation, path, glass, fence, light, chest, farmland, crop, water, cloth (sails, awnings).
 */
export type StructureStyle = Partial<Record<StylePart, number>>;
export type StylePart = "wall" | "frame" | "roof" | "floor" | "foundation" | "path" | "glass" | "fence" | "light" | "chest" | "farmland" | "crop" | "water" | "cloth";

/** One kind of structure a game wants: where it appears, how often (0–1 per region) and what it's made of. */
export type StructureRule = { kind: StructureKind; biomes: number[]; chance: number; style: StructureStyle; design?: string };

/**
 * A building the game designed voxel by voxel (a blueprint of material ids, x fastest, then z, then y). Its front is
 * the -z side (the door goes there); its bottom metre is its floor, set into the ground. `use`: "village" ones are
 * villages' houses (instead of the plain built-in ones); "alone" ones stand by themselves (a "building" rule).
 */
export type Design = { name: string; size: [number, number, number]; data: number[]; use: "village" | "alone"; weight: number; biomes?: number[] };

/** The land at a column (block units): its top block's height and biome. */
export type LandAt = (bx: number, bz: number) => { height: number; biome: number; river: boolean };

/** A moving part, in voxels: a windmill's sails turning about the axle at (x, y, z), facing a FRONT direction. */
export type Prop = { kind: "windmill"; x: number; y: number; z: number; facing: number; radius: number; frame: number; cloth: number };
export type LootSpot = { x: number; y: number; z: number; table: string };

export type Plan = {
  kind: StructureKind;
  /** Where it is (blocks): its middle. */
  x: number;
  y: number;
  z: number;
  /** Blocks by chunk ("cx,cy,cz" of 32-voxel chunks, 8 blocks each): [bx, by, bz, material, …]; material 0 = air. */
  byChunk: Map<string, number[]>;
  /** Single voxels by chunk (the game's own designs), after the blocks: [x, y, z, material, …] in voxels. */
  voxels: Map<string, number[]>;
  /** Columns where trees must not grow (blocks): [x0, z0, x1, z1] boxes. */
  keepout: [number, number, number, number][];
  props: Prop[];
  loot: LootSpot[];
};

/** Blocks across one region; each holds at most one surface structure and one dungeon. */
export const REGION = 96;
const BPC = 8; // blocks per chunk

const DEFAULTS: Required<StructureStyle> = {
  wall: 10, // planks
  frame: 8, // wood
  roof: 11, // brick
  floor: 10,
  foundation: 13, // cobble
  path: 14, // gravel
  glass: 12,
  fence: 8,
  light: 12, // glass (give it a glowing material of your own, like a lantern: never fire, which spreads)
  chest: 10,
  farmland: 3, // dirt
  crop: 9, // leaves
  water: 16,
  cloth: 10,
};

class Builder {
  readonly byChunk = new Map<string, number[]>();
  readonly voxels = new Map<string, number[]>();
  designs: Design[] = [];
  readonly keepout: [number, number, number, number][] = [];
  readonly props: Prop[] = [];
  readonly loot: LootSpot[] = [];
  constructor(readonly style: Required<StructureStyle>, readonly land: LandAt) {}
  set(x: number, y: number, z: number, m: number): void {
    if (y < 1) return;
    const k = `${Math.floor(x / BPC)},${Math.floor(y / BPC)},${Math.floor(z / BPC)}`;
    let a = this.byChunk.get(k);
    if (!a) this.byChunk.set(k, (a = []));
    a.push(x, y, z, m);
  }
  fill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, m: number): void {
    for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++)
      for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++) for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) this.set(x, y, z, m);
  }
  /** Level the ground of a box to `base` (its floor's height): fill under with foundation, clear above to `top`. */
  level(x0: number, z0: number, x1: number, z1: number, base: number, top: number, under = this.style.foundation): void {
    for (let z = z0; z <= z1; z++)
      for (let x = x0; x <= x1; x++) {
        const h = this.land(x, z).height;
        for (let y = Math.min(h + 1, base); y < base; y++) this.set(x, y, z, under);
        for (let y = base + 1; y <= Math.max(top, h); y++) this.set(x, y, z, 0);
      }
    this.keepout.push([x0 - 2, z0 - 2, x1 + 2, z1 + 2]);
  }
  /** One voxel (voxel units: 4 to a block). */
  vox(x: number, y: number, z: number, m: number): void {
    if (y < 4) return;
    const C = BPC * 4;
    const k = `${Math.floor(x / C)},${Math.floor(y / C)},${Math.floor(z / C)}`;
    let a = this.voxels.get(k);
    if (!a) this.voxels.set(k, (a = []));
    a.push(x, y, z, m);
  }
  chest(x: number, y: number, z: number, table: string): void {
    this.set(x, y, z, this.style.chest);
    this.loot.push({ x, y, z, table });
  }
}

/** The ground's heights over a box, and whether it's dry land flat enough to build on. */
function site(land: LandAt, x0: number, z0: number, x1: number, z1: number, sea: number, maxStep: number): { ok: boolean; base: number } {
  let lo = Infinity, hi = -Infinity, sum = 0, n = 0;
  for (let z = z0; z <= z1; z += 1)
    for (let x = x0; x <= x1; x += 1) {
      const c = land(x, z);
      if (c.height < sea || c.river) return { ok: false, base: 0 };
      lo = Math.min(lo, c.height);
      hi = Math.max(hi, c.height);
      sum += c.height;
      n++;
    }
  return { ok: hi - lo <= maxStep, base: Math.round(sum / n) };
}

// Facing: 0 = the front looks toward -z, 1 = +x, 2 = +z, 3 = -x.
const FRONT: [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0]];

/** A house: walls with corner posts, windows, a door facing `facing`, and a stepped roof. Returns its door (outside). */
function house(b: Builder, cx: number, cz: number, w: number, d: number, base: number, facing: number, rnd: () => number, chest: boolean): { x: number; z: number } {
  const s = b.style;
  const x0 = cx - Math.floor(w / 2), z0 = cz - Math.floor(d / 2), x1 = x0 + w - 1, z1 = z0 + d - 1;
  const H = 4; // wall height
  b.level(x0, z0, x1, z1, base, base + H + Math.ceil(Math.min(w, d) / 2) + 2);
  b.fill(x0, base, z0, x1, base, z1, s.floor);
  for (let y = base + 1; y <= base + H; y++)
    for (let z = z0; z <= z1; z++)
      for (let x = x0; x <= x1; x++) {
        const edgeX = x === x0 || x === x1, edgeZ = z === z0 || z === z1;
        if (!edgeX && !edgeZ) continue;
        const corner = edgeX && edgeZ;
        const beam = y === base + H;
        b.set(x, y, z, corner || beam ? s.frame : s.wall);
      }
  // windows on every side, in the middle of the wall
  const midX = Math.floor((x0 + x1) / 2), midZ = Math.floor((z0 + z1) / 2);
  for (const [x, z] of [[midX, z0], [midX, z1], [x0, midZ], [x1, midZ]]) b.set(x, base + 2, z, s.glass);
  // the door, in the front wall
  const [fx, fz] = FRONT[facing];
  const doorX = fx ? (fx > 0 ? x1 : x0) : midX, doorZ = fz ? (fz > 0 ? z1 : z0) : midZ;
  b.set(doorX, base + 1, doorZ, 0);
  b.set(doorX, base + 2, doorZ, 0);
  // roof: layers stepping in
  for (let i = 0; ; i++) {
    const rx0 = x0 - 1 + i, rx1 = x1 + 1 - i, rz0 = z0 - 1 + i, rz1 = z1 + 1 - i;
    if (rx0 > rx1 || rz0 > rz1) break;
    const y = base + H + 1 + i;
    for (let z = rz0; z <= rz1; z++) for (let x = rx0; x <= rx1; x++) if (x === rx0 || x === rx1 || z === rz0 || z === rz1 || rx1 - rx0 < 2 || rz1 - rz0 < 2) b.set(x, y, z, s.roof);
  }
  // a light inside, and maybe a chest in a back corner
  b.set(x0 + 1, base + H - 1, z0 + 1 === doorZ ? z1 - 1 : z0 + 1, s.light);
  if (chest) b.chest(fx < 0 ? x1 - 1 : x0 + 1, base + 1, fz < 0 ? z1 - 1 : z0 + 1, "village");
  void rnd;
  return { x: doorX + fx, z: doorZ + fz };
}

/** A path of `path` blocks on the ground from a to b (an L: along x, then along z). */
function path(b: Builder, ax: number, az: number, bx: number, bz: number, avoid: (x: number, z: number) => boolean): void {
  const lay = (x: number, z: number) => {
    if (avoid(x, z)) return;
    const c = b.land(x, z);
    b.set(x, c.height, z, b.style.path);
    b.set(x, c.height + 1, z, 0);
    b.set(x, c.height + 2, z, 0);
  };
  const sx = Math.sign(bx - ax), sz = Math.sign(bz - az);
  for (let x = ax; x !== bx; x += sx) lay(x, az);
  for (let z = az; z !== bz + sz; z += sz || 1) {
    lay(bx, z);
    if (!sz) break;
  }
}

function well(b: Builder, cx: number, cz: number, base: number): void {
  const s = b.style;
  b.level(cx - 2, cz - 2, cx + 2, cz + 2, base, base + 6);
  b.fill(cx - 2, base, cz - 2, cx + 2, base, cz + 2, s.foundation);
  b.fill(cx - 1, base + 1, cz - 1, cx + 1, base + 1, cz + 1, s.foundation);
  b.set(cx, base + 1, cz, s.water);
  b.fill(cx, base - 3, cz, cx, base, cz, s.water);
  for (const [x, z] of [[cx - 1, cz - 1], [cx + 1, cz - 1], [cx - 1, cz + 1], [cx + 1, cz + 1]]) b.fill(x, base + 2, z, x, base + 3, z, s.fence);
  b.fill(cx - 1, base + 4, cz - 1, cx + 1, base + 4, cz + 1, s.roof);
}

function lamp(b: Builder, x: number, z: number): void {
  const h = b.land(x, z).height;
  b.fill(x, h + 1, z, x, h + 3, z, b.style.fence);
  b.set(x, h + 4, z, b.style.light);
}

function farm(b: Builder, x0: number, z0: number, w: number, d: number, base: number): void {
  const s = b.style;
  b.level(x0 - 1, z0 - 1, x0 + w, z0 + d, base, base + 3);
  b.fill(x0 - 1, base, z0 - 1, x0 + w, base, z0 + d, s.frame); // a wooden edge
  b.fill(x0, base, z0, x0 + w - 1, base, z0 + d - 1, s.farmland);
  const mid = x0 + Math.floor(w / 2);
  b.fill(mid, base, z0, mid, base, z0 + d - 1, s.water); // a water channel down the middle
  for (let z = z0; z < z0 + d; z++) for (let x = x0; x < x0 + w; x++) if (x !== mid) b.set(x, base + 1, z, s.crop);
}

/** A design picked by weight (from those with this use), or null if the game has none. */
function pickDesign(b: Builder, use: Design["use"], rnd: () => number, name?: string, biome?: number): Design | null {
  // village houses can be for some biomes only (a desert village gets desert houses)
  const list = b.designs.filter((d) => d.use === use && (!name || d.name === name) && (biome === undefined || !d.biomes || d.biomes.includes(biome)));
  if (!list.length) return null;
  let pick = rnd() * list.reduce((n, d) => n + d.weight, 0);
  return list.find((d) => (pick -= d.weight) <= 0) ?? list[0];
}
/** How many blocks a design covers (x, z), turned to face `facing`. */
function footprint(d: Design, facing: number): [number, number] {
  const w = Math.ceil(d.size[0] / 4), dd = Math.ceil(d.size[2] / 4);
  return facing % 2 ? [dd, w] : [w, dd];
}
const turned = new Map<string, { size: [number, number, number]; cells: Uint8Array }>();
/**
 * Build a design with its middle at block (cx, cz), its floor at `base`, its front (and door) facing `facing`.
 * The ground under it is filled, the space it stands in cleared. Its chests become loot spots. Returns the door
 * (the block just outside the middle of the front).
 */
function placeDesign(b: Builder, d: Design, cx: number, cz: number, base: number, facing: number, table: string): { x: number; z: number } {
  const key = `${d.name}:${d.size.join(",")}:${d.data.length}:${facing}`;
  let r = turned.get(key);
  if (!r) {
    const t = rotate({ name: d.name, size: d.size, data: d.data }, facing);
    r = { size: t.size, cells: decode(t) };
    if (turned.size > 64) turned.clear();
    turned.set(key, r);
  }
  const [w, h, dep] = r.size;
  const [fw, fd] = footprint(d, facing);
  const x0 = cx - Math.floor(fw / 2), z0 = cz - Math.floor(fd / 2), x1 = x0 + fw - 1, z1 = z0 + fd - 1;
  b.level(x0, z0, x1, z1, base, base + Math.ceil(h / 4) + 1);
  // the voxels, centred in the blocks it covers
  const ox = x0 * 4 + Math.floor((fw * 4 - w) / 2), oy = base * 4, oz = z0 * 4 + Math.floor((fd * 4 - dep) / 2);
  const chests = new Set<string>();
  let i = 0;
  for (let y = 0; y < h; y++)
    for (let z = 0; z < dep; z++)
      for (let x = 0; x < w; x++, i++) {
        const m = r.cells[i];
        if (!m || m === 1) continue; // air, and never bedrock (material 1)
        b.vox(ox + x, oy + y, oz + z, m);
        if (m === b.style.chest) {
          const bx = Math.floor((ox + x) / 4), by = Math.floor((oy + y) / 4), bz = Math.floor((oz + z) / 4);
          const k = `${bx},${by},${bz}`;
          if (!chests.has(k)) {
            chests.add(k);
            b.loot.push({ x: bx, y: by, z: bz, table });
          }
        }
      }
  const [fx, fz] = FRONT[facing];
  const midX = Math.floor((x0 + x1) / 2), midZ = Math.floor((z0 + z1) / 2);
  const doorX = fx ? (fx > 0 ? x1 : x0) : midX, doorZ = fz ? (fz > 0 ? z1 : z0) : midZ;
  return { x: doorX + fx, z: doorZ + fz };
}

/** One of the game's own designs, standing on its own ("building" rules). */
function building(b: Builder, cx: number, cz: number, rnd: () => number, sea: number, name?: string): boolean {
  const facing = Math.floor(rnd() * 4);
  const d = pickDesign(b, "alone", rnd, name);
  if (!d) return false;
  const [fw, fd] = footprint(d, facing);
  const x0 = cx - Math.floor(fw / 2), z0 = cz - Math.floor(fd / 2);
  const s = site(b.land, x0, z0, x0 + fw - 1, z0 + fd - 1, sea, 3);
  if (!s.ok) return false;
  placeDesign(b, d, cx, cz, s.base, facing, "building");
  return true;
}

function village(b: Builder, cx: number, cz: number, rnd: () => number, sea: number): boolean {
  const land = b.land;
  const mid = site(land, cx - 3, cz - 3, cx + 3, cz + 3, sea, 3);
  if (!mid.ok) return false;
  well(b, cx, cz, mid.base);
  const taken: [number, number, number, number][] = [[cx - 4, cz - 4, cx + 4, cz + 4]];
  const free = (x0: number, z0: number, x1: number, z1: number) => taken.every(([a, c, e, f]) => x1 + 2 < a || x0 - 2 > e || z1 + 2 < c || z0 - 2 > f);
  const inside = (x: number, z: number) => taken.some(([a, c, e, f]) => x >= a && x <= e && z >= c && z <= f);
  const doors: { x: number; z: number }[] = [];
  const houses = 4 + Math.floor(rnd() * 4);
  let chests = 1;
  for (let i = 0, tries = 0; i < houses && tries < 40; tries++) {
    const ang = rnd() * Math.PI * 2, dist = 10 + rnd() * 14;
    const hx = Math.round(cx + Math.cos(ang) * dist), hz = Math.round(cz + Math.sin(ang) * dist);
    // face the well
    const dx = cx - hx, dz = cz - hz;
    const facing = Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 1 : 3) : dz > 0 ? 2 : 0;
    // the game's own house designs if it has any, else the plain built-in house
    const design = pickDesign(b, "village", rnd, undefined, land(cx, cz).biome);
    const [w, d] = design ? footprint(design, facing) : [5 + Math.floor(rnd() * 3), 5 + Math.floor(rnd() * 3)];
    const x0 = hx - Math.floor(w / 2), z0 = hz - Math.floor(d / 2), x1 = x0 + w - 1, z1 = z0 + d - 1;
    if (!free(x0, z0, x1, z1)) continue;
    const s = site(land, x0, z0, x1, z1, sea, 3);
    if (!s.ok) continue;
    taken.push([x0, z0, x1, z1]);
    doors.push(design ? placeDesign(b, design, hx, hz, s.base, facing, "village") : house(b, hx, hz, w, d, s.base, facing, rnd, chests-- > 0));
    i++;
  }
  if (doors.length < 2) return false;
  // farms beside the village
  for (let i = 0, tries = 0; i < 2 && tries < 20; tries++) {
    const ang = rnd() * Math.PI * 2, dist = 14 + rnd() * 12;
    const w = 7, d = 5 + Math.floor(rnd() * 4);
    const x0 = Math.round(cx + Math.cos(ang) * dist), z0 = Math.round(cz + Math.sin(ang) * dist);
    if (!free(x0 - 1, z0 - 1, x0 + w, z0 + d)) continue;
    const s = site(land, x0 - 1, z0 - 1, x0 + w, z0 + d, sea, 2);
    if (!s.ok) continue;
    taken.push([x0 - 1, z0 - 1, x0 + w, z0 + d]);
    farm(b, x0, z0, w, d, s.base);
    i++;
  }
  // paths from every door to the well, with lamp posts along them
  for (const door of doors) path(b, door.x, door.z, cx, cz + 3 * Math.sign(door.z - cz || 1), inside);
  for (const door of doors.slice(0, 4)) {
    const lx = Math.round((door.x + cx) / 2) + 1, lz = Math.round((door.z + cz) / 2) + 1;
    if (!inside(lx, lz)) lamp(b, lx, lz);
  }
  b.keepout.push([cx - 30, cz - 30, cx + 30, cz + 30]); // a clearing around the village
  return true;
}

function windmill(b: Builder, cx: number, cz: number, rnd: () => number, sea: number): boolean {
  const s0 = site(b.land, cx - 3, cz - 3, cx + 3, cz + 3, sea, 3);
  if (!s0.ok) return false;
  const s = b.style, base = s0.base, facing = Math.floor(rnd() * 4);
  const H = 9;
  b.level(cx - 3, cz - 3, cx + 3, cz + 3, base, base + H + 6);
  b.fill(cx - 3, base, cz - 3, cx + 3, base, cz + 3, s.foundation);
  for (let y = base + 1; y <= base + H; y++) {
    const r = y > base + H - 3 ? 1 : 2; // narrower toward the top
    for (let z = cz - r; z <= cz + r; z++)
      for (let x = cx - r; x <= cx + r; x++) {
        const edge = Math.abs(x - cx) === r || Math.abs(z - cz) === r;
        if (!edge) continue;
        const corner = Math.abs(x - cx) === r && Math.abs(z - cz) === r;
        b.set(x, y, z, corner ? s.frame : y <= base + 2 ? s.foundation : s.wall);
      }
  }
  // roof cap
  b.fill(cx - 2, base + H + 1, cz - 2, cx + 2, base + H + 1, cz + 2, s.roof);
  b.fill(cx - 1, base + H + 2, cz - 1, cx + 1, base + H + 2, cz + 1, s.roof);
  b.set(cx, base + H + 3, cz, s.roof);
  const [fx, fz] = FRONT[facing];
  // the door at the back, a window, and the axle sticking out of the front
  b.set(cx - fx * 2, base + 1, cz - fz * 2, 0);
  b.set(cx - fx * 2, base + 2, cz - fz * 2, 0);
  b.set(cx + fx * 2, base + 4, cz + fz * 2, s.glass);
  const ay = base + H - 1;
  b.set(cx + fx * 2, ay, cz + fz * 2, s.frame);
  b.set(cx + fx * 3, ay, cz + fz * 3, s.frame);
  b.set(cx, base + 2, cz, s.light);
  // the sails turn in front of the axle (voxels, at the axle's tip)
  b.props.push({ kind: "windmill", x: (cx + fx * 3.5 + 0.5) * 4, y: (ay + 0.5) * 4, z: (cz + fz * 3.5 + 0.5) * 4, facing, radius: 7, frame: s.frame, cloth: s.cloth });
  return true;
}

function watchtower(b: Builder, cx: number, cz: number, rnd: () => number, sea: number): boolean {
  const s0 = site(b.land, cx - 2, cz - 2, cx + 2, cz + 2, sea, 4);
  if (!s0.ok) return false;
  const s = b.style, base = s0.base, H = 11;
  b.level(cx - 3, cz - 3, cx + 3, cz + 3, base, base + H + 5);
  for (let y = base; y <= base + H; y++) for (const [x, z] of [[cx - 2, cz - 2], [cx + 2, cz - 2], [cx - 2, cz + 2], [cx + 2, cz + 2]]) b.set(x, y, z, s.frame);
  // steps winding up the middle, one block higher each time round
  const ring: [number, number][] = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]];
  for (let y = base + 1, i = 0; y < base + H; y++, i++) {
    const [dx, dz] = ring[i % ring.length];
    b.set(cx + dx, y, cz + dz, s.floor);
  }
  b.set(cx, base + H - 1, cz, s.floor);
  // the lookout: a platform with a railing and a roof
  b.fill(cx - 3, base + H, cz - 3, cx + 3, base + H, cz + 3, s.floor);
  b.set(cx, base + H, cz, 0); // the hole the steps come up through
  b.set(cx - 1, base + H, cz, 0);
  for (let x = cx - 3; x <= cx + 3; x++) for (const z of [cz - 3, cz + 3]) b.set(x, base + H + 1, z, s.fence);
  for (let z = cz - 3; z <= cz + 3; z++) for (const x of [cx - 3, cx + 3]) b.set(x, base + H + 1, z, s.fence);
  for (const [x, z] of [[cx - 3, cz - 3], [cx + 3, cz - 3], [cx - 3, cz + 3], [cx + 3, cz + 3]]) b.fill(x, base + H + 2, z, x, base + H + 3, z, s.frame);
  b.fill(cx - 3, base + H + 4, cz - 3, cx + 3, base + H + 4, cz + 3, s.roof);
  b.set(cx + 2, base + H + 1, cz + 2, s.light);
  b.chest(cx + 2, base + H + 1, cz - 2, "tower");
  void rnd;
  return true;
}

function ruin(b: Builder, cx: number, cz: number, rnd: () => number, sea: number): boolean {
  const w = 7 + Math.floor(rnd() * 5), d = 6 + Math.floor(rnd() * 4);
  const x0 = cx - Math.floor(w / 2), z0 = cz - Math.floor(d / 2), x1 = x0 + w - 1, z1 = z0 + d - 1;
  const s0 = site(b.land, x0, z0, x1, z1, sea, 4);
  if (!s0.ok) return false;
  const s = b.style, base = s0.base;
  b.level(x0, z0, x1, z1, base, base + 2);
  b.fill(x0, base, z0, x1, base, z1, s.floor);
  // broken walls: each column of wall stands to a random height (some gone)
  for (let z = z0; z <= z1; z++)
    for (let x = x0; x <= x1; x++) {
      if (x !== x0 && x !== x1 && z !== z0 && z !== z1) continue;
      const h = Math.floor(rnd() * rnd() * 6);
      for (let y = 1; y <= h; y++) b.set(x, base + y, z, rnd() < 0.3 ? s.foundation : s.wall);
    }
  // a pillar or two, and rubble
  for (let i = 0; i < 2; i++) {
    const px = x0 + 1 + Math.floor(rnd() * (w - 2)), pz = z0 + 1 + Math.floor(rnd() * (d - 2));
    b.fill(px, base + 1, pz, px, base + 2 + Math.floor(rnd() * 4), pz, s.frame);
  }
  for (let i = 0; i < 6; i++) b.set(x0 + Math.floor(rnd() * w), base + 1, z0 + Math.floor(rnd() * d), s.foundation);
  b.chest(cx, base - 1, cz, "ruin"); // buried under the floor
  b.set(cx, base, cz, s.foundation);
  return true;
}

function desertWell(b: Builder, cx: number, cz: number, rnd: () => number, sea: number): boolean {
  const s0 = site(b.land, cx - 2, cz - 2, cx + 2, cz + 2, sea, 2);
  if (!s0.ok) return false;
  well(b, cx, cz, s0.base);
  void rnd;
  return true;
}

/** Rooms and corridors under the ground, each room with a chest. */
function dungeon(b: Builder, cx: number, cz: number, rnd: () => number, sea: number): boolean {
  const top = b.land(cx, cz).height;
  const y = Math.min(top - 10, sea - 6) - Math.floor(rnd() * 6);
  if (y < 6) return false;
  const s = b.style;
  const rooms: { x: number; z: number }[] = [];
  const n = 2 + Math.floor(rnd() * 3);
  for (let i = 0; i < n; i++) {
    const x = cx + (i === 0 ? 0 : Math.round((rnd() - 0.5) * 30)), z = cz + (i === 0 ? 0 : Math.round((rnd() - 0.5) * 30));
    // keep the dungeon under solid ground
    if (b.land(x, z).height < y + 8) continue;
    rooms.push({ x, z });
  }
  if (!rooms.length) return false;
  const shell = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => {
    for (let yy = y0; yy <= y1; yy++)
      for (let z = z0; z <= z1; z++)
        for (let x = x0; x <= x1; x++) {
          const edge = x === x0 || x === x1 || z === z0 || z === z1 || yy === y0 || yy === y1;
          b.set(x, yy, z, edge ? (rnd() < 0.35 ? s.wall : s.foundation) : 0);
        }
  };
  // corridors first, so rooms' walls cut them cleanly
  for (let i = 1; i < rooms.length; i++) {
    const a = rooms[i - 1], c = rooms[i];
    const sx = Math.sign(c.x - a.x) || 1, sz = Math.sign(c.z - a.z) || 1;
    for (let x = a.x; x !== c.x + sx; x += sx) shell(x, y - 1, a.z - 2, x, y + 3, a.z + 2);
    for (let z = a.z; z !== c.z + sz; z += sz) shell(c.x - 2, y - 1, z, c.x + 2, y + 3, z);
  }
  for (const r of rooms) {
    shell(r.x - 4, y - 1, r.z - 4, r.x + 4, y + 4, r.z + 4);
    b.chest(r.x + 3, y, r.z + 3, "dungeon");
    b.set(r.x - 3, y + 3, r.z - 3, s.light);
  }
  // open the corridor mouths in the room walls again
  for (let i = 1; i < rooms.length; i++) {
    const a = rooms[i - 1], c = rooms[i];
    const sx = Math.sign(c.x - a.x) || 1, sz = Math.sign(c.z - a.z) || 1;
    for (let x = a.x; x !== c.x + sx; x += sx) b.fill(x, y, a.z - 1, x, y + 2, a.z + 1, 0);
    for (let z = a.z; z !== c.z + sz; z += sz) b.fill(c.x - 1, y, z, c.x + 1, y + 2, z, 0);
  }
  return true;
}

const BUILD: Record<StructureKind, (b: Builder, cx: number, cz: number, rnd: () => number, sea: number, design?: string) => boolean> = {
  village,
  windmill,
  watchtower,
  well: desertWell,
  ruin,
  dungeon,
  building,
};

/**
 * Plan the structures of one region (rx, rz). `rules` are the game's; `hash(x, z, s)` a 0–1 number for the seed;
 * `sea` the sea level in blocks. The same inputs always give the same plans.
 */
export function planRegion(rx: number, rz: number, rules: StructureRule[], land: LandAt, hash: (x: number, z: number, s: number) => number, sea: number, designs: Design[] = []): Plan[] {
  const plans: Plan[] = [];
  let k = 0;
  const rndFor = (salt: number) => () => hash(rx * 31 + k++, rz * 17 - k, salt);
  // somewhere near the middle of the region, so big structures stay inside it
  const at = (salt: number) => ({ x: rx * REGION + 24 + Math.floor(hash(rx, rz, salt) * (REGION - 48)), z: rz * REGION + 24 + Math.floor(hash(rx, rz, salt + 1) * (REGION - 48)) });
  const make = (rule: StructureRule, x: number, z: number, salt: number): Plan | null => {
    const b = new Builder({ ...DEFAULTS, ...rule.style } as Required<StructureStyle>, land);
    b.designs = designs;
    if (!BUILD[rule.kind](b, x, z, rndFor(salt), sea, rule.design)) return null;
    return { kind: rule.kind, x, y: land(x, z).height, z, byChunk: b.byChunk, voxels: b.voxels, keepout: b.keepout, props: b.props, loot: b.loot };
  };
  // on the surface: the first rule whose biome fits and whose roll comes up
  const p = at(71);
  const biome = land(p.x, p.z).biome;
  const surface = rules.filter((r) => r.kind !== "dungeon");
  for (let i = 0; i < surface.length; i++) {
    const r = surface[i];
    if (!r.biomes.includes(biome) || hash(rx, rz, 80 + i) >= r.chance) continue;
    const plan = make(r, p.x, p.z, 90 + i);
    if (plan) plans.push(plan);
    break;
  }
  // underground
  const under = rules.filter((r) => r.kind === "dungeon");
  const q = at(73);
  const ub = land(q.x, q.z).biome;
  for (let i = 0; i < under.length; i++) {
    const r = under[i];
    if ((r.biomes.length && !r.biomes.includes(ub)) || hash(rx, rz, 120 + i) >= r.chance) continue;
    const plan = make(r, q.x, q.z, 130 + i);
    if (plan) plans.push(plan);
    break;
  }
  return plans;
}
