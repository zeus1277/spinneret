/**
 * UV unwrapping: give every face corner a spot on the texture (0–1 across and up). "Smart unwrap" groups the faces
 * that face the same main direction and touch, lays each group flat (as seen from that direction), and packs the
 * groups into the square at one scale, so the texture is equally sharp everywhere.
 */
import { clone, edgeKey, faceNormal, type Mesh, type Vec } from "./mesh";

export const hasUVs = (m: Mesh) => m.faces.length > 0 && m.faces.every((f) => f.uv && f.uv.length === f.v.length);

const AXES: Vec[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function smartUnwrap(m: Mesh, margin = 0.01): Mesh {
  const out = clone(m);
  // each face's main direction: 0–5 = +x, -x, +y, -y, +z, -z
  const dir = m.faces.map((_, i) => {
    const n = faceNormal(m, i);
    const d = [0, 1, 2].reduce((best, k) => (Math.abs(n[k]) > Math.abs(n[best]) ? k : best), 0);
    return d * 2 + (n[d] >= 0 ? 0 : 1);
  });
  // groups: touching faces with the same direction
  const byEdge = new Map<string, number[]>();
  m.faces.forEach((f, i) => f.v.forEach((v, k) => {
    const key = edgeKey(v, f.v[(k + 1) % f.v.length]);
    if (!byEdge.has(key)) byEdge.set(key, []);
    byEdge.get(key)!.push(i);
  }));
  const group = new Array(m.faces.length).fill(-1);
  const groups: number[][] = [];
  for (let s = 0; s < m.faces.length; s++) {
    if (group[s] >= 0) continue;
    const g: number[] = [];
    const queue = [s];
    group[s] = groups.length;
    while (queue.length) {
      const f = queue.pop()!;
      g.push(f);
      m.faces[f].v.forEach((v, k) => {
        for (const o of byEdge.get(edgeKey(v, m.faces[f].v[(k + 1) % m.faces[f].v.length])) ?? [])
          if (group[o] < 0 && dir[o] === dir[f]) {
            group[o] = groups.length;
            queue.push(o);
          }
      });
    }
    groups.push(g);
  }
  // lay each group flat: two directions across the face, chosen so the picture isn't mirrored
  const charts = groups.map((g) => {
    const d = Math.floor(dir[g[0]] / 2), neg = dir[g[0]] % 2 === 1;
    let t1 = AXES[(d + 1) % 3], t2 = AXES[(d + 2) % 3];
    if (neg) [t1, t2] = [t2, t1];
    const uv = new Map<number, [number, number][]>();
    let lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
    for (const f of g) {
      const pts = m.faces[f].v.map((v) => [dot(m.verts[v], t1), dot(m.verts[v], t2)] as [number, number]);
      for (const p of pts) {
        lo = [Math.min(lo[0], p[0]), Math.min(lo[1], p[1])];
        hi = [Math.max(hi[0], p[0]), Math.max(hi[1], p[1])];
      }
      uv.set(f, pts);
    }
    return { g, uv, lo, w: hi[0] - lo[0], h: hi[1] - lo[1], x: 0, y: 0 };
  });
  // pack the groups in rows (tallest first) into a square
  const area = charts.reduce((a, c) => a + (c.w + 1e-9) * (c.h + 1e-9), 0);
  const side = Math.max(Math.sqrt(area) * 1.2, ...charts.map((c) => c.w));
  const gap = side * 0.02;
  const order = [...charts].sort((a, b) => b.h - a.h);
  let x = 0, y = 0, row = 0, width = 0;
  for (const c of order) {
    if (x > 0 && x + c.w > side) {
      y += row + gap;
      x = 0;
      row = 0;
    }
    c.x = x;
    c.y = y;
    x += c.w + gap;
    row = Math.max(row, c.h);
    width = Math.max(width, c.x + c.w);
  }
  const height = y + row;
  const k = (1 - 2 * margin) / Math.max(width, height, 1e-9);
  for (const c of charts)
    for (const f of c.g) out.faces[f].uv = c.uv.get(f)!.map(([u, v]) => [margin + (u - c.lo[0] + c.x) * k, margin + (v - c.lo[1] + c.y) * k] as [number, number]);
  return out;
}
