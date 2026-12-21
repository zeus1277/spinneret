/**
 * Loom's voxel models: coloured cubes, like MagicaVoxel. A model is a palette (up to 255 colours), a voxel size in
 * metres, and the filled cells ("x,y,z" → palette index). Cell (x, y, z) fills [x, x+1] × [y, y+1] × [z, z+1]
 * voxels. Every tool is pure: it returns new data and leaves the old alone (that's undo).
 * Mirror on X copies a change to the cell at -1 - x, so the model is symmetric round x = 0.
 */
import type { Mesh, Vec } from "./mesh";

export type Cell = [number, number, number];
export type VoxelData = { size: number; palette: string[]; cells: Record<string, number> };

export const DEFAULT_PALETTE = [
  "#ffffff", "#c8c8c8", "#7d7f86", "#3a3b40", "#111111", "#a8503d", "#d9772b", "#f2c94c",
  "#6aa84f", "#2f7d4a", "#4a90d9", "#2f4f9e", "#8e5bb5", "#d45d8f", "#8a6a40", "#5a3d22",
];

export const newVoxels = (): VoxelData => ({ size: 1 / 16, palette: [...DEFAULT_PALETTE], cells: {} });
const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
const parse = (k: string) => k.split(",").map(Number) as Cell;
export const get = (v: VoxelData, x: number, y: number, z: number): number | undefined => v.cells[key(x, y, z)];
const mirrored = (c: Cell): Cell => [-1 - c[0], c[1], c[2]];
const withMirror = (list: Cell[], mirror: boolean) => (mirror ? [...list, ...list.map(mirrored)] : list);

/** Fill cells with a colour (null erases). */
export function setCells(v: VoxelData, list: Cell[], color: number | null, mirror = false): VoxelData {
  const cells = { ...v.cells };
  for (const c of withMirror(list, mirror)) {
    if (color === null) delete cells[key(...c)];
    else cells[key(...c)] = color;
  }
  return { ...v, cells };
}
/** Recolour cells that are already filled. */
export function paintCells(v: VoxelData, list: Cell[], color: number, mirror = false): VoxelData {
  const cells = { ...v.cells };
  for (const c of withMirror(list, mirror)) if (cells[key(...c)] !== undefined) cells[key(...c)] = color;
  return { ...v, cells };
}
/** Every cell of the box between two corners (any order). */
export function boxCells(a: Cell, b: Cell): Cell[] {
  const out: Cell[] = [];
  for (let x = Math.min(a[0], b[0]); x <= Math.max(a[0], b[0]); x++)
    for (let y = Math.min(a[1], b[1]); y <= Math.max(a[1], b[1]); y++)
      for (let z = Math.min(a[2], b[2]); z <= Math.max(a[2], b[2]); z++) out.push([x, y, z]);
  return out;
}
/** Recolour the voxels connected to a start voxel that share its colour. */
export function fill(v: VoxelData, start: Cell, color: number, mirror = false): VoxelData {
  const from = get(v, ...start);
  if (from === undefined) return v;
  const seen = new Set<string>([key(...start)]);
  const queue: Cell[] = [start];
  const out: Cell[] = [];
  while (queue.length && out.length < 200000) {
    const c = queue.shift()!;
    out.push(c);
    for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const n: Cell = [c[0] + dx, c[1] + dy, c[2] + dz];
      const k = key(...n);
      if (!seen.has(k) && v.cells[k] === from) {
        seen.add(k);
        queue.push(n);
      }
    }
  }
  return paintCells(v, out, color, mirror);
}

/**
 * Merged faces: in each slice, neighbouring visible faces of one colour join into rectangles. The face's `mat` is
 * its palette index. Positions are in metres.
 */
export function toMesh(v: VoxelData): Mesh {
  const keys = Object.keys(v.cells);
  const verts: Vec[] = [];
  const faces: Mesh["faces"] = [];
  if (!keys.length) return { verts, faces };
  const cells = keys.map(parse);
  const lo = [0, 1, 2].map((i) => Math.min(...cells.map((c) => c[i])));
  const hi = [0, 1, 2].map((i) => Math.max(...cells.map((c) => c[i])));
  const at = (p: number[]) => v.cells[key(p[0], p[1], p[2])];
  const vertIndex = new Map<string, number>();
  const vert = (p: number[]) => {
    const k = key(p[0], p[1], p[2]);
    let i = vertIndex.get(k);
    if (i === undefined) {
      i = verts.length;
      verts.push([p[0] * v.size, p[1] * v.size, p[2] * v.size]);
      vertIndex.set(k, i);
    }
    return i;
  };
  for (let d = 0; d < 3; d++) {
    const u = (d + 1) % 3, w = (d + 2) % 3;
    const W = hi[u] - lo[u] + 1, H = hi[w] - lo[w] + 1;
    for (const s of [1, -1]) {
      for (let i = lo[d]; i <= hi[d]; i++) {
        const mask = new Int32Array(W * H).fill(-1);
        for (let b = 0; b < H; b++) for (let a = 0; a < W; a++) {
          const p = [0, 0, 0];
          p[d] = i;
          p[u] = lo[u] + a;
          p[w] = lo[w] + b;
          const c = at(p);
          if (c === undefined) continue;
          p[d] = i + s;
          if (at(p) === undefined) mask[a + b * W] = c;
        }
        for (let b = 0; b < H; b++) for (let a = 0; a < W; ) {
          const c = mask[a + b * W];
          if (c < 0) {
            a++;
            continue;
          }
          let wd = 1;
          while (a + wd < W && mask[a + wd + b * W] === c) wd++;
          let ht = 1;
          grow: while (b + ht < H) {
            for (let k = 0; k < wd; k++) if (mask[a + k + (b + ht) * W] !== c) break grow;
            ht++;
          }
          for (let y = 0; y < ht; y++) for (let k = 0; k < wd; k++) mask[a + k + (b + y) * W] = -1;
          const plane = i + (s > 0 ? 1 : 0);
          const corner = (da: number, db: number) => {
            const p = [0, 0, 0];
            p[d] = plane;
            p[u] = lo[u] + a + da;
            p[w] = lo[w] + b + db;
            return p;
          };
          const quad = [corner(0, 0), corner(wd, 0), corner(wd, ht), corner(0, ht)];
          const order = s > 0 ? [0, 1, 2, 3] : [0, 3, 2, 1];
          faces.push({ v: order.map((k) => vert(quad[k])), mat: c, corners: order.map((k) => quad[k]) } as Mesh["faces"][0]);
          a += wd;
        }
      }
    }
  }
  // No T-junctions: where a big face's edge passes a corner of smaller faces, put that corner in the big face too,
  // so the edges match up and no cracks show.
  for (const f of faces as (Mesh["faces"][0] & { corners: number[][] })[]) {
    const out: number[] = [];
    const n = f.corners.length;
    for (let k = 0; k < n; k++) {
      const p = f.corners[k], q = f.corners[(k + 1) % n];
      out.push(f.v[k]);
      const ax = [0, 1, 2].find((i) => p[i] !== q[i])!;
      const step = Math.sign(q[ax] - p[ax]);
      for (let t = p[ax] + step; t !== q[ax]; t += step) {
        const r = [...p];
        r[ax] = t;
        const i = vertIndex.get(key(r[0], r[1], r[2]));
        if (i !== undefined) out.push(i);
      }
    }
    f.v = out;
    delete (f as { corners?: number[][] }).corners;
  }
  return { verts, faces };
}

/** Triangles with a colour per vertex, ready to draw or export (flat faces, so each face has its own corners). */
export function evaluate(v: VoxelData): { positions: number[]; normals: number[]; colors: number[]; indices: number[] } {
  const m = toMesh(v);
  const positions: number[] = [], normals: number[] = [], colors: number[] = [], indices: number[] = [];
  const rgb = v.palette.map(hexToLinear);
  for (const f of m.faces) {
    // the face's normal from its first corner turn (its corners are all on one rectangle)
    let n: Vec = [0, 0, 0];
    for (let k = 1; k + 1 < f.v.length && Math.hypot(...n) < 1e-12; k++) n = cross(sub(m.verts[f.v[k]], m.verts[f.v[0]]), sub(m.verts[f.v[k + 1]], m.verts[f.v[0]]));
    const l = Math.hypot(...n) || 1;
    const base = positions.length / 3;
    for (const i of f.v) {
      positions.push(...m.verts[i]);
      normals.push(n[0] / l, n[1] / l, n[2] / l);
      colors.push(...(rgb[f.mat] ?? [1, 1, 1]));
    }
    for (let k = 1; k + 1 < f.v.length; k++) indices.push(base, base + k, base + k + 1);
  }
  return { positions, normals, colors, indices };
}
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
export function hexToLinear(hex: string): [number, number, number] {
  const n = parseInt(hex.replace("#", "").slice(0, 6).padEnd(6, "0"), 16);
  return [toLinear(((n >> 16) & 255) / 255), toLinear(((n >> 8) & 255) / 255), toLinear((n & 255) / 255)];
}

/** Read a MagicaVoxel / Goxel .vox file (its first model). MagicaVoxel's z is up; here y is up. */
export function importVox(bytes: Uint8Array): VoxelData {
  const bad = () => new Error("That isn't a .vox file (MagicaVoxel or Goxel).");
  const text = (o: number) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
  const u32 = (o: number) => bytes[o] | (bytes[o + 1] << 8) | (bytes[o + 2] << 16) | (bytes[o + 3] << 24);
  if (bytes.length < 20 || text(0) !== "VOX ") throw bad();
  let palette: string[] | null = null;
  let voxels: [number, number, number, number][] | null = null;
  let size = [0, 0, 0];
  // walk every chunk (MAIN's children follow its 12-byte header)
  const walk = (start: number, end: number) => {
    let o = start;
    while (o + 12 <= end) {
      const id = text(o), content = u32(o + 4), children = u32(o + 8);
      const c = o + 12;
      if (c + content > bytes.length) throw bad();
      if (id === "SIZE" && !voxels) size = [u32(c), u32(c + 4), u32(c + 8)];
      if (id === "XYZI" && !voxels) {
        const n = u32(c);
        voxels = [];
        for (let i = 0; i < n; i++) voxels.push([bytes[c + 4 + i * 4], bytes[c + 5 + i * 4], bytes[c + 6 + i * 4], bytes[c + 7 + i * 4]]);
      }
      if (id === "RGBA") {
        palette = [];
        for (let i = 0; i < 255; i++) palette.push("#" + [0, 1, 2].map((k) => bytes[c + i * 4 + k].toString(16).padStart(2, "0")).join(""));
      }
      if (children) walk(c + content, c + content + children);
      o = c + content + children;
    }
  };
  if (text(8) !== "MAIN") throw bad();
  walk(8, bytes.length);
  if (!voxels) throw bad();
  void size;
  // colour index i (1–255) is palette entry i - 1; keep only the colours used
  const used = new Map<number, number>();
  const out: VoxelData = { size: 1 / 16, palette: [], cells: {} };
  for (const [x, y, z, ci] of voxels as [number, number, number, number][]) {
    if (!used.has(ci)) {
      used.set(ci, out.palette.length);
      out.palette.push(palette ? (palette as string[])[ci - 1] ?? "#c8c8c8" : grey(ci));
    }
    out.cells[key(x, z, -1 - y)] = used.get(ci)!;
  }
  return out;
}
const grey = (i: number) => {
  const g = (40 + ((i * 37) % 200)).toString(16).padStart(2, "0");
  return `#${g}${g}${g}`;
};
