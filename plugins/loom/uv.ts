/**
 * UV unwrapping: give every face corner a spot on the texture (0–1 across and up). "Smart unwrap" groups the faces
 * that face the same main direction and touch, lays each group flat (as seen from that direction), and packs the
 * groups into the square at one scale, so the texture is equally sharp everywhere.
 */
import { clone, edgeKey, faceArea, faceNormal, triangulate, type Mesh, type Vec } from "./mesh";
import { newTexture, type Texture } from "./texture";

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
  // A group may not lie over itself (think of a spiral stair seen from above), or painting one step would paint
  // another. Each face marks the squares of a fine grid it covers; a face that needs a taken one starts a new group.
  const span = [0, 1, 2].map((k) => m.verts.reduce((r, v) => [Math.min(r[0], v[k]), Math.max(r[1], v[k])], [Infinity, -Infinity]));
  const cell = Math.max(1e-9, ...span.map(([a, b]) => b - a)) / 256;
  const covers = (f: number) => {
    const d = Math.floor(dir[f] / 2), a = (d + 1) % 3, b = (d + 2) % 3, out: number[] = [];
    const flat = m.faces[f].v.map((v) => [(m.verts[v][a] - span[a][0]) / cell, (m.verts[v][b] - span[b][0]) / cell]);
    for (const t of triangulate(m, m.faces[f].v)) scan(t.map((k) => flat[k]), 256, 256, 1e-6, (x, y) => out.push(y * 257 + x));
    return out;
  };
  for (let s = 0; s < m.faces.length; s++) {
    if (group[s] >= 0) continue;
    const g: number[] = [], taken = new Set(covers(s));
    const queue = [s];
    group[s] = groups.length;
    while (queue.length) {
      const f = queue.pop()!;
      g.push(f);
      m.faces[f].v.forEach((v, k) => {
        for (const o of byEdge.get(edgeKey(v, m.faces[f].v[(k + 1) % m.faces[f].v.length])) ?? [])
          if (group[o] < 0 && dir[o] === dir[f]) {
            const c = covers(o);
            if (c.some((x) => taken.has(x))) continue;
            for (const x of c) taken.add(x);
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

/** Visit every pixel (square) whose middle is inside a triangle, at least `margin` from its sides, with its place in it. */
function scan(p: number[][], w: number, h: number, margin: number, visit: (x: number, y: number, b: Vec) => void) {
  const [a, b, c] = p;
  const det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
  if (Math.abs(det) < 1e-12) return;
  const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), x1 = Math.min(w - 1, Math.floor(Math.max(a[0], b[0], c[0])));
  const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), y1 = Math.min(h - 1, Math.floor(Math.max(a[1], b[1], c[1])));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const px = x + 0.5 - a[0], py = y + 0.5 - a[1];
    const s = (px * (c[1] - a[1]) - (c[0] - a[0]) * py) / det, t = ((b[0] - a[0]) * py - px * (b[1] - a[1])) / det;
    if (s >= margin && t >= margin && s + t <= 1 - margin) visit(x, y, [1 - s - t, s, t]);
  }
}

/** Every texture pixel a mesh uses: which face it's on, and the spot in the face (three corners and how much of each). */
function pixels(m: Mesh, w: number, h: number, visit: (i: number, face: number, corners: [number, number, number], b: Vec) => void): Uint8Array {
  const used = new Uint8Array(w * h);
  const tris = m.faces.map((f) => triangulate(m, f.v));
  const put = (i: number, f: number, t: [number, number, number], b: Vec) => {
    if (used[i]) return;
    used[i] = 1;
    visit(i, f, t, b);
  };
  const flat = m.faces.map((f) => f.uv!.map(([u, v]) => [u * w, (1 - v) * h]));
  m.faces.forEach((_, f) => {
    for (const t of tris[f]) scan(t.map((k) => flat[f][k]), w, h, 0, (x, y, b) => put(y * w + x, f, t, b));
  });
  // slivers too thin to cover a pixel's middle still get the pixels they run through
  m.faces.forEach((_, f) => {
    for (const t of tris[f]) for (let k = 0; k < 3; k++) {
      const p = flat[f][t[k]], q = flat[f][t[(k + 1) % 3]], steps = Math.min(4096, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) * 2) + 1);
      for (let n = 0; n <= steps; n++) {
        const s = n / steps, x = Math.floor(p[0] + (q[0] - p[0]) * s), y = Math.floor(p[1] + (q[1] - p[1]) * s);
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const b: Vec = [0, 0, 0];
        b[k] = 1 - s;
        b[(k + 1) % 3] = s;
        put(y * w + x, f, t, b);
      }
    }
  });
  return used;
}

const margins = new WeakMap<Mesh, { w: number; h: number; pairs: Int32Array }>();
/**
 * Run the paint a few pixels past each group's border, so no seams of another colour show at the edges of faces.
 * (Which pixels copy from where is worked out once per mesh.)
 */
export function padEdges(t: Texture, m: Mesh, reach = 3): void {
  if (!hasUVs(m)) return;
  let c = margins.get(m);
  if (!c || c.w !== t.w || c.h !== t.h) {
    const from = new Int32Array(t.w * t.h).fill(-1), pairs: number[] = [];
    let edge: number[] = [];
    pixels(m, t.w, t.h, (i) => (from[i] = i));
    for (let i = 0; i < from.length; i++) if (from[i] === i) edge.push(i);
    for (let r = 0; r < reach; r++) {
      const next: number[] = [];
      for (const i of edge) {
        const x = i % t.w, y = (i - x) / t.w;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, ny = y + dy, n = ny * t.w + nx;
          if (nx < 0 || ny < 0 || nx >= t.w || ny >= t.h || from[n] >= 0) continue;
          from[n] = from[i];
          pairs.push(n, from[i]);
          next.push(n);
        }
      }
      edge = next;
    }
    margins.set(m, (c = { w: t.w, h: t.h, pairs: Int32Array.from(pairs) }));
  }
  const px = new Uint32Array(t.data.buffer, t.data.byteOffset, t.w * t.h);
  for (let k = 0; k < c.pairs.length; k += 2) px[c.pairs[k]] = px[c.pairs[k + 1]];
}

/**
 * Move a painting to a mesh's new layout: `to` has the same faces as `from` with new UVs. Every pixel takes the
 * colour its spot on the model had. Faces that had no UVs get `plain(face)`.
 */
export function movePaint(t: Texture, from: Mesh, to: Mesh, plain: (face: number) => string): Texture {
  const old: Texture = { w: t.w, h: t.h, data: new Uint8ClampedArray(t.data) };
  const known = { verts: from.verts, faces: from.faces.filter((f) => f.uv && f.uv.length === f.v.length) };
  padEdges(old, known);
  const out = newTexture(t.w, t.h, plain(0));
  const src = new Uint32Array(old.data.buffer), dst = new Uint32Array(out.data.buffer);
  const flat = new Map<string, number>();
  const solid = (c: string) => {
    if (!flat.has(c)) flat.set(c, new Uint32Array(newTexture(1, 1, c).data.buffer)[0]);
    return flat.get(c)!;
  };
  pixels(to, t.w, t.h, (i, f, c, b) => {
    const uv = from.faces[f].uv;
    if (!uv || uv.length !== from.faces[f].v.length) return void (dst[i] = solid(plain(f)));
    const u = uv[c[0]][0] * b[0] + uv[c[1]][0] * b[1] + uv[c[2]][0] * b[2], v = uv[c[0]][1] * b[0] + uv[c[1]][1] * b[1] + uv[c[2]][1] * b[2];
    const x = Math.max(0, Math.min(t.w - 1, Math.floor(u * t.w))), y = Math.max(0, Math.min(t.h - 1, Math.floor((1 - v) * t.h)));
    dst[i] = src[y * t.w + x];
  });
  padEdges(out, to);
  return out;
}

/** Does some face have much less room on the texture than the rest (like the new walls of an extrude)? */
export function cramped(m: Mesh): boolean {
  if (!hasUVs(m)) return true;
  const room = m.faces.map((f, i) => {
    let a = 0;
    f.uv!.forEach((p, k) => {
      const q = f.uv![(k + 1) % f.uv!.length];
      a += (p[0] * q[1] - q[0] * p[1]) / 2;
    });
    const area = faceArea(m, i);
    return area > 1e-12 ? Math.abs(a) / area : NaN;
  }).filter((x) => !Number.isNaN(x));
  const best = Math.max(...room);
  return room.some((x) => x < best * 0.15);
}
