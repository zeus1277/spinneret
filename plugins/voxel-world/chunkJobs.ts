/**
 * Making and shaping chunks away from the main thread, the way block games do: a few background workers each keep
 * their own copy of the untouched world, make the chunks asked for, shape them, and send back the voxels and the
 * finished triangles. The game only hands those to the graphics card, so it never stalls while the land fills in.
 * Changed chunks (and their neighbours) are still shaped on the main thread, since only it knows the changes.
 */
import { VoxelGrid, flatGenerator, standardGenerator, type WorldExtras } from "./grid";
import { meshBuffers, meshChunk, packMesh, type Palette, type PackedMesh } from "./mesher";

export type WorldConfig = { standard: boolean; seed: string; height: number; extras: WorldExtras };
export type JobDone = { key: string; voxels: Uint8Array; mesh: PackedMesh; version: number };

type ToWorker =
  | { type: "world"; world: WorldConfig; version: number }
  | { type: "palette"; palette: Palette; version: number }
  | { type: "make"; keys: string[]; version: number };

/** The worker's side: one untouched world, made on request. */
export function workerMain(post: (msg: unknown, transfer: ArrayBuffer[]) => void) {
  let grid: VoxelGrid | null = null;
  let palette: Palette | null = null;
  let version = 0;
  const keep: string[] = [];
  return (msg: ToWorker) => {
    if (msg.type === "world") {
      grid = new VoxelGrid({ generator: msg.world.standard ? standardGenerator(msg.world.seed, msg.world.height, msg.world.extras) : flatGenerator(40), height: msg.world.height });
      version = msg.version;
      keep.length = 0;
      return;
    }
    if (msg.type === "palette") {
      palette = msg.palette;
      version = msg.version;
      return;
    }
    if (!grid || !palette || msg.version !== version) return;
    for (const key of msg.keys) {
      const [cx, cy, cz] = key.split(",").map(Number);
      const mesh = packMesh(meshChunk(grid, cx, cy, cz, palette));
      const voxels = grid.chunk(cx, cy, cz).slice();
      keep.push(key);
      const done: JobDone = { key, voxels, mesh, version };
      post({ type: "done", ...done }, [voxels.buffer as ArrayBuffer, ...meshBuffers(mesh)]);
    }
    // Forget the oldest chunks now and then (they're made again if ever needed), so memory stays small.
    if (keep.length > 1200) {
      keep.splice(0, keep.length - 600);
      grid.unloadExcept(new Set(keep));
    }
  };
}

/** The game's side: hands chunks to the workers, collects what comes back. */
export class ChunkJobs {
  private workers: Worker[] = [];
  private busy: number[] = [];
  private version = 1;
  private inFlight = new Map<string, number>(); // key → worker
  private broken: boolean[] = [];
  private firstAsked: number[] = []; // when each worker was first given work (ms), until it answers once
  private answered: boolean[] = [];
  readonly done: JobDone[] = [];
  /** How many chunks each worker may have queued at once. */
  perWorker = 4;
  /**
   * Where the next chunk to make comes from. A worker that finishes asks for more right away (not once a frame),
   * so loading runs at the workers' speed, whatever the frame rate.
   */
  next: (() => string | null) | null = null;

  static available(): boolean {
    return typeof Worker !== "undefined" && typeof window !== "undefined";
  }

  constructor(count: number) {
    for (let i = 0; i < count; i++) {
      let w: Worker;
      try {
        w = new Worker(new URL("./chunkWorker.ts", import.meta.url), { type: "module" });
      } catch {
        break;
      }
      const n = this.workers.length;
      w.onmessage = (e: MessageEvent<JobDone & { type: string }>) => {
        if (e.data.type !== "done") return;
        this.answered[n] = true;
        this.busy[n] = Math.max(0, this.busy[n] - 1);
        if (this.inFlight.get(e.data.key) === n) this.inFlight.delete(e.data.key);
        if (e.data.version === this.version) this.done.push(e.data);
        this.fill();
      };
      w.onerror = (e) => {
        this.busy[n] = Infinity; // stop using a broken worker; the main thread does its work
        this.broken[n] = true;
        console.warn("Voxel World: a background chunk worker failed, so its chunks are made on the main thread.", (e as ErrorEvent)?.message ?? "");
      };
      this.workers.push(w);
      this.busy.push(0);
      this.broken.push(false);
      this.answered.push(false);
      this.firstAsked.push(0);
    }
  }

  get size(): number {
    return this.workers.length;
  }

  /**
   * No worker can do anything: each failed, or never answered within 10 s of its first job (it couldn't start,
   * for example). The world then makes its chunks on the main thread instead.
   */
  get dead(): boolean {
    const now = Date.now();
    return this.workers.every((_, i) => this.broken[i] || (!this.answered[i] && this.firstAsked[i] > 0 && now - this.firstAsked[i] > 10000));
  }

  /** A new world (seed, content): everything asked for before is forgotten. */
  setWorld(world: WorldConfig, palette: Palette): void {
    this.version++;
    this.inFlight.clear();
    this.done.length = 0;
    this.busy.fill(0);
    for (const w of this.workers) {
      w.postMessage({ type: "world", world, version: this.version });
      w.postMessage({ type: "palette", palette, version: this.version });
    }
  }

  /** New colours or kinds: chunks shaped with the old ones are thrown away. */
  setPalette(palette: Palette): void {
    this.version++;
    this.inFlight.clear();
    this.done.length = 0;
    this.busy.fill(0);
    for (const w of this.workers) w.postMessage({ type: "palette", palette, version: this.version });
  }

  isPending(key: string): boolean {
    return this.inFlight.has(key);
  }

  /** Ask for a chunk if a worker has room. Returns false when all are full. */
  request(key: string): boolean {
    if (this.inFlight.has(key)) return true;
    let best = -1;
    for (let i = 0; i < this.workers.length; i++) if (this.busy[i] < this.perWorker && (best < 0 || this.busy[i] < this.busy[best])) best = i;
    if (best < 0) return false;
    this.busy[best]++;
    if (!this.firstAsked[best]) this.firstAsked[best] = Date.now();
    this.inFlight.set(key, best);
    this.workers[best].postMessage({ type: "make", keys: [key], version: this.version });
    return true;
  }

  /** Give every worker as much as it can take, from `next`. */
  fill(): void {
    if (!this.next) return;
    for (let guard = 0; guard < 64; guard++) {
      if (!this.busy.some((b) => b < this.perWorker)) return;
      const key = this.next();
      if (!key) return;
      this.request(key);
    }
  }

  /** Forget a request (its chunk left the view); a late answer is ignored. */
  cancel(key: string): void {
    this.inFlight.delete(key);
  }

  dispose(): void {
    for (const w of this.workers) w.terminate();
    this.workers = [];
  }
}

