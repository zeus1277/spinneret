/**
 * Item models: what an item looks like, as a voxel model (little coloured cubes, the kind Loom makes). One model is
 * used everywhere the item shows: in your hand, lying on the ground, and as its picture in the inventory.
 * `ItemModels.load("iron_pick", "models/items/iron_pick.loom")` reads a model saved in Loom; saving it again in Loom
 * and pressing Play shows the change.
 */
import * as THREE from "three";
import { loadText } from "../resources";

/**
 * A voxel model: the size of one cube (metres), a palette of colours, and the filled cubes ("x,y,z" → colour number,
 * 1 = the palette's first colour). (Loom files number colours from 0; modelFromLoom turns them into these.)
 */
export type VoxelModel = { size: number; palette: string[]; cells: Record<string, number> };

const models = new Map<string, VoxelModel>();
const geometries = new Map<string, THREE.BufferGeometry>();
const icons = new Map<string, string>();
let version = 0;

const parseCell = (k: string) => k.split(",").map(Number) as [number, number, number];

/** The cubes' bounds: lowest corner and size, in cubes. */
export function modelBounds(m: VoxelModel): { min: [number, number, number]; size: [number, number, number] } {
  const keys = Object.keys(m.cells);
  if (!keys.length) return { min: [0, 0, 0], size: [0, 0, 0] };
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const k of keys) {
    const c = parseCell(k);
    for (let i = 0; i < 3; i++) {
      lo[i] = Math.min(lo[i], c[i]);
      hi[i] = Math.max(hi[i], c[i] + 1);
    }
  }
  return { min: lo as [number, number, number], size: [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]] };
}

/**
 * A model from a Loom file (its text, or the parsed file): every voxel object in it, placed where it is in the file
 * (objects with other cube sizes are fitted to the first one's). Null if it has no voxel objects.
 */
export function modelFromLoom(file: string | { objects?: unknown[] }): VoxelModel | null {
  const doc = typeof file === "string" ? (JSON.parse(file) as { objects?: unknown[] }) : file;
  type Obj = { position?: number[]; voxels?: { size: number; palette: string[]; cells: Record<string, number> } };
  const objs = ((doc.objects ?? []) as Obj[]).filter((o) => o?.voxels && typeof o.voxels.size === "number" && o.voxels.cells);
  if (!objs.length) return null;
  const size = objs[0].voxels!.size;
  const palette: string[] = [];
  const colourOf = new Map<string, number>();
  const cells: Record<string, number> = {};
  for (const o of objs) {
    const v = o.voxels!;
    const k = v.size / size;
    const off = (o.position ?? [0, 0, 0]).map((p) => Math.round(p / size));
    for (const [key, ci] of Object.entries(v.cells)) {
      const hex = v.palette[ci] ?? "#ff00ff"; // Loom numbers its colours from 0
      let n = colourOf.get(hex);
      if (n === undefined) {
        palette.push(hex);
        n = palette.length; // 1-based, like Loom
        colourOf.set(hex, n);
      }
      const [x, y, z] = parseCell(key);
      // a bigger cube fills several of ours
      for (let a = 0; a < Math.max(1, Math.round(k)); a++)
        for (let b = 0; b < Math.max(1, Math.round(k)); b++)
          for (let c = 0; c < Math.max(1, Math.round(k)); c++) cells[`${Math.floor(x * k) + a + off[0]},${Math.floor(y * k) + b + off[1]},${Math.floor(z * k) + c + off[2]}`] = n;
    }
  }
  return { size, palette, cells };
}

/** A colour index (1-based, as Loom saves them) → its colour. */
const colourAt = (m: VoxelModel, i: number) => m.palette[i - 1] ?? "#ff00ff";

const FACES: { n: [number, number, number]; c: [number, number, number][]; shade: number }[] = [
  { n: [1, 0, 0], c: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], shade: 0.8 },
  { n: [-1, 0, 0], c: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]], shade: 0.8 },
  { n: [0, 1, 0], c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], shade: 1 },
  { n: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], shade: 0.55 },
  { n: [0, 0, 1], c: [[1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]], shade: 0.9 },
  { n: [0, 0, -1], c: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]], shade: 0.7 },
];

/**
 * The model as a mesh's geometry (metres, coloured corners): centred across and front to back, standing on y = 0.
 * Hidden faces between cubes are left out.
 */
export function modelGeometry(m: VoxelModel): THREE.BufferGeometry {
  const { min, size } = modelBounds(m);
  const s = m.size;
  const cx = min[0] + size[0] / 2, cz = min[2] + size[2] / 2;
  const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [];
  const c = new THREE.Color();
  for (const [key, ci] of Object.entries(m.cells)) {
    const [x, y, z] = parseCell(key);
    c.set(colourAt(m, ci));
    for (const f of FACES) {
      if (m.cells[`${x + f.n[0]},${y + f.n[1]},${z + f.n[2]}`] !== undefined) continue;
      const base = pos.length / 3;
      for (const [a, b, d] of f.c) {
        pos.push((x + a - cx) * s, (y + b - min[1]) * s, (z + d - cz) * s);
        nor.push(...f.n);
        col.push(c.r * f.shade, c.g * f.shade, c.b * f.shade);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

const shadeHex = (hex: string, k: number) => {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  return "#" + new THREE.Color().setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l * k))).getHexString();
};

/**
 * A picture of the model (a PNG data URL), `px` pixels square. Flat models (tools, ingots…) are drawn face on, like
 * a block game's item sprites; chunky ones (blocks, chests) as a little 3/4 view. Null where there's no canvas.
 */
export function modelIcon(m: VoxelModel, px = 64): string | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = px;
  const g = canvas.getContext("2d");
  if (!g) return null;
  g.imageSmoothingEnabled = false;
  const { min, size } = modelBounds(m);
  if (!size[0]) return null;
  const cells = Object.entries(m.cells).map(([k, ci]) => [...parseCell(k), ci] as [number, number, number, number]);
  const flat = size[2] <= Math.max(2, Math.min(size[0], size[1]) / 4);
  if (flat) {
    // face on: the frontmost cube of each column, with a dark outline and a light edge, like a sprite
    const span = Math.max(size[0], size[1]);
    const cell = Math.floor((px * 0.9) / span);
    const ox = Math.floor((px - cell * size[0]) / 2), oy = Math.floor((px - cell * size[1]) / 2);
    const front = new Map<string, [number, number]>(); // "x,y" → [z, colour]
    for (const [x, y, z, ci] of cells) {
      const k = `${x},${y}`;
      const f = front.get(k);
      if (!f || z > f[0]) front.set(k, [z, ci]);
    }
    const has = (x: number, y: number) => front.has(`${x},${y}`);
    for (const [k, [, ci]] of front) {
      const [x, y] = k.split(",").map(Number);
      const sx = ox + (x - min[0]) * cell, sy = oy + (min[1] + size[1] - 1 - y) * cell;
      const hex = colourAt(m, ci);
      // lit from the top left: lighter where there's nothing above or to the left, darker below or right
      const k2 = !has(x, y + 1) || !has(x - 1, y) ? 1.18 : !has(x, y - 1) || !has(x + 1, y) ? 0.78 : 1;
      g.fillStyle = shadeHex(hex, k2);
      g.fillRect(sx, sy, cell, cell);
    }
    // an outline round the whole sprite
    g.globalCompositeOperation = "destination-over";
    g.fillStyle = "rgba(0,0,0,0.55)";
    for (const k of front.keys()) {
      const [x, y] = k.split(",").map(Number);
      const sx = ox + (x - min[0]) * cell, sy = oy + (min[1] + size[1] - 1 - y) * cell;
      g.fillRect(sx - 1, sy - 1, cell + 2, cell + 2);
    }
    g.globalCompositeOperation = "source-over";
    return canvas.toDataURL();
  }
  // a 3/4 view: each cube's top, left and right faces, drawn back to front, fitted to the picture
  const raw = (x: number, y: number, z: number): [number, number] => [(x - z) * 0.866, (x + z) * 0.5 - y];
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y, z] of cells)
    for (let a = 0; a < 2; a++)
      for (let b = 0; b < 2; b++)
        for (let c = 0; c < 2; c++) {
          const [sx, sy] = raw(x + a, y + b, z + c);
          x0 = Math.min(x0, sx), x1 = Math.max(x1, sx), y0 = Math.min(y0, sy), y1 = Math.max(y1, sy);
        }
  const fit = (px * 0.92) / Math.max(x1 - x0, y1 - y0);
  const mx = (px - (x1 - x0) * fit) / 2, my = (px - (y1 - y0) * fit) / 2;
  const at = (x: number, y: number, z: number): [number, number] => {
    const [sx, sy] = raw(x, y, z);
    return [mx + (sx - x0) * fit, my + (sy - y0) * fit];
  };
  const filled = (x: number, y: number, z: number) => m.cells[`${x},${y},${z}`] !== undefined;
  cells.sort((a, b) => a[1] - b[1] || a[0] + a[2] - (b[0] + b[2]));
  const poly = (pts: [number, number][], fill: string) => {
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (const p of pts.slice(1)) g.lineTo(p[0], p[1]);
    g.closePath();
    g.fillStyle = fill;
    g.fill();
    g.strokeStyle = fill;
    g.lineWidth = 0.6;
    g.stroke();
  };
  for (const [x, y, z, ci] of cells) {
    const hex = colourAt(m, ci);
    if (!filled(x, y + 1, z)) poly([at(x, y + 1, z), at(x + 1, y + 1, z), at(x + 1, y + 1, z + 1), at(x, y + 1, z + 1)], shadeHex(hex, 1.12));
    if (!filled(x, y, z + 1)) poly([at(x, y, z + 1), at(x + 1, y, z + 1), at(x + 1, y + 1, z + 1), at(x, y + 1, z + 1)], shadeHex(hex, 0.82));
    if (!filled(x + 1, y, z)) poly([at(x + 1, y, z), at(x + 1, y, z + 1), at(x + 1, y + 1, z + 1), at(x + 1, y + 1, z)], shadeHex(hex, 0.64));
  }
  return canvas.toDataURL();
}

/** The game's item models, by item id. */
export const ItemModels = {
  /** Give an item a model. */
  set(id: string, model: VoxelModel): void {
    models.set(id, model);
    geometries.get(id)?.dispose();
    geometries.delete(id);
    icons.delete(id);
    version++;
  },
  get(id: string): VoxelModel | null {
    return models.get(id) ?? null;
  },
  has(id: string): boolean {
    return models.has(id);
  },
  /** Every item that has a model. */
  list(): string[] {
    return [...models.keys()];
  },
  /** Read an item's model from a Loom file (`.loom`). Resolves to the model, or null if the file has no voxel model. */
  async load(id: string, path: string): Promise<VoxelModel | null> {
    const m = modelFromLoom(await loadText(path));
    if (m) ItemModels.set(id, m);
    return m;
  },
  /** The item's model as a mesh geometry (shared and kept; don't dispose it), or null. */
  geometry(id: string): THREE.BufferGeometry | null {
    const m = models.get(id);
    if (!m) return null;
    let g = geometries.get(id);
    if (!g) geometries.set(id, (g = modelGeometry(m)));
    return g;
  },
  /** The item's picture (a PNG data URL, kept), or null. */
  icon(id: string, px = 64): string | null {
    const m = models.get(id);
    if (!m) return null;
    const k = `${id}@${px}`;
    let i = icons.get(k);
    if (i === undefined) {
      i = modelIcon(m, px) ?? "";
      if (i) icons.set(k, i);
    }
    return i || null;
  },
  /** Goes up every time a model changes (so pictures and meshes know to be made again). */
  get version(): number {
    return version;
  },
  clear(): void {
    for (const g of geometries.values()) g.dispose();
    models.clear();
    geometries.clear();
    icons.clear();
    version++;
  },
};
