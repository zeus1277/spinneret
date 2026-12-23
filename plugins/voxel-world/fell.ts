/**
 * Felling trees: when the wood holding part of a tree up is cut through, the part with nothing under it
 * comes down. Thick wood (trunk pieces) drops as its wood; thin wood (branches) drops as sticks. Leaves that
 * are no longer near any standing wood fade away after a while (unless someone breaks them first).
 */
import type { Voxel } from "./grid";

export interface Grid {
  get(x: number, y: number, z: number): number;
}

export interface Felled {
  /** Every voxel of wood that comes down. */
  voxels: Voxel[];
  /** How many voxels of each wood were thick (trunk) and thin (branches). */
  wood: Map<number, { thick: number; thin: number }>;
  /** The middle of it, for dropping things. */
  centre: { x: number; y: number; z: number };
}

const N6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const N26: number[][] = [];
for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) if (dx || dy || dz) N26.push([dx, dy, dz]);
const key = (x: number, y: number, z: number) => `${x},${y},${z}`;

/**
 * The pieces of wood near `removed` that no longer touch the ground. Wood counts as joined when voxels
 * touch at all (corners too, since branches go diagonally); it's held up when any of it sits on or against
 * something solid that isn't wood or leaves. Pieces bigger than `limit` are left alone (a wooden building).
 */
export function findFelled(grid: Grid, removed: Voxel[], isWood: (m: number) => boolean, isLeaf: (m: number) => boolean, isSolid: (m: number) => boolean, limit = 30000): Felled[] {
  const seen = new Set<string>();
  const out: Felled[] = [];
  for (const r of removed)
    for (const [dx, dy, dz] of N26) {
      const sx = r.x + dx, sy = r.y + dy, sz = r.z + dz;
      const k0 = key(sx, sy, sz);
      if (seen.has(k0) || !isWood(grid.get(sx, sy, sz))) continue;
      // Walk this piece of wood.
      const piece: Voxel[] = [];
      const stack: Voxel[] = [{ x: sx, y: sy, z: sz }];
      seen.add(k0);
      let held = false, tooBig = false;
      while (stack.length) {
        const v = stack.pop()!;
        piece.push(v);
        if (piece.length > limit) {
          tooBig = true;
          break;
        }
        for (const [ax, ay, az] of N6) {
          const m = grid.get(v.x + ax, v.y + ay, v.z + az);
          if (m && !isWood(m) && !isLeaf(m) && isSolid(m)) held = true;
        }
        for (const [ax, ay, az] of N26) {
          const x = v.x + ax, y = v.y + ay, z = v.z + az;
          const k = key(x, y, z);
          if (seen.has(k) || !isWood(grid.get(x, y, z))) continue;
          seen.add(k);
          stack.push({ x, y, z });
        }
      }
      if (held || tooBig) continue;
      // Thick or thin: thin wood has at most two wood neighbours (a line), trunks have more.
      const inPiece = new Set(piece.map((v) => key(v.x, v.y, v.z)));
      const wood = new Map<number, { thick: number; thin: number }>();
      let cx = 0, cy = 0, cz = 0;
      for (const v of piece) {
        let around = 0;
        for (const [ax, ay, az] of N6) if (inPiece.has(key(v.x + ax, v.y + ay, v.z + az))) around++;
        const m = grid.get(v.x, v.y, v.z);
        const w = wood.get(m) ?? { thick: 0, thin: 0 };
        if (around > 2) w.thick++;
        else w.thin++;
        wood.set(m, w);
        cx += v.x;
        cy += v.y;
        cz += v.z;
      }
      out.push({ voxels: piece, wood, centre: { x: cx / piece.length, y: cy / piece.length, z: cz / piece.length } });
    }
  return out;
}

/**
 * Leaves in the box that are more than `reach` voxels (through other leaves) from any wood: the ones that
 * fade. Leaves touching wood, or close to it through a chain of leaves, stay. Wood a little outside the box
 * counts too (a neighbouring tree's leaves don't fade).
 */
export function strandedLeaves(grid: Grid, box: { min: Voxel; max: Voxel }, isWood: (m: number) => boolean, isLeaf: (m: number) => boolean, reach = 14): Voxel[] {
  const min = { x: box.min.x - reach, y: box.min.y - reach, z: box.min.z - reach };
  const max = { x: box.max.x + reach, y: box.max.y + reach, z: box.max.z + reach };
  const sx = max.x - min.x + 1, sy = max.y - min.y + 1, sz = max.z - min.z + 1;
  const at = (x: number, y: number, z: number) => x - min.x + (z - min.z) * sx + (y - min.y) * sx * sz;
  const dist = new Int16Array(sx * sy * sz).fill(-1);
  const queue: number[] = [];
  // Start from every wood voxel in the box.
  for (let y = min.y; y <= max.y; y++)
    for (let z = min.z; z <= max.z; z++)
      for (let x = min.x; x <= max.x; x++)
        if (isWood(grid.get(x, y, z))) {
          dist[at(x, y, z)] = 0;
          queue.push(x, y, z);
        }
  for (let q = 0; q < queue.length; q += 3) {
    const x = queue[q], y = queue[q + 1], z = queue[q + 2];
    const d = dist[at(x, y, z)];
    if (d >= reach) continue;
    for (const [ax, ay, az] of N26) {
      const nx = x + ax, ny = y + ay, nz = z + az;
      if (nx < min.x || ny < min.y || nz < min.z || nx > max.x || ny > max.y || nz > max.z) continue;
      const i = at(nx, ny, nz);
      if (dist[i] !== -1 || !isLeaf(grid.get(nx, ny, nz))) continue;
      dist[i] = d + 1;
      queue.push(nx, ny, nz);
    }
  }
  const out: Voxel[] = [];
  for (let y = box.min.y; y <= box.max.y; y++)
    for (let z = box.min.z; z <= box.max.z; z++)
      for (let x = box.min.x; x <= box.max.x; x++) if (dist[at(x, y, z)] === -1 && isLeaf(grid.get(x, y, z))) out.push({ x, y, z });
  return out;
}
