import { Rng } from "./Rng";

export type FbmOptions = { octaves?: number; lacunarity?: number; gain?: number };

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
// 8 gradient directions, scaled so the result fills -1..1.
const GX = [1, -1, 1, -1, 1, -1, 0, 0];
const GY = [1, 1, -1, -1, 0, 0, 1, -1];

/**
 * Smooth random noise (Perlin-style gradient noise) for terrain, clouds and wobble. `get(x, y)` gives -1…1, and
 * nearby points give nearby values. Divide x and y by a scale: bigger scale, bigger hills.
 */
export class Noise {
  readonly seed: number;
  private perm = new Uint8Array(512);
  constructor(seed: number | string = Math.floor(Math.random() * 2 ** 32)) {
    const rng = new Rng(seed);
    this.seed = rng.seed;
    const p = rng.shuffle(Array.from({ length: 256 }, (_, i) => i));
    for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255];
  }

  private grad(h: number, x: number, y: number): number {
    const g = h & 7;
    return GX[g] * x + GY[g] * y;
  }

  /** Noise at a point: -1…1. */
  get(x: number, y: number): number {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const X = xi & 255, Y = yi & 255;
    const p = this.perm;
    const aa = p[p[X] + Y], ab = p[p[X] + Y + 1], ba = p[p[X + 1] + Y], bb = p[p[X + 1] + Y + 1];
    const u = fade(xf), v = fade(yf);
    const r = lerp(lerp(this.grad(aa, xf, yf), this.grad(ba, xf - 1, yf), u), lerp(this.grad(ab, xf, yf - 1), this.grad(bb, xf - 1, yf - 1), u), v);
    return Math.max(-1, Math.min(1, r * 0.95));
  }

  /** 3D noise at a point, -1…1: caves, ore veins, clouds. */
  get3d(x: number, y: number, z: number): number {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const xf = x - xi, yf = y - yi, zf = z - zi;
    const X = xi & 255, Y = yi & 255, Z = zi & 255;
    const p = this.perm;
    const g = (h: number, dx: number, dy: number, dz: number) => {
      // 12 edge directions of a cube
      switch (h % 12) {
        case 0: return dx + dy;
        case 1: return -dx + dy;
        case 2: return dx - dy;
        case 3: return -dx - dy;
        case 4: return dx + dz;
        case 5: return -dx + dz;
        case 6: return dx - dz;
        case 7: return -dx - dz;
        case 8: return dy + dz;
        case 9: return -dy + dz;
        case 10: return dy - dz;
        default: return -dy - dz;
      }
    };
    const h = (a: number, b: number, c: number) => p[p[p[(X + a) & 255] + ((Y + b) & 255)] + ((Z + c) & 255)];
    const u = fade(xf), v = fade(yf), w = fade(zf);
    const x00 = lerp(g(h(0, 0, 0), xf, yf, zf), g(h(1, 0, 0), xf - 1, yf, zf), u);
    const x10 = lerp(g(h(0, 1, 0), xf, yf - 1, zf), g(h(1, 1, 0), xf - 1, yf - 1, zf), u);
    const x01 = lerp(g(h(0, 0, 1), xf, yf, zf - 1), g(h(1, 0, 1), xf - 1, yf, zf - 1), u);
    const x11 = lerp(g(h(0, 1, 1), xf, yf - 1, zf - 1), g(h(1, 1, 1), xf - 1, yf - 1, zf - 1), u);
    const r = lerp(lerp(x00, x10, v), lerp(x01, x11, v), w);
    return Math.max(-1, Math.min(1, r));
  }

  /** Layers of 3D noise, each finer and fainter. -1…1. */
  fbm3d(x: number, y: number, z: number, opts: FbmOptions = {}): number {
    const octaves = Math.max(1, Math.min(10, Math.floor(opts.octaves ?? 4)));
    const lacunarity = opts.lacunarity ?? 2;
    const gain = opts.gain ?? 0.5;
    let sum = 0, amp = 1, freq = 1, total = 0;
    for (let i = 0; i < octaves; i++) {
      sum += this.get3d(x * freq + i * 17.3, y * freq + i * 5.7, z * freq + i * 9.1) * amp;
      total += amp;
      amp *= gain;
      freq *= lacunarity;
    }
    return sum / total;
  }

  /** Layers of noise, each finer and fainter ("fractal" noise): natural-looking terrain. -1…1. */
  fbm(x: number, y: number, opts: FbmOptions = {}): number {
    const octaves = Math.max(1, Math.min(10, Math.floor(opts.octaves ?? 4)));
    const lacunarity = opts.lacunarity ?? 2;
    const gain = opts.gain ?? 0.5;
    let sum = 0, amp = 1, freq = 1, total = 0;
    for (let i = 0; i < octaves; i++) {
      sum += this.get(x * freq + i * 17.3, y * freq + i * 9.1) * amp;
      total += amp;
      amp *= gain;
      freq *= lacunarity;
    }
    return sum / total;
  }
}

export type NoiseMapOptions = FbmOptions & { seed?: number | string; scale?: number };

/**
 * A whole grid of noise: `height` rows of `width` values from 0 to 1. `scale` is roughly how many cells wide a
 * hill is. Handy to turn into tiles: water below 0.35, sand below 0.42, grass, then hills.
 */
export function noiseMap(width: number, height: number, opts: NoiseMapOptions = {}): number[][] {
  const n = new Noise(opts.seed ?? 0);
  const scale = opts.scale && opts.scale > 0 ? opts.scale : 16;
  const rows: number[][] = [];
  for (let y = 0; y < height; y++) {
    const row: number[] = [];
    for (let x = 0; x < width; x++) row.push(Math.round(((n.fbm(x / scale, y / scale, opts) + 1) / 2) * 10000) / 10000);
    rows.push(row);
  }
  return rows;
}
