/**
 * Trees, voxel by voxel (0.25 m), shaped like real trees in Minecraft's kinds: trunks that taper, branches
 * that split and thin out, and leaves in loose, uneven clumps at the branch ends.
 *
 * A tree is a list of voxels relative to the middle of the trunk's bottom voxel (x and z across, y up,
 * 0 = the first voxel above the ground), packed four numbers each: x, y, z, material.
 */
export const TREE_SHAPES = ["oak", "big_oak", "birch", "dark_oak", "spruce", "tall_spruce", "acacia", "jungle", "jungle_bush", "swamp_oak"] as const;
export type TreeShape = (typeof TREE_SHAPES)[number];

/** Voxels per metre. */
const V = 4;

export function treeShape(shape: TreeShape, rnd: (i: number) => number, wood: number, leaves: number, height?: number): Int16Array {
  const cells = new Map<number, number>(); // packed position → material
  const key = (x: number, y: number, z: number) => (x + 512) * 1048576 + (y + 64) * 1024 + (z + 512);
  const putWood = (x: number, y: number, z: number) => cells.set(key(x, y, z), wood);
  const putLeaf = (x: number, y: number, z: number) => {
    const k = key(x, y, z);
    if (!cells.has(k)) cells.set(k, leaves);
  };
  let n = 0;
  const next = () => rnd(n++);
  const range = (lo: number, hi: number) => lo + next() * (hi - lo);
  /** A tiny hash for leaf gaps, so clumps look the same each time without using up random numbers. */
  const salt = Math.floor(rnd(999) * 1e6);
  const speck = (x: number, y: number, z: number) => {
    let h = (x * 374761393 + y * 668265263 + z * 1274126177 + salt) | 0;
    h = Math.imul(h ^ (h >>> 13), 1103515245);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const metres = (lo: number, hi: number) => (height ? height * range(0.9, 1.1) : range(lo, hi));

  /** A round trunk from y0 to y1, radius r0 at the bottom to r1 at the top (voxels), centred on (cx, cz). */
  const trunk = (cx: number, cz: number, y0: number, y1: number, r0: number, r1: number) => {
    for (let y = y0; y < y1; y++) {
      const r = r0 + (r1 - r0) * ((y - y0) / Math.max(1, y1 - y0));
      const R = Math.ceil(r) + 1;
      for (let dx = -R; dx <= R; dx++)
        for (let dz = -R; dz <= R; dz++) if ((dx - cx) ** 2 + (dz - cz) ** 2 <= r * r) putWood(dx, y, dz);
    }
  };
  /** A branch: a line of wood from a to b, thicker near its start when `thick`. Returns its end. */
  const branch = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, thick = false) => {
    const len = Math.hypot(bx - ax, by - ay, bz - az);
    const steps = Math.max(1, Math.ceil(len * 1.5));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = Math.round(ax + (bx - ax) * t), y = Math.round(ay + (by - ay) * t), z = Math.round(az + (bz - az) * t);
      putWood(x, y, z);
      if (thick && t < 0.6) {
        putWood(x + 1, y, z);
        putWood(x, y, z + 1);
        putWood(x, y - 1, z);
      }
    }
    return [bx, by, bz] as const;
  };
  /** A clump of leaves: a lumpy ball, flatter than it is wide, with gaps you can see through. */
  const clump = (cx: number, cy: number, cz: number, rx: number, ry: number, density = 0.82) => {
    const RX = Math.ceil(rx), RY = Math.ceil(ry);
    for (let dx = -RX; dx <= RX; dx++)
      for (let dy = -RY; dy <= RY; dy++)
        for (let dz = -RX; dz <= RX; dz++) {
          const x = Math.round(cx) + dx, y = Math.round(cy) + dy, z = Math.round(cz) + dz;
          const d = (dx * dx + dz * dz) / (rx * rx) + (dy * dy) / (ry * ry);
          if (d > 0.75 + speck(x, y, z) * 0.5) continue; // ragged edges
          if (speck(z, x, y) > density + (1 - d) * 0.15) continue; // gaps, fewer in the middle
          putLeaf(x, y, z);
        }
  };
  /** Branches spreading from near the top of the trunk, each ending in a clump; some split once more. */
  const crown = (topY: number, count: number, reach: number, rise: number, clumpR: number, flat = 0.7, startAngle = range(0, Math.PI * 2)) => {
    for (let i = 0; i < count; i++) {
      const a = startAngle + (i / count) * Math.PI * 2 + range(-0.4, 0.4);
      const from = Math.round(topY - range(0, rise * 0.8));
      const len = reach * range(0.7, 1.15);
      const [ex, ey, ez] = branch(0, from, 0, Math.cos(a) * len, from + rise * range(0.6, 1.2), Math.sin(a) * len, len > 9);
      clump(ex, ey + 1, ez, clumpR * range(0.85, 1.15), clumpR * flat);
      if (len > 7 && next() < 0.6) {
        const b = a + range(-0.9, 0.9);
        const sx = ex * 0.6, sy = from + (ey - from) * 0.6, sz = ez * 0.6;
        const [fx, fy, fz] = branch(sx, sy, sz, sx + Math.cos(b) * len * 0.5, sy + 2, sz + Math.sin(b) * len * 0.5);
        clump(fx, fy + 1, fz, clumpR * 0.8, clumpR * 0.8 * flat);
      }
    }
  };
  /** Vines: strands of leaves hanging down from a canopy. */
  /**
   * Vines: strands of leaves hanging from the underside of the crown's outer edge (found by looking in from outside,
   * at `count` places around the tree), 1–4 m long, swaying with the leaves.
   */
  const vines = (cy: number, r: number, count: number) => {
    for (let i = 0; i < count; i++) {
      const a = range(0, Math.PI * 2);
      for (let d = Math.round(r * 1.6); d >= Math.round(r * 0.3); d--) {
        const x = Math.round(Math.cos(a) * d), z = Math.round(Math.sin(a) * d);
        let low = Infinity;
        for (let y = Math.round(cy) - 10; y <= Math.round(cy) + 14; y++) if (cells.get(key(x, y, z)) === leaves) { low = y; break; }
        if (low === Infinity) continue;
        const len = Math.round(range(4, 16));
        for (let k = 1; k <= len && !cells.has(key(x, low - k, z)); k++) putLeaf(x, low - k, z);
        break;
      }
    }
  };

  switch (shape) {
    case "oak": {
      const h = Math.round(metres(4, 6) * V);
      trunk(0, 0, 0, h, 1.7, 1.1);
      crown(h, Math.round(range(3, 5)), range(5, 8), range(3, 5), range(4.5, 6));
      clump(0, h + 3, 0, range(5, 6.5), range(3.5, 4.5));
      break;
    }
    case "big_oak": {
      const h = Math.round(metres(8, 12) * V);
      trunk(0, 0, 0, h, 2.6, 1.3);
      for (let layer = 0; layer < 3; layer++) crown(Math.round(h * (0.55 + layer * 0.2)), 3, range(9, 14) - layer * 2, range(4, 7), range(5.5, 7.5), 0.7, layer * 1.3);
      clump(0, h + 3, 0, 7, 5);
      break;
    }
    case "birch": {
      const h = Math.round(metres(5, 7) * V);
      trunk(0, 0, 0, h, 1.2, 0.8);
      for (let y = Math.round(h * 0.55); y < h; y += 3) {
        const a = range(0, Math.PI * 2), len = range(2, 4);
        const [ex, ey, ez] = branch(0, y, 0, Math.cos(a) * len, y + 2, Math.sin(a) * len);
        clump(ex, ey, ez, range(3, 4), range(3, 4));
      }
      clump(0, h + 1, 0, 4.5, 6, 0.85);
      break;
    }
    case "dark_oak": {
      const h = Math.round(metres(6, 8) * V);
      trunk(0, 0, 0, h, 3, 2.3);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + range(-0.3, 0.3);
        branch(0, 3, 0, Math.cos(a) * 4.5, 0, Math.sin(a) * 4.5, true); // roots
      }
      crown(h, 5, range(9, 12), 3, range(6.5, 8), 0.55);
      clump(0, h + 2, 0, 9, 4.5, 0.9);
      vines(h, 10, 6); // a few, in the dark forest
      break;
    }
    case "spruce":
    case "tall_spruce": {
      const tall = shape === "tall_spruce";
      const h = Math.round(metres(tall ? 10 : 6, tall ? 15 : 9) * V);
      trunk(0, 0, 0, h, tall ? 1.8 : 1.4, 0.6);
      // Tiers of short drooping branches, longest at the bottom: the cone. Needles along each.
      const first = Math.round(h * (tall ? 0.45 : 0.18));
      for (let y = first; y < h; y += tall ? 4 : 3) {
        const t = (h - y) / (h - first); // 1 at the bottom, 0 at the top
        const len = 2 + t * (tall ? 7 : 9);
        const arms = Math.max(3, Math.round(4 + t * 3));
        for (let i = 0; i < arms; i++) {
          const a = (i / arms) * Math.PI * 2 + y * 0.7;
          const ex = Math.cos(a) * len, ey = y - 1 - t * 2, ez = Math.sin(a) * len;
          branch(0, y, 0, ex, ey, ez);
          for (let k = 0.35; k <= 1; k += 0.22) clump(ex * k, y + (ey - y) * k + 1, ez * k, 1.8 + t, 1.4, 0.9);
        }
      }
      clump(0, h + 1, 0, 1.5, 4, 0.95); // the pointed top
      break;
    }
    case "acacia": {
      const up = Math.round(metres(3, 5) * V);
      trunk(0, 0, 0, up, 1.5, 1.2);
      const a = range(0, Math.PI * 2);
      const limbs = next() < 0.5 ? 2 : 3;
      for (let i = 0; i < limbs; i++) {
        const b = a + (i - (limbs - 1) / 2) * 1.6 + range(-0.3, 0.3);
        const len = range(6, 10);
        const [ex, ey, ez] = branch(0, up - 1, 0, Math.cos(b) * len, up + range(6, 10), Math.sin(b) * len, true);
        clump(ex, ey + 1, ez, range(7, 9), 1.6, 0.88);
      }
      break;
    }
    case "jungle": {
      const h = Math.round(metres(14, 22) * V);
      trunk(0, 0, 0, h, 3.3, 2.3);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + range(-0.3, 0.3);
        branch(0, 7, 0, Math.cos(a) * 6.5, 0, Math.sin(a) * 6.5, true); // buttress roots
      }
      crown(h, 5, range(10, 14), 4, range(7, 9), 0.6);
      clump(0, h + 3, 0, 10, 5, 0.9);
      for (let i = 0; i < 3; i++) {
        const y = Math.round(h * range(0.45, 0.75)), b = range(0, Math.PI * 2);
        const [ex, ey, ez] = branch(0, y, 0, Math.cos(b) * 8, y + 3, Math.sin(b) * 8);
        clump(ex, ey + 1, ez, 4, 3);
      }
      vines(h, 9, 22);
      for (let y = 6; y < h - 6; y += 2) if (next() < 0.35) putLeaf(next() < 0.5 ? -4 : 4, y, Math.round(range(-3, 3)));
      break;
    }
    case "jungle_bush": {
      trunk(0, 0, 0, 3, 1, 1);
      clump(0, 3, 0, range(6, 8), range(3.5, 4.5), 0.9);
      break;
    }
    case "swamp_oak": {
      const h = Math.round(metres(4, 6) * V);
      trunk(0, 0, 0, h, 1.8, 1.2);
      crown(h, 4, range(7, 10), 2.5, range(6, 7.5), 0.5);
      clump(0, h + 1, 0, 8, 3, 0.88);
      vines(h, 8, 18);
      break;
    }
  }
  const out = new Int16Array(cells.size * 4);
  let i = 0;
  for (const [k, m] of cells) {
    out[i++] = Math.floor(k / 1048576) - 512;
    out[i++] = Math.floor((k % 1048576) / 1024) - 64;
    out[i++] = (k % 1024) - 512;
    out[i++] = m;
  }
  return out;
}

/** The tallest a tree can grow and the farthest it reaches from its trunk (voxels), for finding trees near a chunk. */
export const TREE_REACH = 20 * 4;
export const TREE_TOP = 30 * 4;
