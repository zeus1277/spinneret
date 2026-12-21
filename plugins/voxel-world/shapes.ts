/**
 * Shape tools: each returns the list of voxels (voxel coordinates) that make a shape. The world fills them
 * with a material, or removes them. All corners are inclusive and can be given in any order.
 */
import type { Voxel } from "./grid";

type P = { x: number; y: number; z: number };
const r = (p: P) => ({ x: Math.round(p.x), y: Math.round(p.y), z: Math.round(p.z) });

/** A ball of voxels within `radius` of a point (a round brush). */
export function sphere(center: P, radius: number): Voxel[] {
  const c = r(center), out: Voxel[] = [], n = Math.ceil(radius);
  for (let y = -n; y <= n; y++) for (let z = -n; z <= n; z++) for (let x = -n; x <= n; x++)
    if (x * x + y * y + z * z <= radius * radius + 1e-9) out.push({ x: c.x + x, y: c.y + y, z: c.z + z });
  return out;
}

/** A cube of voxels `radius` out from a point each way (a square brush). */
export function cube(center: P, radius: number): Voxel[] {
  const c = r(center), n = Math.round(radius);
  return box({ x: c.x - n, y: c.y - n, z: c.z - n }, { x: c.x + n, y: c.y + n, z: c.z + n });
}

/** A box between two corners. `hollow` keeps only its outside shell. */
export function box(a: P, b: P, opts: { hollow?: boolean } = {}): Voxel[] {
  const A = r(a), B = r(b), out: Voxel[] = [];
  const [x0, x1] = [Math.min(A.x, B.x), Math.max(A.x, B.x)], [y0, y1] = [Math.min(A.y, B.y), Math.max(A.y, B.y)], [z0, z1] = [Math.min(A.z, B.z), Math.max(A.z, B.z)];
  for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    if (opts.hollow && x > x0 && x < x1 && y > y0 && y < y1 && z > z0 && z < z1) continue;
    out.push({ x, y, z });
  }
  return out;
}

/** A one-voxel-thick wall along the straight line from a to b (seen from above), from the lower y to the higher. */
export function wall(a: P, b: P): Voxel[] {
  const A = r(a), B = r(b), out: Voxel[] = [];
  const dx = B.x - A.x, dz = B.z - A.z, sx = Math.sign(dx), sz = Math.sign(dz);
  const off = (x: number, z: number) => Math.abs((x - A.x) * dz - (z - A.z) * dx); // distance from the line (scaled)
  const line: { x: number; z: number }[] = [{ x: A.x, z: A.z }];
  let x = A.x, z = A.z;
  while (x !== B.x || z !== B.z) {
    if (x !== B.x && (z === B.z || off(x + sx, z) <= off(x, z + sz))) x += sx;
    else z += sz;
    line.push({ x, z });
  }
  for (let y = Math.min(A.y, B.y); y <= Math.max(A.y, B.y); y++) for (const p of line) out.push({ x: p.x, y, z: p.z });
  return out;
}

/** An upright cylinder standing on `base` (its centre), so many voxels high. `hollow` makes a round tower wall. */
export function cylinder(base: P, radius: number, height: number, opts: { hollow?: boolean } = {}): Voxel[] {
  const c = r(base), out: Voxel[] = [], n = Math.ceil(radius);
  const outer = (radius + 0.5) ** 2, inner = (radius - 0.5) ** 2;
  for (let y = 0; y < Math.max(1, Math.round(height)); y++) for (let z = -n; z <= n; z++) for (let x = -n; x <= n; x++) {
    const d = x * x + z * z;
    if (d <= outer && !(opts.hollow && d <= inner)) out.push({ x: c.x + x, y: c.y + y, z: c.z + z });
  }
  return out;
}

/** A cone standing on `base` (its centre), narrowing to one voxel at the top. Good for tower roofs. */
export function cone(base: P, radius: number, height: number): Voxel[] {
  const c = r(base), out: Voxel[] = [], n = Math.ceil(radius), h = Math.max(1, Math.round(height));
  for (let y = 0; y < h; y++) {
    const ry = h === 1 ? 0 : (radius * (h - 1 - y)) / (h - 1);
    for (let z = -n; z <= n; z++) for (let x = -n; x <= n; x++) if (x * x + z * z <= (ry + 0.5) ** 2) out.push({ x: c.x + x, y: c.y + y, z: c.z + z });
  }
  return out;
}

/**
 * A sloped (gable) roof over the rectangle between two corners, starting at the lower corner's height. It rises
 * one voxel per voxel from both long edges to a ridge along the middle, two voxels thick so it has no cracks.
 */
export function roof(a: P, b: P): Voxel[] {
  const A = r(a), B = r(b), out: Voxel[] = [];
  const [x0, x1] = [Math.min(A.x, B.x), Math.max(A.x, B.x)], [z0, z1] = [Math.min(A.z, B.z), Math.max(A.z, B.z)];
  const base = Math.min(A.y, B.y);
  const ridgeAlongZ = z1 - z0 >= x1 - x0;
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    const t = ridgeAlongZ ? Math.min(x - x0, x1 - x) : Math.min(z - z0, z1 - z);
    out.push({ x, y: base + t, z });
    if (t > 0) out.push({ x, y: base + t - 1, z });
  }
  return out;
}
