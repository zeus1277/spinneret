/**
 * Loom's mesh: vertices, and faces as lists of vertex indices (triangles, quads or bigger polygons), each with a
 * material. Faces wind counter-clockwise seen from outside. Every tool here is pure: it returns a new mesh and
 * never changes the one it was given, which is what makes undo simple.
 */
export type Vec = [number, number, number];
/** A face: its corners (vertex indices), its material, and (once unwrapped) a UV for each corner. */
export type Face = { v: number[]; mat: number; uv?: [number, number][] };
export type Mesh = { verts: Vec[]; faces: Face[] };

// ---- vector helpers ----
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const addv = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: Vec) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: Vec): Vec => {
  const l = len(a);
  return l > 1e-12 ? mul(a, 1 / l) : [0, 0, 0];
};

export const clone = (m: Mesh): Mesh => ({ verts: m.verts.map((v) => [...v] as Vec), faces: m.faces.map((f) => ({ v: [...f.v], mat: f.mat, ...(f.uv ? { uv: f.uv.map((p) => [...p] as [number, number]) } : {}) })) });
export const edgeKey = (a: number, b: number) => (a < b ? `${a},${b}` : `${b},${a}`);

/** A face's normal (Newell's method, so it works for any polygon), length 1. */
export function faceNormal(m: Mesh, i: number): Vec {
  return norm(newell(m, m.faces[i].v));
}
function newell(m: Mesh, vs: number[]): Vec {
  const n: Vec = [0, 0, 0];
  for (let k = 0; k < vs.length; k++) {
    const a = m.verts[vs[k]], b = m.verts[vs[(k + 1) % vs.length]];
    n[0] += (a[1] - b[1]) * (a[2] + b[2]);
    n[1] += (a[2] - b[2]) * (a[0] + b[0]);
    n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  return n;
}
export function faceCenter(m: Mesh, i: number): Vec {
  const c: Vec = [0, 0, 0];
  for (const v of m.faces[i].v) for (let k = 0; k < 3; k++) c[k] += m.verts[v][k] / m.faces[i].v.length;
  return c;
}
export const faceArea = (m: Mesh, i: number) => len(newell(m, m.faces[i].v)) / 2;

/** Every edge once, as [a, b]. */
export function edges(m: Mesh): [number, number][] {
  const seen = new Set<string>(), out: [number, number][] = [];
  for (const f of m.faces)
    for (let k = 0; k < f.v.length; k++) {
      const a = f.v[k], b = f.v[(k + 1) % f.v.length], key = edgeKey(a, b);
      if (!seen.has(key)) {
        seen.add(key);
        out.push([a, b]);
      }
    }
  return out;
}
function faceUse(m: Mesh): Map<string, number[]> {
  const use = new Map<string, number[]>();
  m.faces.forEach((f, i) => {
    for (let k = 0; k < f.v.length; k++) {
      const key = edgeKey(f.v[k], f.v[(k + 1) % f.v.length]);
      if (!use.has(key)) use.set(key, []);
      use.get(key)!.push(i);
    }
  });
  return use;
}
/** Edges with a face on one side only (the rim of a hole, or of an open surface). */
export function boundaryEdges(m: Mesh): [number, number][] {
  const use = faceUse(m);
  return edges(m).filter(([a, b]) => use.get(edgeKey(a, b))!.length === 1);
}

/** Problems with a mesh, in words (empty when it's fine). */
export function validate(m: Mesh): string[] {
  const out: string[] = [];
  const used = new Set<number>();
  const directed = new Set<string>();
  m.faces.forEach((f, i) => {
    if (f.v.length < 3) out.push(`face ${i} has fewer than 3 vertices`);
    if (new Set(f.v).size !== f.v.length) out.push(`face ${i} repeats a vertex`);
    for (const v of f.v) {
      if (v < 0 || v >= m.verts.length || !Number.isInteger(v)) out.push(`face ${i} points at a vertex that doesn't exist (${v})`);
      used.add(v);
    }
    for (let k = 0; k < f.v.length; k++) {
      const d = `${f.v[k]}>${f.v[(k + 1) % f.v.length]}`;
      if (directed.has(d)) out.push(`edge ${f.v[k]}–${f.v[(k + 1) % f.v.length]} is used twice the same way (faces point different ways)`);
      directed.add(d);
    }
  });
  m.verts.forEach((v, i) => {
    if (!used.has(i)) out.push(`vertex ${i} isn't used by any face`);
    if (v.some((x) => !Number.isFinite(x))) out.push(`vertex ${i} isn't a real position`);
  });
  for (const [k, fs] of faceUse(m)) if (fs.length > 2) out.push(`edge ${k} has more than two faces`);
  return out;
}

/** The volume a closed mesh holds (negative when its faces point inwards). */
export function volume(m: Mesh): number {
  let v = 0;
  for (const f of m.faces) for (let k = 1; k + 1 < f.v.length; k++) v += dot(m.verts[f.v[0]], cross(m.verts[f.v[k]], m.verts[f.v[k + 1]])) / 6;
  return v;
}

/** Drop unused vertices (renumbering the rest) and faces with fewer than 3 different vertices. */
export function compact(m: Mesh): Mesh {
  const faces: Face[] = [];
  for (const f of m.faces) {
    const v: number[] = [], uv: [number, number][] = [];
    f.v.forEach((x, k) => {
      if (v[v.length - 1] === x) return;
      v.push(x);
      if (f.uv) uv.push(f.uv[k]);
    });
    while (v.length > 1 && v[0] === v[v.length - 1]) {
      v.pop();
      uv.pop();
    }
    if (new Set(v).size >= 3 && new Set(v).size === v.length) faces.push({ v, mat: f.mat, ...(f.uv && f.uv.length === f.v.length ? { uv } : {}) });
  }
  const map = new Map<number, number>(), verts: Vec[] = [];
  for (const f of faces) for (const x of f.v) if (!map.has(x)) {
    map.set(x, verts.length);
    verts.push([...m.verts[x]] as Vec);
  }
  return { verts, faces: faces.map((f) => ({ ...f, v: f.v.map((x) => map.get(x)!) })) };
}

/** Join vertices at the same spot (within eps), then compact. */
export function weld(m: Mesh, eps = 1e-6): Mesh {
  const grid = new Map<string, number>(), map: number[] = [];
  const verts: Vec[] = [];
  m.verts.forEach((p) => {
    const key = p.map((x) => Math.round(x / eps)).join(",");
    let i = grid.get(key);
    if (i === undefined) {
      i = verts.length;
      verts.push([...p] as Vec);
      grid.set(key, i);
    }
    map.push(i);
  });
  return compact({ verts, faces: m.faces.map((f) => ({ v: f.v.map((x) => map[x]), mat: f.mat })) });
}

// ---- primitives (all centred on the origin, facing outwards) ----

export function cube(size = 2): Mesh {
  const h = size / 2;
  const verts: Vec[] = [[-h, -h, -h], [h, -h, -h], [h, h, -h], [-h, h, -h], [-h, -h, h], [h, -h, h], [h, h, h], [-h, h, h]];
  const faces = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 4, 7, 3], [1, 2, 6, 5], [0, 1, 5, 4], [3, 7, 6, 2]].map((v) => ({ v, mat: 0 }));
  return { verts, faces };
}
export function plane(size = 2): Mesh {
  const h = size / 2;
  return { verts: [[-h, 0, -h], [-h, 0, h], [h, 0, h], [h, 0, -h]], faces: [{ v: [0, 1, 2, 3], mat: 0 }] };
}
export function cylinder(radius = 1, height = 2, segments = 16): Mesh {
  const n = Math.max(3, Math.round(segments)), verts: Vec[] = [], faces: Face[] = [];
  for (const y of [-height / 2, height / 2]) for (let i = 0; i < n; i++) verts.push([Math.cos((i / n) * Math.PI * 2) * radius, y, Math.sin((i / n) * Math.PI * 2) * radius]);
  for (let i = 0; i < n; i++) faces.push({ v: [i, n + i, n + ((i + 1) % n), (i + 1) % n], mat: 0 });
  faces.push({ v: [...Array(n).keys()], mat: 0 });
  faces.push({ v: [...Array(n).keys()].map((i) => 2 * n - 1 - i), mat: 0 });
  return recalcNormals({ verts, faces });
}
export function uvSphere(radius = 1, segments = 16, rings = 8): Mesh {
  const n = Math.max(3, Math.round(segments)), r = Math.max(2, Math.round(rings));
  const verts: Vec[] = [[0, radius, 0]];
  for (let j = 1; j < r; j++) {
    const phi = (j / r) * Math.PI;
    for (let i = 0; i < n; i++) {
      const th = (i / n) * Math.PI * 2;
      verts.push([Math.sin(phi) * Math.cos(th) * radius, Math.cos(phi) * radius, Math.sin(phi) * Math.sin(th) * radius]);
    }
  }
  const south = verts.length;
  verts.push([0, -radius, 0]);
  const at = (j: number, i: number) => 1 + (j - 1) * n + (i % n);
  const faces: Face[] = [];
  for (let i = 0; i < n; i++) faces.push({ v: [0, at(1, i + 1), at(1, i)], mat: 0 });
  for (let j = 1; j < r - 1; j++) for (let i = 0; i < n; i++) faces.push({ v: [at(j, i), at(j, i + 1), at(j + 1, i + 1), at(j + 1, i)], mat: 0 });
  for (let i = 0; i < n; i++) faces.push({ v: [south, at(r - 1, i), at(r - 1, i + 1)], mat: 0 });
  return recalcNormals({ verts, faces });
}
export function torus(radius = 1, tube = 0.3, segments = 24, sides = 12): Mesh {
  const n = Math.max(3, Math.round(segments)), s = Math.max(3, Math.round(sides));
  const verts: Vec[] = [], faces: Face[] = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < s; j++) {
    const u = (i / n) * Math.PI * 2, v = (j / s) * Math.PI * 2;
    verts.push([(radius + tube * Math.cos(v)) * Math.cos(u), tube * Math.sin(v), (radius + tube * Math.cos(v)) * Math.sin(u)]);
  }
  const at = (i: number, j: number) => (i % n) * s + (j % s);
  for (let i = 0; i < n; i++) for (let j = 0; j < s; j++) faces.push({ v: [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], mat: 0 });
  return recalcNormals({ verts, faces });
}

// ---- moving vertices ----

function each(m: Mesh, idx: number[], fn: (v: Vec) => Vec): Mesh {
  const out = clone(m);
  for (const i of new Set(idx)) out.verts[i] = fn(out.verts[i]);
  return out;
}
export const translate = (m: Mesh, idx: number[], d: Vec) => each(m, idx, (v) => addv(v, d));
export const scale = (m: Mesh, idx: number[], s: Vec, pivot: Vec) => each(m, idx, (v) => [pivot[0] + (v[0] - pivot[0]) * s[0], pivot[1] + (v[1] - pivot[1]) * s[1], pivot[2] + (v[2] - pivot[2]) * s[2]]);
/** Rotate around an axis through a pivot (Rodrigues' formula). */
export function rotate(m: Mesh, idx: number[], axis: Vec, angle: number, pivot: Vec): Mesh {
  const k = norm(axis), c = Math.cos(angle), s = Math.sin(angle);
  return each(m, idx, (v) => {
    const p = sub(v, pivot);
    const r = addv(addv(mul(p, c), mul(cross(k, p), s)), mul(k, dot(k, p) * (1 - c)));
    return addv(r, pivot);
  });
}
/** The middle of some vertices. */
export function centerOf(m: Mesh, idx: number[]): Vec {
  const c: Vec = [0, 0, 0];
  if (!idx.length) return c;
  for (const i of idx) for (let k = 0; k < 3; k++) c[k] += m.verts[i][k] / idx.length;
  return c;
}
/** The vertices of some faces. */
export const vertsOfFaces = (m: Mesh, faces: number[]) => [...new Set(faces.flatMap((f) => m.faces[f].v))];

// ---- tools ----

/** Extrude faces as one region: copies of them move `dist` along the region's normal, with walls round the edge. */
export function extrudeFaces(m: Mesh, faces: number[], dist: number): { mesh: Mesh; faces: number[]; verts: number[]; normal: Vec } {
  const out = clone(m);
  const sel = new Set(faces);
  const inSel = new Set<string>();
  for (const f of sel) {
    const v = m.faces[f].v;
    for (let k = 0; k < v.length; k++) inSel.add(`${v[k]}>${v[(k + 1) % v.length]}`);
  }
  let n: Vec = [0, 0, 0];
  for (const f of sel) n = addv(n, newell(m, m.faces[f].v));
  n = norm(n);
  const copy = new Map<number, number>();
  const dup = (v: number) => {
    if (!copy.has(v)) {
      copy.set(v, out.verts.length);
      out.verts.push(addv(m.verts[v], mul(n, dist)));
    }
    return copy.get(v)!;
  };
  for (const f of sel) {
    const v = m.faces[f].v;
    for (let k = 0; k < v.length; k++) {
      const a = v[k], b = v[(k + 1) % v.length];
      if (inSel.has(`${b}>${a}`)) continue; // an edge inside the region: no wall
      out.faces.push({ v: [a, b, dup(b), dup(a)], mat: m.faces[f].mat });
    }
    out.faces[f] = { v: v.map(dup), mat: m.faces[f].mat };
  }
  const verts = [...copy.values()];
  const c = compactKeeping(out, faces, verts);
  return { mesh: c.mesh, faces: c.faces, verts: c.verts, normal: n };
}

/** compact(), also telling where some faces and vertices ended up. */
function compactKeeping(m: Mesh, faces: number[], verts: number[]): { mesh: Mesh; faces: number[]; verts: number[] } {
  const tagF = new Set(faces), tagV = new Set(verts);
  const kept: Face[] = [], keptIdx: number[] = [];
  m.faces.forEach((f, i) => {
    if (new Set(f.v).size >= 3) {
      kept.push(f);
      keptIdx.push(i);
    }
  });
  const map = new Map<number, number>(), nv: Vec[] = [];
  for (const f of kept) for (const x of f.v) if (!map.has(x)) {
    map.set(x, nv.length);
    nv.push([...m.verts[x]] as Vec);
  }
  return {
    mesh: { verts: nv, faces: kept.map((f) => ({ v: f.v.map((x) => map.get(x)!), mat: f.mat })) },
    faces: keptIdx.map((old, i) => (tagF.has(old) ? i : -1)).filter((i) => i >= 0),
    verts: [...tagV].filter((v) => map.has(v)).map((v) => map.get(v)!),
  };
}

/** Inset each face: a smaller copy inside it (`amount` of the way to its middle, 0–1), joined by a ring of faces. */
export function insetFaces(m: Mesh, faces: number[], amount: number): { mesh: Mesh; faces: number[] } {
  const out = clone(m);
  const inner: number[] = [];
  for (const f of new Set(faces)) {
    const v = m.faces[f].v, c = faceCenter(m, f);
    const iv = v.map((x) => {
      out.verts.push(addv(m.verts[x], mul(sub(c, m.verts[x]), amount)));
      return out.verts.length - 1;
    });
    for (let k = 0; k < v.length; k++) {
      const k2 = (k + 1) % v.length;
      out.faces.push({ v: [v[k], v[k2], iv[k2], iv[k]], mat: m.faces[f].mat });
    }
    out.faces[f] = { v: iv, mat: m.faces[f].mat };
    inner.push(f);
  }
  return { mesh: out, faces: inner };
}

/**
 * Loop cut: start at an edge and walk across quads to the opposite edge, both ways, until the ring closes or meets
 * a face that isn't a quad. Each edge of the ring gets a new vertex (`t` of the way along) and each quad splits in two.
 */
export function loopCut(m: Mesh, edge: [number, number], t = 0.5): { mesh: Mesh; verts: number[] } {
  const use = faceUse(m);
  // ring edges, each with the vertex its cut is measured from (so the cut runs straight across the ring)
  const ring = new Map<string, number>();
  const quads = new Set<number>();
  ring.set(edgeKey(edge[0], edge[1]), edge[0]);
  const walk = (a: number, b: number, from: number) => {
    let cur: [number, number] = [a, b], start = from, came = -1;
    for (;;) {
      const fs = (use.get(edgeKey(cur[0], cur[1])) ?? []).filter((f) => f !== came && !quads.has(f));
      const f = fs.find((x) => m.faces[x].v.length === 4);
      if (f === undefined) return;
      quads.add(f);
      const v = m.faces[f].v;
      const k = v.findIndex((x, i) => edgeKey(x, v[(i + 1) % 4]) === edgeKey(cur[0], cur[1]));
      // quad corners p0 p1 p2 p3 with the current edge p0–p1: the opposite edge is p2–p3, and p3 sits next to p0
      const p0 = v[k], p2 = v[(k + 2) % 4], p3 = v[(k + 3) % 4];
      const next: [number, number] = [p2, p3];
      const nextFrom = start === p0 ? p3 : p2;
      const key = edgeKey(p2, p3);
      if (ring.has(key)) return; // the ring closed
      ring.set(key, nextFrom);
      cur = next;
      start = nextFrom;
      came = f;
    }
  };
  walk(edge[0], edge[1], edge[0]);
  walk(edge[1], edge[0], edge[0]);
  const out = clone(m);
  const mid = new Map<string, number>();
  for (const [key, from] of ring) {
    const [a, b] = key.split(",").map(Number);
    const to = from === a ? b : a;
    out.verts.push(addv(m.verts[from], mul(sub(m.verts[to], m.verts[from]), t)));
    mid.set(key, out.verts.length - 1);
  }
  const faces: Face[] = [];
  m.faces.forEach((f, i) => {
    const v = f.v;
    if (quads.has(i)) {
      const k = v.findIndex((x, j) => mid.has(edgeKey(x, v[(j + 1) % 4])) && mid.has(edgeKey(v[(j + 2) % 4], v[(j + 3) % 4])));
      const p = [0, 1, 2, 3].map((j) => v[(k + j) % 4]);
      const m01 = mid.get(edgeKey(p[0], p[1]))!, m23 = mid.get(edgeKey(p[2], p[3]))!;
      faces.push({ v: [p[0], m01, m23, p[3]], mat: f.mat }, { v: [m01, p[1], p[2], m23], mat: f.mat });
      return;
    }
    // any other face along a cut edge gets the new vertex too, so nothing is left with a gap
    const nv: number[] = [];
    for (let j = 0; j < v.length; j++) {
      nv.push(v[j]);
      const x = mid.get(edgeKey(v[j], v[(j + 1) % v.length]));
      if (x !== undefined) nv.push(x);
    }
    faces.push({ v: nv, mat: f.mat });
  });
  out.faces = faces;
  return { mesh: out, verts: [...mid.values()] };
}

/**
 * Bevel (chamfer) edges by `width`: each edge becomes a thin face, and where bevelled edges meet, a corner face
 * fills the gap. Works on closed meshes; edges on an open rim are left alone.
 */
export function bevelEdges(m: Mesh, list: [number, number][], width: number): Mesh {
  const use = faceUse(m);
  const sel = new Set(list.map(([a, b]) => edgeKey(a, b)).filter((k) => use.get(k)?.length === 2));
  if (!sel.size) return clone(m);
  const touched = new Set<number>();
  for (const k of sel) for (const v of k.split(",").map(Number)) touched.add(v);
  const verts: Vec[] = m.verts.map((v) => [...v] as Vec);
  const point = (p: Vec) => {
    verts.push(p);
    return verts.length - 1;
  };
  const dir = (a: number, b: number) => norm(sub(m.verts[b], m.verts[a]));
  const along = (v: number, x: number) => point(addv(m.verts[v], mul(dir(v, x), width)));
  // the points each face corner gets: corner[f][k] = list of new vertex indices
  const corner: number[][][] = m.faces.map((f) =>
    f.v.map((v, k) => {
      const p = f.v[(k + f.v.length - 1) % f.v.length], n = f.v[(k + 1) % f.v.length];
      const inn = sel.has(edgeKey(p, v)), out = sel.has(edgeKey(v, n));
      if (inn && out) return [point(addv(addv(m.verts[v], mul(dir(v, p), width)), mul(dir(v, n), width)))];
      if (inn) return [along(v, n)];
      if (out) return [along(v, p)];
      if (!touched.has(v)) return [v];
      return [along(v, n), along(v, p)];
    }),
  );
  // In a face's own winding, a two-point corner comes p side first, then n side.
  const faces: Face[] = m.faces.map((f, i) => ({ v: corner[i].flatMap((c) => (c.length === 2 ? [c[1], c[0]] : c)), mat: f.mat }));
  const ptOf = (f: number, v: number) => {
    const k = m.faces[f].v.indexOf(v);
    return corner[f][k];
  };
  // a strip for each bevelled edge
  for (const key of sel) {
    const [f1, f2] = use.get(key)!;
    const v1 = m.faces[f1].v;
    const k = v1.findIndex((q, i) => edgeKey(q, v1[(i + 1) % v1.length]) === key);
    const a = v1[k], b = v1[(k + 1) % v1.length]; // f1 goes a → b
    const A1 = ptOf(f1, a), B1 = ptOf(f1, b), A2 = ptOf(f2, a), B2 = ptOf(f2, b);
    // f1 runs a → b, so the strip runs b → a along f1's side; f1 lists a corner's points p-side first
    faces.push({ v: [B1[0], A1[A1.length - 1], A2[0], B2[B2.length - 1]], mat: m.faces[f1].mat });
  }
  // a corner face round each vertex that was bevelled
  const outgoing = new Map<string, number>(); // "v>x" → the face that has v followed by x
  m.faces.forEach((f, i) => f.v.forEach((v, k) => outgoing.set(`${v}>${f.v[(k + 1) % f.v.length]}`, i)));
  for (const v of touched) {
    const start = m.faces.findIndex((f) => f.v.includes(v));
    const ring: number[] = [];
    let f = start, ok = true;
    for (let guard = 0; guard < 64; guard++) {
      const fv = m.faces[f].v, k = fv.indexOf(v);
      const p = fv[(k + fv.length - 1) % fv.length];
      const c = corner[f][k];
      // this face's points around v, from its n side to its p side
      ring.push(...c);
      const g = outgoing.get(`${v}>${p}`);
      if (g === undefined) {
        ok = false;
        break;
      }
      f = g;
      if (f === start) break;
    }
    if (!ok) continue;
    const distinct: number[] = [];
    for (const q of ring) {
      const pos = verts[q];
      const last = distinct.length ? verts[distinct[distinct.length - 1]] : null;
      if (!last || len(sub(pos, last)) > 1e-9) distinct.push(q);
    }
    while (distinct.length > 1 && len(sub(verts[distinct[0]], verts[distinct[distinct.length - 1]])) < 1e-9) distinct.pop();
    if (distinct.length < 3) continue;
    let around: Vec = [0, 0, 0];
    for (let i = 0; i < m.faces.length; i++) if (m.faces[i].v.includes(v)) around = addv(around, faceNormal(m, i));
    const patch = { v: distinct, mat: m.faces[start].mat };
    const tmp: Mesh = { verts, faces: [patch] };
    if (dot(faceNormal(tmp, 0), around) < 0) patch.v.reverse();
    faces.push(patch);
  }
  return weld({ verts, faces }, Math.max(1e-6, width * 1e-4));
}

/** Pull vertices to their middle and join them into one. */
export function mergeAtCenter(m: Mesh, idx: number[]): Mesh {
  const list = [...new Set(idx)];
  if (list.length < 2) return clone(m);
  const c = centerOf(m, list), keep = list[0], gone = new Set(list);
  const out = clone(m);
  out.verts[keep] = c;
  out.faces = out.faces.map((f) => ({ v: f.v.map((x) => (gone.has(x) ? keep : x)), mat: f.mat }));
  return compact(out);
}
export function deleteFaces(m: Mesh, idx: number[]): Mesh {
  const gone = new Set(idx);
  return compact({ verts: m.verts, faces: m.faces.filter((_, i) => !gone.has(i)) });
}
export function deleteVerts(m: Mesh, idx: number[]): Mesh {
  const gone = new Set(idx);
  return compact({ verts: m.verts, faces: m.faces.filter((f) => !f.v.some((v) => gone.has(v))) });
}
export function flipFaces(m: Mesh, idx: number[]): Mesh {
  const out = clone(m);
  for (const i of new Set(idx)) out.faces[i].v.reverse();
  return out;
}
export function setMaterial(m: Mesh, idx: number[], mat: number): Mesh {
  const out = clone(m);
  for (const i of new Set(idx)) out.faces[i].mat = mat;
  return out;
}

/** Make all faces of each connected piece point the same way, and outwards (for closed pieces). */
export function recalcNormals(m: Mesh): Mesh {
  const out = clone(m);
  const use = faceUse(out);
  const seen = new Set<number>();
  for (let s = 0; s < out.faces.length; s++) {
    if (seen.has(s)) continue;
    const piece: number[] = [];
    const queue = [s];
    seen.add(s);
    while (queue.length) {
      const f = queue.shift()!;
      piece.push(f);
      const v = out.faces[f].v;
      for (let k = 0; k < v.length; k++) {
        const a = v[k], b = v[(k + 1) % v.length];
        for (const g of use.get(edgeKey(a, b)) ?? []) {
          if (seen.has(g)) continue;
          const gv = out.faces[g].v;
          const same = gv.some((x, j) => x === a && gv[(j + 1) % gv.length] === b);
          if (same) gv.reverse(); // runs the shared edge the same way: turn it round
          seen.add(g);
          queue.push(g);
        }
      }
    }
    const vol = volume({ verts: out.verts, faces: piece.map((f) => out.faces[f]) });
    if (vol < 0) for (const f of piece) out.faces[f].v.reverse();
  }
  return out;
}

/** The mesh with its mirror image across x = 0 added, joined down the middle. */
export function applyMirror(m: Mesh, eps = 1e-5): Mesh {
  const out = clone(m);
  const map = m.verts.map((v, i) => {
    if (Math.abs(v[0]) < eps) {
      out.verts[i][0] = 0;
      return i;
    }
    out.verts.push([-v[0], v[1], v[2]]);
    return out.verts.length - 1;
  });
  const onPlane = (f: Face) => f.v.every((x) => Math.abs(m.verts[x][0]) < eps);
  out.faces = out.faces.filter((f) => !onPlane(f));
  for (const f of m.faces) if (!onPlane(f)) out.faces.push({ v: f.v.map((x) => map[x]).reverse(), mat: f.mat, ...(f.uv ? { uv: [...f.uv].reverse() } : {}) });
  return compact(out);
}

export type Evaluated = { positions: number[]; normals: number[]; indices: number[]; groups: { start: number; count: number; material: number }[]; uvs?: number[] };

/** Triangles ready to draw or export: mirror applied, flat (each face its own corners) or smooth (shared, blended normals). */
export function evaluate(o: { mesh: Mesh; smooth: boolean; mirror: boolean }): Evaluated {
  const m = o.mirror ? applyMirror(o.mesh) : o.mesh;
  const positions: number[] = [], normals: number[] = [];
  const byMat = new Map<number, number[]>();
  const tri = (mat: number, a: number, b: number, c: number) => {
    if (!byMat.has(mat)) byMat.set(mat, []);
    byMat.get(mat)!.push(a, b, c);
  };
  const withUV = m.faces.length > 0 && m.faces.every((f) => f.uv && f.uv.length === f.v.length);
  const uvs: number[] = [];
  if (withUV) {
    // each face corner is its own vertex, so UV seams stay sharp; normals are blended (smooth) or the face's (flat)
    const acc: Vec[] = m.verts.map(() => [0, 0, 0]);
    if (o.smooth) m.faces.forEach((f) => {
      const n = newell(m, f.v);
      for (const v of f.v) acc[v] = addv(acc[v], n);
    });
    m.faces.forEach((f, i) => {
      const fn = faceNormal(m, i), base = positions.length / 3;
      f.v.forEach((v, k) => {
        positions.push(...m.verts[v]);
        normals.push(...(o.smooth ? norm(acc[v]) : fn));
        uvs.push(f.uv![k][0], f.uv![k][1]);
      });
      for (let k = 1; k + 1 < f.v.length; k++) tri(f.mat, base, base + k, base + k + 1);
    });
  } else if (o.smooth) {
    const acc: Vec[] = m.verts.map(() => [0, 0, 0]);
    m.faces.forEach((f) => {
      const n = newell(m, f.v);
      for (const v of f.v) acc[v] = addv(acc[v], n);
    });
    m.verts.forEach((v, i) => {
      positions.push(...v);
      normals.push(...norm(acc[i]));
    });
    for (const f of m.faces) for (let k = 1; k + 1 < f.v.length; k++) tri(f.mat, f.v[0], f.v[k], f.v[k + 1]);
  } else {
    m.faces.forEach((f, i) => {
      const n = faceNormal(m, i), base = positions.length / 3;
      for (const v of f.v) {
        positions.push(...m.verts[v]);
        normals.push(...n);
      }
      for (let k = 1; k + 1 < f.v.length; k++) tri(f.mat, base, base + k, base + k + 1);
    });
  }
  const indices: number[] = [], groups: Evaluated["groups"] = [];
  for (const mat of [...byMat.keys()].sort((a, b) => a - b)) {
    const list = byMat.get(mat)!;
    groups.push({ start: indices.length, count: list.length, material: mat });
    indices.push(...list);
  }
  return { positions, normals, indices, groups, ...(withUV ? { uvs } : {}) };
}
