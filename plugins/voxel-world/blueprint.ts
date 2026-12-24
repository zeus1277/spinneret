/**
 * Blueprints: save the voxels between two corners under a name, and place them again anywhere, turned by
 * quarter turns. Stored run-length encoded (x fastest, then z, then y) so they're small enough to share.
 * Air in a blueprint is left out when placing (it doesn't carve), and bedrock is never placed.
 */
import { MATERIALS, type VoxelGrid } from "./grid";

export type Blueprint = { name: string; size: [number, number, number]; data: number[] };
type P = { x: number; y: number; z: number };

function encode(values: ArrayLike<number>): number[] {
  const runs: number[] = [];
  for (let i = 0; i < values.length; ) {
    let n = 1;
    while (i + n < values.length && values[i + n] === values[i]) n++;
    runs.push(values[i], n);
    i += n;
  }
  return runs;
}
/** Every voxel of a blueprint (x fastest, then z, then y). */
export function decode(bp: Blueprint): Uint8Array {
  const [w, h, d] = bp.size, out = new Uint8Array(w * h * d);
  let i = 0;
  for (let r = 0; r + 1 < bp.data.length; r += 2) {
    out.fill(bp.data[r], i, i + bp.data[r + 1]);
    i += bp.data[r + 1];
  }
  return out;
}

/** Save what's between two corners (any order). */
export function capture(grid: VoxelGrid, a: P, b: P, name: string): Blueprint {
  const x0 = Math.min(a.x, b.x), y0 = Math.min(a.y, b.y), z0 = Math.min(a.z, b.z);
  const w = Math.abs(a.x - b.x) + 1, h = Math.abs(a.y - b.y) + 1, d = Math.abs(a.z - b.z) + 1;
  const v = new Uint8Array(w * h * d);
  let i = 0;
  for (let y = 0; y < h; y++) for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) v[i++] = grid.get(x0 + x, y0 + y, z0 + z);
  return { name, size: [w, h, d], data: encode(v) };
}

/** The blueprint turned clockwise (seen from above) by quarter turns. */
export function rotate(bp: Blueprint, turns: number): Blueprint {
  const t = ((Math.round(turns) % 4) + 4) % 4;
  if (t === 0) return { name: bp.name, size: [...bp.size] as Blueprint["size"], data: [...bp.data] };
  const [w, h, d] = bp.size, src = decode(bp), out = new Uint8Array(src.length);
  const nw = d, nd = w;
  for (let y = 0; y < h; y++) for (let z = 0; z < d; z++) for (let x = 0; x < w; x++)
    out[d - 1 - z + x * nw + y * nw * nd] = src[x + z * w + y * w * d];
  return rotate({ name: bp.name, size: [nw, h, nd], data: encode(out) }, t - 1);
}

/** Every voxel the blueprint puts down, with its lowest corner at `at`. */
export function voxelsOf(bp: Blueprint, at: P, turns = 0): { x: number; y: number; z: number; m: number }[] {
  const r = rotate(bp, turns), [w, h, d] = r.size, v = decode(r), out = [];
  let i = 0;
  for (let y = 0; y < h; y++) for (let z = 0; z < d; z++) for (let x = 0; x < w; x++, i++)
    if (v[i] && v[i] !== MATERIALS.bedrock) out.push({ x: at.x + x, y: at.y + y, z: at.z + z, m: v[i] });
  return out;
}

/** Put the blueprint in the world. Returns the chunks to redraw. */
export function place(grid: VoxelGrid, bp: Blueprint, at: P, turns = 0): string[] {
  const byMaterial = new Map<number, P[]>();
  for (const v of voxelsOf(bp, at, turns)) {
    if (!byMaterial.has(v.m)) byMaterial.set(v.m, []);
    byMaterial.get(v.m)!.push(v);
  }
  const keys = new Set<string>();
  for (const [m, list] of byMaterial) for (const k of grid.apply(list, m)) keys.add(k);
  return [...keys];
}

/** Read a blueprint from JSON (a file someone shared), checking it really is one. */
export function blueprintFromJSON(j: unknown): Blueprint {
  const bad = () => new Error("That isn't a blueprint (it needs a name, a size [width, height, depth] and its voxel data).");
  const o = j as Partial<Blueprint>;
  if (!o || typeof o.name !== "string" || !Array.isArray(o.size) || o.size.length !== 3 || !Array.isArray(o.data) || o.data.length % 2) throw bad();
  if (!o.size.every((n) => Number.isInteger(n) && n > 0 && n <= 1024)) throw bad();
  let total = 0;
  for (let i = 0; i < o.data.length; i++) {
    const n = o.data[i];
    if (!Number.isInteger(n) || n < 0 || (i % 2 === 0 ? n > 255 : n < 1)) throw bad();
    if (i % 2) total += n;
  }
  if (total !== o.size[0] * o.size[1] * o.size[2]) throw bad();
  return { name: o.name, size: [o.size[0], o.size[1], o.size[2]], data: [...o.data] };
}

/** The blueprint as something the path tool can sweep: its size and what's at each spot (bedrock counts as air). */
export function sweepable(bp: Blueprint): { size: [number, number, number]; get(x: number, y: number, z: number): number } {
  const [w, h, d] = bp.size, v = decode(bp);
  return {
    size: [w, h, d],
    get: (x, y, z) => {
      const m = x >= 0 && y >= 0 && z >= 0 && x < w && y < h && z < d ? v[x + z * w + y * w * d] : 0;
      return m === MATERIALS.bedrock ? 0 : m;
    },
  };
}
