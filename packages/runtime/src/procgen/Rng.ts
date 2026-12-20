/** Turn text or a number into a 32-bit seed. */
export function hashSeed(seed: number | string): number {
  if (typeof seed === "number" && Number.isFinite(seed)) return seed >>> 0 || 0x9e3779b9;
  const s = String(seed);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Seeded random numbers: the same seed always gives the same numbers, so the same seed makes the same world.
 * `new Rng()` picks a seed at random (see `seed`).
 */
export class Rng {
  readonly seed: number;
  private a: number;
  private b: number;
  private c: number;
  private d: number;
  constructor(seed: number | string = Math.floor(Math.random() * 2 ** 32)) {
    this.seed = hashSeed(seed);
    this.a = 0x9e3779b9;
    this.b = 0x243f6a88;
    this.c = 0xb7e15162;
    this.d = this.seed;
    for (let i = 0; i < 12; i++) this.next(); // stir
  }
  /** 0 (included) to 1 (not included). sfc32. */
  next(): number {
    let { a, b, c, d } = this;
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    this.a = a;
    this.b = b;
    this.c = c;
    this.d = d;
    return (t >>> 0) / 4294967296;
  }
  /** A whole number from `min` to `max`, both included. */
  int(min: number, max: number): number {
    return Math.floor(min + this.next() * (Math.floor(max) - Math.ceil(min) + 1));
  }
  /** A number from `min` up to (not including) `max`. */
  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }
  /** True with probability `p` (0.25 = one time in four). */
  chance(p: number): boolean {
    return this.next() < p;
  }
  /** A random item from a list, or null when it's empty. */
  pick<T>(list: readonly T[]): T | null {
    return list.length ? list[Math.floor(this.next() * list.length)] : null;
  }
  /** A shuffled copy of a list. */
  shuffle<T>(list: readonly T[]): T[] {
    const out = list.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }
}
