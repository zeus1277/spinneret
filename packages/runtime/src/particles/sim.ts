/** How an emitter behaves (shared by Particles2D and Particles3D). */
export type EmitterSettings = {
  /** Particles per lifetime. */
  amount: number;
  /** Seconds each particle lives. */
  lifetime: number;
  /** Emit one round, then stop. */
  oneShot: boolean;
  /** 0 = spread out evenly over the lifetime, 1 = all at once. */
  explosiveness: number;
  direction: number[];
  /** Degrees around `direction` particles may head off in. */
  spread: number;
  speedMin: number;
  speedMax: number;
  gravity: number[];
  /** Slows particles down (per second). */
  damping: number;
  /** Particles start anywhere within this distance of the emitter. */
  radius: number;
  /** Starting rotation range, in degrees. */
  angleMin?: number;
  angleMax?: number;
  /** Spin speed range, in degrees per second. */
  spinMin?: number;
  spinMax?: number;
};

/** Which flipbook frame a particle shows at `life` (0..1), playing the frames once over its life. */
export function frameFor(life: number, frames: number): number {
  if (frames <= 1) return 0;
  return Math.min(frames - 1, Math.max(0, Math.floor(life * frames)));
}

/** A small seeded random generator (mulberry32), so effects can be repeatable. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The particle simulation: a fixed pool of `amount` particles. Each slot is (re)spawned at its turn in the
 * emission cycle. Positions are in world space; `life` is age 0..1, or -1 when the slot is empty.
 */
export class ParticleSim {
  pos = new Float32Array(0);
  vel = new Float32Array(0);
  life = new Float32Array(0);
  /** Rotation of each particle, in radians. */
  rot = new Float32Array(0);
  private spin = new Float32Array(0);
  /** A one-shot has emitted its round and every particle has died. */
  finished = false;
  private age = new Float32Array(0);
  private cycle = 0;
  private nextSlot = 0;
  private spent = false;
  private random: () => number;

  constructor(
    readonly dims: 2 | 3,
    seed = (Math.random() * 2 ** 32) >>> 0,
  ) {
    this.random = rng(seed);
  }

  get count(): number {
    return this.life.length;
  }

  restart(): void {
    this.life.fill(-1);
    this.cycle = 0;
    this.nextSlot = 0;
    this.spent = false;
    this.finished = false;
  }

  private resize(n: number) {
    if (n === this.life.length) return;
    this.pos = new Float32Array(n * this.dims);
    this.vel = new Float32Array(n * this.dims);
    this.age = new Float32Array(n);
    this.life = new Float32Array(n).fill(-1);
    this.rot = new Float32Array(n);
    this.spin = new Float32Array(n);
    this.nextSlot = 0;
  }

  /** Advance by dt. `origin` and `dir` are the emitter's world position and (unit) direction. */
  update(dt: number, s: EmitterSettings, emitting: boolean, origin: number[], dir: number[]): void {
    const n = Math.max(0, Math.floor(s.amount));
    this.resize(n);
    if (n === 0 || !(s.lifetime > 0) || !(dt > 0)) return;
    const d = this.dims;

    // Move what's alive.
    const damp = Math.max(0, 1 - s.damping * dt);
    for (let i = 0; i < n; i++) {
      if (this.life[i] < 0) continue;
      this.age[i] += dt;
      if (this.age[i] >= s.lifetime) {
        this.life[i] = -1;
        continue;
      }
      for (let k = 0; k < d; k++) {
        this.vel[i * d + k] = (this.vel[i * d + k] + (s.gravity[k] ?? 0) * dt) * damp;
        this.pos[i * d + k] += this.vel[i * d + k] * dt;
      }
      this.rot[i] += this.spin[i] * dt;
      this.life[i] = this.age[i] / s.lifetime;
    }

    // Spawn the slots whose turn came up in this step.
    if (emitting && !this.spent) {
      const window = s.lifetime * (1 - Math.min(1, Math.max(0, s.explosiveness)));
      const end = this.cycle + dt;
      while (this.nextSlot < n && (this.nextSlot / n) * window <= end + 1e-9) this.spawn(this.nextSlot++, s, origin, dir);
      this.cycle = end;
      if (this.cycle >= s.lifetime) {
        if (s.oneShot) this.spent = true;
        else {
          this.cycle -= s.lifetime;
          this.nextSlot = 0;
        }
      }
    }
    if (this.spent && !this.finished && this.life.every((l) => l < 0)) this.finished = true;
  }

  private spawn(i: number, s: EmitterSettings, origin: number[], dir: number[]) {
    const d = this.dims;
    const r = this.random;
    const speed = s.speedMin + (s.speedMax - s.speedMin) * r();
    const spread = ((s.spread * Math.PI) / 180) * (r() - 0.5);
    let v: number[];
    if (d === 2) {
      const c = Math.cos(spread), sn = Math.sin(spread);
      v = [dir[0] * c - dir[1] * sn, dir[0] * sn + dir[1] * c];
    } else {
      // Tilt the direction by `spread` around a random axis perpendicular to it.
      const [x, y, z] = dir;
      const ax = Math.abs(x) < 0.9 ? [0, -z, y] : [z, 0, -x];
      const len = Math.hypot(ax[0], ax[1], ax[2]) || 1;
      const a = [ax[0] / len, ax[1] / len, ax[2] / len];
      const b = [y * a[2] - z * a[1], z * a[0] - x * a[2], x * a[1] - y * a[0]];
      const turn = r() * Math.PI * 2;
      const p = [a[0] * Math.cos(turn) + b[0] * Math.sin(turn), a[1] * Math.cos(turn) + b[1] * Math.sin(turn), a[2] * Math.cos(turn) + b[2] * Math.sin(turn)];
      v = [0, 1, 2].map((k) => dir[k] * Math.cos(spread) + p[k] * Math.sin(spread));
    }
    // Start somewhere in the emission radius.
    const off = new Array(d).fill(0).map(() => (r() * 2 - 1) * s.radius);
    for (let k = 0; k < d; k++) {
      this.pos[i * d + k] = (origin[k] ?? 0) + off[k];
      this.vel[i * d + k] = v[k] * speed;
    }
    const DEG = Math.PI / 180;
    const a0 = s.angleMin ?? 0, a1 = s.angleMax ?? a0;
    const s0 = s.spinMin ?? 0, s1 = s.spinMax ?? s0;
    this.rot[i] = (a0 + (a1 - a0) * r()) * DEG;
    this.spin[i] = (s0 + (s1 - s0) * r()) * DEG;
    this.age[i] = 0;
    this.life[i] = 0;
  }
}
