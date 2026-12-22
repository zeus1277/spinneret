/**
 * Paths for the Voxel World: a start cell, an end cell and (optionally) a bend cell the curve passes through.
 * Lay a solid ribbon along one (a row, a curved wall, a road) or sweep a blueprint along it (track, a fence, a
 * decorated wall). Games can also follow the curve itself — trains do.
 *
 * Everything is in cells; the curve runs through cell centres.
 */
export type V3 = { x: number; y: number; z: number };
/** The longest path, in cells. */
export const MAX_PATH = 256;

const centre = (c: V3): V3 => ({ x: Math.floor(c.x) + 0.5, y: Math.floor(c.y) + 0.5, z: Math.floor(c.z) + 0.5 });
const dist = (a: V3, b: V3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** Where a point is relative to the path: how far along it, how far to the side (+ = left), and how far above it. */
export type Near = { t: number; along: number; across: number; up: number; dir: { x: number; z: number }; slope: number };

export class VoxelPath {
  readonly a: V3;
  readonly b: V3;
  readonly bend: V3 | null;
  private A: V3;
  private B: V3;
  private C: V3;
  /** Points along the curve and the distance to each. */
  private pts: V3[] = [];
  private s: number[] = [];

  constructor(a: V3, b: V3, bend?: V3 | null) {
    this.a = { x: Math.floor(a.x), y: Math.floor(a.y), z: Math.floor(a.z) };
    this.b = { x: Math.floor(b.x), y: Math.floor(b.y), z: Math.floor(b.z) };
    this.bend = bend ? { x: Math.floor(bend.x), y: Math.floor(bend.y), z: Math.floor(bend.z) } : null;
    this.A = centre(this.a);
    this.B = centre(this.b);
    const mid = { x: (this.A.x + this.B.x) / 2, y: (this.A.y + this.B.y) / 2, z: (this.A.z + this.B.z) / 2 };
    // the control point that makes the curve pass through the bend at its middle (height goes straight from a to b)
    const M = this.bend ? centre(this.bend) : mid;
    this.C = { x: 2 * M.x - mid.x, y: mid.y, z: 2 * M.z - mid.z };
    const est = dist(this.A, this.C) + dist(this.C, this.B);
    if (est > MAX_PATH * 1.5 || dist(this.A, this.B) > MAX_PATH) throw new Error(`That path is too long: paths can be up to ${MAX_PATH} cells.`);
    const n = Math.max(8, Math.ceil(est * 4));
    let total = 0;
    for (let i = 0; i <= n; i++) {
      const p = this.at(i / n);
      if (i) total += dist(p, this.pts[i - 1]);
      this.pts.push(p);
      this.s.push(total);
    }
  }

  /** How long the path is, in cells. */
  get length(): number {
    return this.s[this.s.length - 1];
  }

  /** The point on the curve at `t` (0 = start, 1 = end). */
  at(t: number): V3 {
    const u = Math.max(0, Math.min(1, t)), v = 1 - u;
    const f = (k: "x" | "y" | "z") => v * v * this.A[k] + 2 * v * u * this.C[k] + u * u * this.B[k];
    return { x: f("x"), y: f("y"), z: f("z") };
  }
  /** Which way the curve is heading at `t` (a unit vector). */
  direction(t: number): V3 {
    const u = Math.max(0, Math.min(1, t));
    const f = (k: "x" | "y" | "z") => 2 * (1 - u) * (this.C[k] - this.A[k]) + 2 * u * (this.B[k] - this.C[k]);
    const d = { x: f("x"), y: f("y"), z: f("z") }, l = Math.hypot(d.x, d.y, d.z);
    return l > 1e-9 ? { x: d.x / l, y: d.y / l, z: d.z / l } : { x: 1, y: 0, z: 0 };
  }
  /** The point `distance` cells along the curve. */
  atDistance(distance: number): V3 {
    return this.at(this.tAt(distance));
  }
  /** The `t` that is `distance` cells along the curve. */
  tAt(distance: number): number {
    const d = Math.max(0, Math.min(this.length, distance));
    let lo = 0, hi = this.s.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (this.s[m] <= d) lo = m;
      else hi = m;
    }
    const seg = this.s[hi] - this.s[lo];
    const n = this.s.length - 1;
    return (lo + (seg > 1e-12 ? (d - this.s[lo]) / seg : 0)) / n;
  }
  /** Points every `step` cells along the curve, start and end included. */
  points(step = 0.5): V3[] {
    const out: V3[] = [];
    const n = Math.max(1, Math.ceil(this.length / Math.max(0.01, step)));
    for (let i = 0; i <= n; i++) out.push(this.atDistance((this.length * i) / n));
    return out;
  }

  /** Where `p` is relative to the path (looking at the curve points between `from` and `to` only, if given). */
  nearest(p: V3, from = 0, to = this.pts.length - 1): Near {
    const last = this.pts.length - 1;
    if (this.length < 1e-9) {
      // a == b: a single point
      const q = this.pts[0];
      return { t: 0, along: p.x - q.x, across: p.z - q.z, up: p.y - q.y, dir: { x: 1, z: 0 }, slope: 0 };
    }
    let best: Near | null = null, bestD = Infinity;
    for (let i = Math.max(0, from); i < Math.min(last, to); i++) {
      const q = this.pts[i], r = this.pts[i + 1];
      const hx = r.x - q.x, hz = r.z - q.z, hl2 = hx * hx + hz * hz;
      let u = hl2 > 1e-12 ? ((p.x - q.x) * hx + (p.z - q.z) * hz) / hl2 : 0;
      // the first and last pieces carry on past the ends, so "before the start" and "after the end" are measured too
      if (i > 0) u = Math.max(0, u);
      if (i < last - 1) u = Math.min(1, u);
      const cx = q.x + hx * u, cz = q.z + hz * u;
      const d = Math.hypot(p.x - cx, p.z - cz);
      if (d < bestD - 1e-9) {
        bestD = d;
        const hl = Math.sqrt(hl2);
        const dir = hl > 1e-9 ? { x: hx / hl, z: hz / hl } : this.flatDir(i);
        const segLen = this.s[i + 1] - this.s[i];
        best = {
          t: (i + Math.max(0, Math.min(1, u))) / last,
          along: this.s[i] + segLen * u,
          across: (p.z - cz) * dir.x - (p.x - cx) * dir.z,
          up: p.y - (q.y + (r.y - q.y) * u),
          dir,
          slope: hl > 1e-9 ? Math.min(4, Math.abs(r.y - q.y) / hl) : 0,
        };
      }
    }
    return best ?? this.nearest(p);
  }
  /** A sideways direction for a piece of curve that only goes up or down. */
  private flatDir(i: number): { x: number; z: number } {
    const d = this.direction(i / Math.max(1, this.pts.length - 1)), l = Math.hypot(d.x, d.z);
    return l > 1e-9 ? { x: d.x / l, z: d.z / l } : { x: 1, z: 0 };
  }

  /** For saving: the cells it was made from. */
  toJSON(): { a: V3; b: V3; bend: V3 | null } {
    return { a: { ...this.a }, b: { ...this.b }, bend: this.bend ? { ...this.bend } : null };
  }
  static from(data: { a: V3; b: V3; bend?: V3 | null }): VoxelPath {
    return new VoxelPath(data.a, data.b, data.bend ?? null);
  }

  /** @internal The curve points (for finding the cells near it). */
  samples(): readonly V3[] {
    return this.pts;
  }
}

type Hit = { cell: V3; near: Near; slot: { across: number; up: number; along: number } };

/**
 * Every cell within a band `width` cells wide and `height` tall along the path, with where it sits in the band.
 * Bands are made so they have no gaps: a row on a slant is still joined face to face.
 */
function band(path: VoxelPath, width: number, height: number): Hit[] {
  const W = Math.max(1, Math.floor(width)), H = Math.max(1, Math.floor(height));
  const left = Math.floor((W - 1) / 2), right = W - 1 - left;
  const pts = path.samples();
  // each nearby cell, with the curve point closest to it (where to look for its nearest piece of curve)
  const cand = new Map<string, { cell: V3; i: number; d: number }>();
  const R = W / 2 + 1.5;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    for (let x = Math.floor(p.x - R); x <= Math.floor(p.x + R); x++)
      for (let z = Math.floor(p.z - R); z <= Math.floor(p.z + R); z++)
        for (let y = Math.floor(p.y) - 3; y <= Math.floor(p.y) + H; y++) {
          const k = `${x},${y},${z}`;
          const d = Math.hypot(x + 0.5 - p.x, z + 0.5 - p.z), c = cand.get(k);
          if (!c) cand.set(k, { cell: { x, y, z }, i, d });
          else if (d < c.d) (c.i = i), (c.d = d);
        }
  }
  const out: Hit[] = [];
  const reach = Math.ceil(pts.length / Math.max(1, path.length)) * (W + 4) + 4;
  for (const { cell, i } of cand.values()) {
    const near = path.nearest({ x: cell.x + 0.5, y: cell.y + 0.5, z: cell.z + 0.5 }, i - reach, i + reach);
    // On a slant each row across is widened (up to 1.41× on a diagonal) so it stays joined face to face; on a
    // slope each column reaches down as far as the curve drops per cell, so the steps join up.
    const across = near.across / (Math.abs(near.dir.x) + Math.abs(near.dir.z));
    if (!(across > -(left + 0.5) && across <= right + 0.5)) continue;
    if (!(near.along >= -0.5 && near.along < path.length + 0.5)) continue;
    if (!(near.up > -0.5 - near.slope && near.up <= H - 0.5)) continue;
    out.push({
      cell,
      near,
      slot: {
        across: Math.max(0, Math.min(W - 1, Math.floor(across + 0.5) + left)),
        up: Math.max(0, Math.min(H - 1, Math.floor(near.up + 0.5))),
        along: near.along + 0.5,
      },
    });
  }
  out.sort((p, q) => p.near.along - q.near.along || p.cell.y - q.cell.y || p.cell.x - q.cell.x || p.cell.z - q.cell.z);
  return out;
}

/** The cells of a solid ribbon along the path: `width` cells across, `height` tall. */
export function ribbonCells(path: VoxelPath, width = 1, height = 1): V3[] {
  return band(path, width, height).map((h) => h.cell);
}

/** The part of a blueprint a sweep needs: its size [length, height, width] and what's at each spot (0 = air). */
export type Sweepable = { size: [number, number, number]; get(x: number, y: number, z: number): number };

/**
 * A blueprint swept along the path: its x runs along the path (repeating every blueprint length), its z goes across
 * (centred on the path) and its y goes up. Air in the blueprint is left out.
 */
export function sweepCells(path: VoxelPath, bp: Sweepable): { cell: V3; m: number }[] {
  const [w, h, d] = bp.size;
  const out: { cell: V3; m: number }[] = [];
  for (const hit of band(path, d, h)) {
    const x = ((Math.floor(hit.slot.along) % w) + w) % w;
    const m = bp.get(x, hit.slot.up, hit.slot.across);
    if (m) out.push({ cell: hit.cell, m });
  }
  return out;
}
