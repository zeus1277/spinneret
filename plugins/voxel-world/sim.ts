/**
 * The living world: sand and gravel fall, water flows, fire spreads. It runs in ticks (the VoxelWorld node ticks
 * it 10 times a second) and only looks at "active" voxels: ones that just changed, and their neighbours. A still
 * world costs nothing. Each tick does at most `maxUpdates` voxels, so a lake pouring into a cave can't freeze
 * the game: the rest waits for the next tick.
 *
 * - Sand falls, sinks through water, and slides off edges into 45° piles. Gravel falls straight down.
 * - Water is finite (it's never made or lost by flowing). It falls, flows toward a drop within 8 voxels, and
 *   when there's water on top of it (pressure) it spreads sideways, so pools level out and then go still.
 * - Fire lights flammable neighbours (leaves fast, planks and wood slower), which turn into fire. It burns out
 *   after a while, faster with nothing to burn. Water puts it out.
 *
 * `canUse(x, y, z)` says where it may look (the VoxelWorld passes "chunks that are drawn"). Voxels that need to
 * look further wait until `resume()` is called.
 */
import { MATERIALS as M, materialId, type Voxel, type VoxelGrid } from "./grid";

const OFF = 1 << 20;
const pack = (x: number, y: number, z: number) => ((x + OFF) * 2097152 + (z + OFF)) * 512 + y;
const unpack = (k: number): [number, number, number] => {
  const y = k % 512;
  const r = (k - y) / 512;
  const z = (r % 2097152) - OFF;
  const x = (r - (r % 2097152)) / 2097152 - OFF;
  return [x, y, z];
};
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const SIX = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

export type SimOptions = {
  /** The same seed makes the same flows (handy for tests). */
  seed?: number;
  /** The most voxels one tick may update. */
  maxUpdates?: number;
  /** Where the simulation may look (e.g. only drawn chunks). */
  canUse?: (x: number, y: number, z: number) => boolean;
};

export class Simulation {
  /** How likely each material is to catch fire from a neighbour, per tick. Add your own. */
  flammable: Record<number, number> = { [M.leaves]: 0.25, [M.planks]: 0.08, [M.wood]: 0.05 };
  /** How far (voxels) water looks along the ground for a drop to flow toward. */
  flowReach = 8;
  maxUpdates: number;
  canUse: (x: number, y: number, z: number) => boolean;
  /** How many voxels the last tick updated. */
  lastUpdates = 0;

  private active = new Set<number>();
  private waiting = new Set<number>();
  private lives = new Map<number, number>();
  private restless = new Map<number, number>();
  private moved = new Set<number>();
  private changed = new Set<string>();
  private rand: () => number;

  constructor(private grid: VoxelGrid, opts: SimOptions = {}) {
    this.maxUpdates = opts.maxUpdates ?? 3000;
    this.canUse = opts.canUse ?? (() => true);
    let s = (opts.seed ?? 12345) >>> 0;
    this.rand = () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** Voxels that will be looked at next tick. */
  get activeCount(): number {
    return this.active.size;
  }
  /** Voxels waiting for more of the world to be drawn. */
  get waitingCount(): number {
    return this.waiting.size;
  }

  /** Look at this voxel and its neighbours next tick (call after changing the world). */
  wake(x: number, y: number, z: number): void {
    for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const ny = y + dy;
      if (ny >= 0 && ny < this.grid.height) this.active.add(pack(x + dx, ny, z + dz));
    }
  }
  wakeList(list: Iterable<Voxel>): void {
    for (const v of list) this.wake(v.x, v.y, v.z);
  }
  /** Give voxels that were waiting at the edge of the drawn world another go. */
  resume(): void {
    for (const k of this.waiting) this.active.add(k);
    this.waiting.clear();
  }

  /** What's at a voxel, or -1 if the simulation may not look there. */
  private peek(x: number, y: number, z: number): number {
    return this.canUse(x, y, z) ? this.grid.get(x, y, z) : -1;
  }
  private put(x: number, y: number, z: number, m: number) {
    for (const k of this.grid.set(x, y, z, m)) this.changed.add(k);
  }
  /** Move what's at a to b, putting what was at b (air or water) at a. */
  private swap(x: number, y: number, z: number, nx: number, ny: number, nz: number, m: number, other: number) {
    this.put(nx, ny, nz, m);
    this.put(x, y, z, other);
    this.moved.add(pack(nx, ny, nz));
    this.restless.delete(pack(x, y, z));
    this.wake(x, y, z);
    this.wake(nx, ny, nz);
  }
  private shuffled(): number[][] {
    const d = [...SIDES];
    for (let i = d.length - 1; i > 0; i--) {
      const j = Math.floor(this.rand() * (i + 1));
      [d[i], d[j]] = [d[j], d[i]];
    }
    return d;
  }

  /** Move everything one step. Returns the chunks to redraw. */
  tick(): string[] {
    const list = [...this.active];
    this.active.clear();
    this.moved.clear();
    this.changed.clear();
    list.sort((a, b) => (a % 512) - (b % 512)); // bottom first, so falling things don't block each other
    let n = 0;
    for (const k of list) {
      if (n >= this.maxUpdates) {
        this.active.add(k);
        continue;
      }
      if (this.moved.has(k)) continue;
      const [x, y, z] = unpack(k);
      if (!this.canUse(x, y, z)) {
        this.waiting.add(k);
        continue;
      }
      const m = this.grid.get(x, y, z);
      if (m === M.sand) { n++; this.powder(k, x, y, z, m, true); }
      else if (m === M.gravel) { n++; this.powder(k, x, y, z, m, false); }
      else if (m === M.water) { n++; this.water(k, x, y, z); }
      else if (m === M.fire) { n++; this.fire(k, x, y, z); }
    }
    this.lastUpdates = n;
    return [...this.changed];
  }

  private powder(k: number, x: number, y: number, z: number, m: number, slides: boolean) {
    const below = this.peek(x, y - 1, z);
    if (below === -1) return void this.waiting.add(k);
    if (below === 0 || below === M.water || below === M.fire) return this.swap(x, y, z, x, y - 1, z, m, below === M.water ? M.water : 0);
    if (!slides) return;
    for (const [dx, dz] of this.shuffled()) {
      const side = this.peek(x + dx, y, z + dz), diag = this.peek(x + dx, y - 1, z + dz);
      if (side === -1 || diag === -1) {
        this.waiting.add(k);
        continue;
      }
      if ((side === 0 || side === M.water) && (diag === 0 || diag === M.water)) return this.swap(x, y, z, x + dx, y - 1, z + dz, m, diag);
    }
  }

  private water(k: number, x: number, y: number, z: number) {
    const below = this.peek(x, y - 1, z);
    if (below === -1) return void this.waiting.add(k);
    if (below === 0) {
      this.swap(x, y, z, x, y - 1, z, M.water, 0);
      this.refill(x, y, z);
      return;
    }
    if (below === M.fire) {
      this.put(x, y - 1, z, 0);
      this.lives.delete(pack(x, y - 1, z));
      this.wake(x, y, z);
      return;
    }
    const dirs = this.shuffled();
    // Flow toward a drop along the ground.
    for (const [dx, dz] of dirs) {
      for (let s = 1; s <= this.flowReach; s++) {
        const cx = x + dx * s, cz = z + dz * s;
        const here = this.peek(cx, y, cz);
        if (here === -1) {
          this.waiting.add(k);
          break;
        }
        if (here !== 0) break;
        const under = this.peek(cx, y - 1, cz);
        if (under === -1) {
          this.waiting.add(k);
          break;
        }
        if (under === 0) return this.swap(x, y, z, x + dx, y, z + dz, M.water, 0);
      }
    }
    // Pressure: water on top pushes this one sideways.
    let open = false;
    const pressed = this.peek(x, y + 1, z) === M.water;
    for (const [dx, dz] of dirs) {
      if (this.peek(x + dx, y, z + dz) !== 0) continue;
      if (pressed) return this.swap(x, y, z, x + dx, y, z + dz, M.water, 0);
      open = true;
    }
    // Next to open space but nowhere to go yet (the water ahead may still be moving): look again for a while.
    const tries = (this.restless.get(k) ?? 0) + 1;
    if (open && tries < 12) {
      this.restless.set(k, tries);
      this.active.add(k);
    } else this.restless.delete(k);
  }

  /**
   * A water voxel just left a gap in the surface of a still body of water (it fell into a hole below). Real lakes
   * drop a tiny bit everywhere; voxels can't, so instead the gap takes the water from the body's shore (the
   * farthest surface voxel touching solid ground). The surface stays smooth and the shore creeps back a little.
   */
  private refill(x: number, y: number, z: number) {
    const resting = (cx: number, cz: number) => this.peek(cx, y, cz) === M.water && this.peek(cx, y - 1, cz) > 0;
    let around = 0;
    for (const [dx, dz] of SIDES) if (resting(x + dx, z + dz)) around++;
    if (around < 2) return;
    const start = pack(x, y, z);
    const seen = new Set<number>([start]);
    const queue: [number, number][] = [];
    for (const [dx, dz] of SIDES) if (resting(x + dx, z + dz)) {
      seen.add(pack(x + dx, y, z + dz));
      queue.push([x + dx, z + dz]);
    }
    let shore: [number, number] | null = null;
    for (let i = 0; i < queue.length && i < 2000; i++) {
      const [cx, cz] = queue[i];
      if (this.peek(cx, y + 1, cz) === M.water) continue; // not on the surface
      for (const [dx, dz] of SIDES) {
        const nx = cx + dx, nz = cz + dz, nk = pack(nx, y, nz);
        if (nk === start) continue;
        const m = this.peek(nx, y, nz);
        if (m > 0 && m !== M.water && m !== M.fire) shore = [cx, cz];
        if (!seen.has(nk) && resting(nx, nz)) {
          seen.add(nk);
          queue.push([nx, nz]);
        }
      }
    }
    if (!shore) return;
    this.put(shore[0], y, shore[1], 0);
    this.put(x, y, z, M.water);
    this.wake(shore[0], y, shore[1]);
  }

  private life(): number {
    return 20 + Math.floor(this.rand() * 20);
  }

  private fire(k: number, x: number, y: number, z: number) {
    let fuel = false;
    for (const [dx, dy, dz] of SIX) if (this.peek(x + dx, y + dy, z + dz) === M.water) return this.burnOut(k, x, y, z);
    for (const [dx, dy, dz] of SIX) {
      const m = this.peek(x + dx, y + dy, z + dz);
      const chance = this.flammable[m];
      if (!chance) continue;
      fuel = true;
      if (this.rand() < chance) {
        this.put(x + dx, y + dy, z + dz, M.fire);
        this.lives.set(pack(x + dx, y + dy, z + dz), this.life());
        this.wake(x + dx, y + dy, z + dz);
      }
    }
    const left = (this.lives.get(k) ?? this.life()) - (fuel ? 1 : 3);
    if (left <= 0) return this.burnOut(k, x, y, z);
    this.lives.set(k, left);
    this.active.add(k);
  }

  private burnOut(k: number, x: number, y: number, z: number) {
    this.put(x, y, z, 0);
    this.lives.delete(k);
    this.wake(x, y, z);
  }

  /** Light a fire at a voxel (in the air, or on something flammable). False if it can't burn there. */
  ignite(x: number, y: number, z: number): boolean {
    const m = this.grid.get(x, y, z);
    if (!(m === 0 || this.flammable[m]) || !this.grid.canChange(x, y, z)) return false;
    this.put(x, y, z, M.fire);
    this.lives.set(pack(x, y, z), this.life());
    this.wake(x, y, z);
    return true;
  }

  /** A bucket: take up to `max` voxels of the water connected to this one, from the top down. Returns how many. */
  scoop(x: number, y: number, z: number, max: number): number {
    const water = materialId("water");
    if (this.grid.get(x, y, z) !== water) return 0;
    const found: [number, number, number][] = [];
    const seen = new Set<number>([pack(x, y, z)]);
    const queue: [number, number, number][] = [[x, y, z]];
    while (queue.length && found.length < max * 20) {
      const [cx, cy, cz] = queue.shift()!;
      found.push([cx, cy, cz]);
      for (const [dx, dy, dz] of SIX) {
        const nx = cx + dx, ny = cy + dy, nz = cz + dz, nk = pack(nx, ny, nz);
        if (seen.has(nk) || this.peek(nx, ny, nz) !== water) continue;
        seen.add(nk);
        queue.push([nx, ny, nz]);
      }
    }
    found.sort((a, b) => b[1] - a[1]);
    const take = found.slice(0, Math.max(0, Math.floor(max)));
    for (const [cx, cy, cz] of take) {
      this.put(cx, cy, cz, 0);
      this.wake(cx, cy, cz);
    }
    return take.length;
  }

  /** A bucket: pour `amount` voxels of water into the empty space around a voxel. Returns how many went down. */
  pour(x: number, y: number, z: number, amount: number): number {
    const seen = new Set<number>([pack(x, y, z)]);
    const queue: [number, number, number][] = [[x, y, z]];
    let placed = 0;
    while (queue.length && placed < amount) {
      const [cx, cy, cz] = queue.shift()!;
      if (this.peek(cx, cy, cz) !== 0 || !this.grid.canChange(cx, cy, cz)) continue;
      this.put(cx, cy, cz, M.water);
      this.wake(cx, cy, cz);
      placed++;
      // spread down and sideways before up, so it pours like a splash, not a tower
      for (const [dx, dy, dz] of [[0, -1, 0], ...SIX.filter((d) => d[1] === 0), [0, 1, 0]]) {
        const nk = pack(cx + dx, cy + dy, cz + dz);
        if (!seen.has(nk)) {
          seen.add(nk);
          queue.push([cx + dx, cy + dy, cz + dz]);
        }
      }
    }
    return placed;
  }

  /** Chunks changed outside tick() (by ignite, scoop, pour) since the last call. */
  takeChanged(): string[] {
    const c = [...this.changed];
    this.changed.clear();
    return c;
  }

  /** What's still moving, to keep with a save. */
  save(): { active: number[]; waiting: number[] } {
    return { active: [...this.active], waiting: [...this.waiting] };
  }
  load(data: { active?: number[]; waiting?: number[] } | null | undefined): void {
    for (const k of data?.active ?? []) this.active.add(k);
    for (const k of data?.waiting ?? []) this.waiting.add(k);
  }
}
