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
type UV = [number, number];
const lerpUV = (a: UV, b: UV, t: number): UV => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const midUV = (uv: UV[]): UV => [uv.reduce((s, p) => s + p[0], 0) / uv.length, uv.reduce((s, p) => s + p[1], 0) / uv.length];
/** A face with its UVs, if it has one for every corner. */
const face = (v: number[], mat: number, uv?: UV[] | null): Face => (uv && uv.length === v.length ? { v, mat, uv } : { v, mat });
/** Turn a face round (its UVs turn with it, so its picture stays put). */
const turnRound = (f: Face) => {
  f.v.reverse();
  f.uv?.reverse();
};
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

/**
 * Split a polygon into triangles (as positions in `vs`). It works for faces that bend inwards too, by cutting off
 * one corner ("ear") at a time that has no other corner inside it.
 */
export function triangulate(m: Mesh, vs: number[]): [number, number, number][] {
  const n = vs.length;
  if (n < 3) return [];
  if (n === 3) return [[0, 1, 2]];
  const fan = () => Array.from({ length: n - 2 }, (_, k) => [0, k + 1, k + 2] as [number, number, number]);
  // lay it flat: drop the direction it faces most, keeping it counter-clockwise
  const nor = newell(m, vs);
  const d = [0, 1, 2].reduce((b, k) => (Math.abs(nor[k]) > Math.abs(nor[b]) ? k : b), 0);
  if (!(Math.abs(nor[d]) > 1e-20)) return fan();
  const [i, j] = nor[d] > 0 ? [(d + 1) % 3, (d + 2) % 3] : [(d + 2) % 3, (d + 1) % 3];
  const p = vs.map((v) => [m.verts[v][i], m.verts[v][j]]);
  const turn = (a: number, b: number, c: number) => (p[b][0] - p[a][0]) * (p[c][1] - p[a][1]) - (p[b][1] - p[a][1]) * (p[c][0] - p[a][0]);
  const eps = Math.abs(nor[d]) * 1e-10;
  if (p.every((_, k) => turn((k + n - 1) % n, k, (k + 1) % n) > eps)) return fan();
  const left = [...Array(n).keys()], out: [number, number, number][] = [];
  while (left.length > 3) {
    const L = left.length;
    let best = -1, score = -Infinity;
    for (let k = 0; k < L; k++) {
      const a = left[(k + L - 1) % L], b = left[k], c = left[(k + 1) % L];
      const area = turn(a, b, c);
      const blocked = area > eps && left.some((q) => {
        if (q === a || q === b || q === c) return false;
        if ((p[q][0] === p[a][0] && p[q][1] === p[a][1]) || (p[q][0] === p[b][0] && p[q][1] === p[b][1]) || (p[q][0] === p[c][0] && p[q][1] === p[c][1])) return false;
        return turn(a, b, q) >= -eps && turn(b, c, q) >= -eps && turn(c, a, q) >= -eps;
      });
      // the roundest free ear; a flat corner (on a straight line) only when nothing else is left
      const side = Math.max((p[b][0] - p[a][0]) ** 2 + (p[b][1] - p[a][1]) ** 2, (p[c][0] - p[b][0]) ** 2 + (p[c][1] - p[b][1]) ** 2, (p[c][0] - p[a][0]) ** 2 + (p[c][1] - p[a][1]) ** 2);
      const s = blocked ? -2 : area > eps ? area / side : area >= -eps ? -1 : -3 + area / side;
      if (s > score) {
        score = s;
        best = k;
      }
    }
    out.push([left[(best + L - 1) % L], left[best], left[(best + 1) % L]]);
    left.splice(best, 1);
  }
  out.push([left[0], left[1], left[2]]);
  return out;
}

/** The volume a closed mesh holds (negative when its faces point inwards). */
export function volume(m: Mesh): number {
  let v = 0;
  for (const f of m.faces) for (let k = 1; k + 1 < f.v.length; k++) v += dot(m.verts[f.v[0]], cross(m.verts[f.v[k]], m.verts[f.v[k + 1]])) / 6;
  return v;
}

/** Drop unused vertices (renumbering the rest) and faces that have collapsed. A face pinched together at a corner becomes two. */
export function compact(m: Mesh): Mesh {
  const faces: Face[] = [];
  const keep = (v: number[], uv: UV[] | null, mat: number) => {
    for (let i = 0; i < v.length; i++) {
      const j = v.indexOf(v[i], i + 1);
      if (j < 0) continue;
      keep(v.slice(i, j), uv && uv.slice(i, j), mat);
      keep([...v.slice(0, i), ...v.slice(j)], uv && [...uv.slice(0, i), ...uv.slice(j)], mat);
      return;
    }
    if (v.length >= 3) faces.push(face(v, mat, uv));
  };
  for (const f of m.faces) keep([...f.v], f.uv && f.uv.length === f.v.length ? f.uv.map((p) => [...p] as UV) : null, f.mat);
  const map = new Map<number, number>(), verts: Vec[] = [];
  for (const f of faces) for (const x of f.v) if (!map.has(x)) {
    map.set(x, verts.length);
    verts.push([...m.verts[x]] as Vec);
  }
  return { verts, faces: faces.map((f) => ({ ...f, v: f.v.map((x) => map.get(x)!) })) };
}

/** Join vertices at the same spot (within eps), then compact. */
export function weld(m: Mesh, eps = 1e-6): Mesh {
  const grid = new Map<string, number[]>(), map: number[] = [];
  const verts: Vec[] = [];
  m.verts.forEach((p) => {
    const c = p.map((x) => Math.floor(x / eps));
    let i = -1;
    // look in the squares next door too: two close corners can sit on either side of a line
    for (let a = -1; a <= 1 && i < 0; a++) for (let b = -1; b <= 1 && i < 0; b++) for (let d = -1; d <= 1 && i < 0; d++)
      i = grid.get(`${c[0] + a},${c[1] + b},${c[2] + d}`)?.find((q) => len(sub(verts[q], p)) <= eps) ?? -1;
    if (i < 0) {
      i = verts.length;
      verts.push([...p] as Vec);
      const key = c.join(",");
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key)!.push(i);
    }
    map.push(i);
  });
  return compact({ verts, faces: m.faces.map((f) => ({ ...f, v: f.v.map((x) => map[x]) })) });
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
/** Turn an object's rotation (degrees, X then Y then Z like three.js) by an angle (radians) round an axis of the world. */
export function turn(deg: Vec, axis: Vec, angle: number): Vec {
  const spin = (v: Vec, a: Vec, t: number) => addv(addv(mul(v, Math.cos(t)), mul(cross(a, v), Math.sin(t))), mul(a, dot(a, v) * (1 - Math.cos(t))));
  const [x, y, z] = mul(deg, Math.PI / 180), k = norm(axis);
  // where the object's own X, Y and Z point after the turn
  const [X, Y, Z] = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as Vec[]).map((v) => spin(spin(spin(spin(v, [0, 0, 1], z), [0, 1, 0], y), [1, 0, 0], x), k, angle));
  const s = Math.max(-1, Math.min(1, Z[0]));
  const r: Vec = Math.abs(s) < 0.9999999 ? [Math.atan2(-Z[1], Z[2]), Math.asin(s), Math.atan2(-Y[0], X[0])] : [Math.atan2(Y[2], Y[1]), Math.asin(s), 0];
  return r.map((a) => Math.round((a * 180e6) / Math.PI) / 1e6 + 0) as Vec;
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
  const inSel = new Map<string, number>(); // "a>b" → the selected face that runs a → b
  for (const f of sel) {
    const v = m.faces[f].v;
    for (let k = 0; k < v.length; k++) inSel.set(`${v[k]}>${v[(k + 1) % v.length]}`, f);
  }
  let n: Vec = [0, 0, 0];
  for (const f of sel) n = addv(n, newell(m, m.faces[f].v));
  // faces that point opposite ways cancel out: follow the first one then
  n = len(n) > 1e-9 ? norm(n) : sel.size ? faceNormal(m, [...sel][0]) : n;
  // Each corner gets a copy of its vertex, shared with the selected faces it's joined to by an edge. Two parts of
  // the selection that only touch at a point get a copy each, or their walls would run into one another.
  const group = new Map<string, string>();
  const root = (k: string): string => {
    while (group.has(k)) k = group.get(k)!;
    return k;
  };
  const inside = (a: number, b: number) => inSel.get(`${b}>${a}`);
  for (const f of sel) {
    const v = m.faces[f].v;
    for (let k = 0; k < v.length; k++) {
      const a = v[k], b = v[(k + 1) % v.length], g = inside(a, b);
      if (g === undefined) continue;
      for (const x of [a, b]) {
        const p = root(`${f}:${x}`), q = root(`${g}:${x}`);
        if (p !== q) group.set(p, q);
      }
    }
  }
  const copy = new Map<string, number>();
  const dup = (f: number, v: number) => {
    const key = `${root(`${f}:${v}`)}`;
    if (!copy.has(key)) {
      copy.set(key, out.verts.length);
      out.verts.push(addv(m.verts[v], mul(n, dist)));
    }
    return copy.get(key)!;
  };
  for (const f of sel) {
    const { v, uv, mat } = m.faces[f], mid = uv && midUV(uv);
    for (let k = 0; k < v.length; k++) {
      const k2 = (k + 1) % v.length, a = v[k], b = v[k2];
      if (inside(a, b) !== undefined) continue; // an edge inside the region: no wall
      // a wall takes the paint along its edge
      const ua = uv && lerpUV(uv[k], mid!, 0.02), ub = uv && lerpUV(uv[k2], mid!, 0.02);
      out.faces.push(face([a, b, dup(f, b), dup(f, a)], mat, uv && [ua!, ub!, ub!, ua!]));
    }
    out.faces[f] = face(v.map((x) => dup(f, x)), mat, uv && uv.map((p) => [...p] as UV));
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
    mesh: { verts: nv, faces: kept.map((f) => ({ ...f, v: f.v.map((x) => map.get(x)!) })) },
    faces: keptIdx.map((old, i) => (tagF.has(old) ? i : -1)).filter((i) => i >= 0),
    verts: [...tagV].filter((v) => map.has(v)).map((v) => map.get(v)!),
  };
}

/** Inset each face: a smaller copy inside it (`amount` of the way to its middle, 0–1), joined by a ring of faces. */
export function insetFaces(m: Mesh, faces: number[], amount: number): { mesh: Mesh; faces: number[] } {
  const out = clone(m);
  const inner: number[] = [];
  for (const f of new Set(faces)) {
    const { v, uv, mat } = m.faces[f], c = faceCenter(m, f), mid = uv && midUV(uv);
    const iuv = uv && uv.map((p) => lerpUV(p, mid!, amount));
    const iv = v.map((x) => {
      out.verts.push(addv(m.verts[x], mul(sub(c, m.verts[x]), amount)));
      return out.verts.length - 1;
    });
    for (let k = 0; k < v.length; k++) {
      const k2 = (k + 1) % v.length;
      out.faces.push(face([v[k], v[k2], iv[k2], iv[k]], mat, uv && [uv[k], uv[k2], iuv![k2], iuv![k]]));
    }
    out.faces[f] = face(iv, mat, iuv);
    inner.push(f);
  }
  return { mesh: out, faces: inner };
}

/**
 * Loop cut: start at an edge and walk across quads to the opposite edge, both ways, until the ring closes or meets
 * a face that isn't a quad. Each edge of the ring gets a new vertex (`t` of the way along) and each quad splits in
 * two (or four, where the loop crosses itself).
 */
export function loopCut(m: Mesh, edge: [number, number], t = 0.5): { mesh: Mesh; verts: number[] } {
  const use = faceUse(m);
  // ring edges, each with the vertex its cut is measured from (so the cut runs straight across the ring)
  const ring = new Map<string, number>([[edgeKey(edge[0], edge[1]), edge[0]]]);
  const walk = (f: number) => {
    let a = edge[0], b = edge[1]; // the edge we're at; the cut is measured from a
    for (;;) {
      const v = m.faces[f].v;
      if (v.length !== 4) return;
      const k = v.findIndex((x, i) => edgeKey(x, v[(i + 1) % 4]) === edgeKey(a, b));
      // corners p0 p1 p2 p3 with our edge p0–p1: the opposite edge is p2–p3, and p3 sits next to p0
      const [na, nb] = v[k] === a ? [v[(k + 3) % 4], v[(k + 2) % 4]] : [v[(k + 2) % 4], v[(k + 3) % 4]];
      const key = edgeKey(na, nb);
      if (ring.has(key)) return; // the ring closed
      ring.set(key, na);
      [a, b] = [na, nb];
      const on = use.get(key)!;
      if (on.length !== 2) return; // the rim of the model
      f = on[0] === f ? on[1] : on[0];
    }
  };
  for (const f of use.get(edgeKey(edge[0], edge[1])) ?? []) walk(f);
  const out = clone(m);
  const mid = new Map<string, number>();
  for (const [key, from] of ring) {
    const [a, b] = key.split(",").map(Number);
    const to = from === a ? b : a;
    out.verts.push(addv(m.verts[from], mul(sub(m.verts[to], m.verts[from]), t)));
    mid.set(key, out.verts.length - 1);
  }
  out.faces = [];
  for (const { v, uv, mat } of m.faces) {
    const L = v.length;
    // walk round the face: each corner, and the new vertex after it if that edge was cut
    const at = v.map((x, k) => {
      const y = v[(k + 1) % L], key = edgeKey(x, y), cut = mid.get(key);
      if (cut === undefined) return null;
      return { v: cut, uv: uv && lerpUV(uv[k], uv[(k + 1) % L], ring.get(key) === x ? t : 1 - t) };
    });
    const c = (k: number) => ({ v: v[k % L], uv: uv && uv[k % L] });
    const add = (...p: { v: number; uv?: UV }[]) => out.faces.push(face(p.map((q) => q.v), mat, uv && p.map((q) => q.uv!)));
    if (L === 4 && at.every((x) => x)) {
      const [m0, m1, m2, m3] = at.map((x) => x!);
      out.verts.push(centerOf(out, [m0.v, m1.v, m2.v, m3.v]));
      const o = { v: out.verts.length - 1, uv: uv && midUV([m0.uv!, m1.uv!, m2.uv!, m3.uv!]) };
      add(c(0), m0, o, m3);
      add(m0, c(1), m1, o);
      add(o, m1, c(2), m2);
      add(m3, o, m2, c(3));
      continue;
    }
    const k = L === 4 ? [0, 1].find((i) => at[i] && at[i + 2]) : undefined;
    if (k !== undefined) {
      // cut across; a lone extra cut (where a loop stops) stays as a corner of its half
      const m0 = at[k]!, m2 = at[k + 2]!, x1 = at[(k + 1) % 4], x3 = at[(k + 3) % 4];
      add(c(k), m0, m2, c(k + 3), ...(x3 ? [x3] : []));
      add(m0, c(k + 1), ...(x1 ? [x1] : []), c(k + 2), m2);
      continue;
    }
    // any other face along a cut edge gets the new vertex too, so nothing is left with a gap
    add(...v.flatMap((_, i) => (at[i] ? [c(i), at[i]!] : [c(i)])));
  }
  return { mesh: out, verts: [...mid.values()] };
}

/**
 * Bevel (chamfer) edges by `width`: each edge becomes a thin face, and where bevelled edges meet, a corner face
 * fills the gap. The width stops growing before any face would shrink away to nothing.
 */
export function bevelEdges(m: Mesh, list: [number, number][], width: number): Mesh {
  // which face runs each way along an edge (-1: more than one does, so it can't be bevelled cleanly)
  const runs = new Map<string, number>();
  m.faces.forEach((f, i) => f.v.forEach((v, k) => {
    const d = `${v}>${f.v[(k + 1) % f.v.length]}`;
    runs.set(d, runs.has(d) ? -1 : i);
  }));
  const run = (a: number, b: number) => runs.get(`${a}>${b}`) ?? -1;
  const sel = new Map<string, [number, number]>();
  for (const [a, b] of list) if (run(a, b) >= 0 && run(b, a) >= 0) sel.set(edgeKey(a, b), [a, b]);
  if (!sel.size) return clone(m);
  const isSel = (a: number, b: number) => sel.has(edgeKey(a, b));

  // The faces round each vertex, in order, as fans: from a face to the one across the edge before the vertex.
  type Corner = { f: number; k: number; v: number; p: number; n: number };
  const cornerAt = (f: number, v: number): Corner => {
    const fv = m.faces[f].v, k = fv.indexOf(v), L = fv.length;
    return { f, k, v, p: fv[(k + L - 1) % L], n: fv[(k + 1) % L] };
  };
  const fans: { ring: Corner[]; cut: boolean }[] = [];
  const fanOf = new Map<string, number>();
  m.faces.forEach((f, i) => f.v.forEach((v) => {
    if (fanOf.has(`${i}:${v}`)) return;
    // back up to the rim, if there is one
    let c = cornerAt(i, v);
    for (let g = run(c.n, v); g >= 0 && g !== i; ) {
      c = cornerAt(g, v);
      g = run(c.n, v);
    }
    const ring: Corner[] = [];
    const first = c.f;
    for (;;) {
      ring.push(c);
      fanOf.set(`${c.f}:${v}`, fans.length);
      const g = run(v, c.p);
      if (g < 0 || g === first || fanOf.has(`${g}:${v}`)) break;
      c = cornerAt(g, v);
    }
    fans.push({ ring, cut: ring.some((r) => isSel(v, r.p) || isSel(v, r.n)) });
  }));

  // New points: `at + width × dir`. Points that slide along an edge belong to that edge, so both its faces share them.
  type Point = { at: Vec; dir: Vec };
  const points: Point[] = [];
  const slid = new Map<string, number>();
  const base = m.verts.length;
  const point = (at: Vec, dir: Vec) => base + points.push({ at, dir }) - 1;
  const slide = (fan: number, v: number, x: number) => {
    const key = `${fan}:${v}>${x}`;
    if (!slid.has(key)) slid.set(key, point(m.verts[v], norm(sub(m.verts[x], m.verts[v]))));
    return slid.get(key)!;
  };
  // each face corner's points, from its previous side to its next side
  const corner: number[][][] = m.faces.map((f, i) => {
    const nor = faceNormal(m, i);
    return f.v.map((v) => {
      const fan = fanOf.get(`${i}:${v}`)!;
      if (!fans[fan].cut) return [v];
      const { p, n } = cornerAt(i, v), a = isSel(p, v), b = isSel(v, n);
      if (a && b) {
        // step in from both edges
        const n1 = norm(cross(nor, sub(m.verts[v], m.verts[p]))), n2 = norm(cross(nor, sub(m.verts[n], m.verts[v])));
        return [point(m.verts[v], mul(addv(n1, n2), 1 / Math.max(0.2, 1 + dot(n1, n2))))];
      }
      if (a) return [slide(fan, v, n)];
      if (b) return [slide(fan, v, p)];
      return [slide(fan, v, p), slide(fan, v, n)];
    });
  });
  // how wide it can go: no side of any face may shrink below a tenth of its length
  const move = (i: number): Vec => (i < base ? [0, 0, 0] : points[i - base].dir);
  let w = Math.max(0, width);
  m.faces.forEach((f, i) => f.v.forEach((v, k) => {
    const k2 = (k + 1) % f.v.length, d = sub(m.verts[f.v[k2]], m.verts[v]);
    const from = corner[i][k], shrink = -dot(sub(move(corner[i][k2][0]), move(from[from.length - 1])), d);
    if (shrink > 1e-12) w = Math.min(w, (0.9 * dot(d, d)) / shrink);
  }));
  const verts = [...m.verts, ...points.map((q) => addv(q.at, mul(q.dir, w)))];

  const uvAt = m.faces.map((_, i) => uvMap(m, i));
  const faces: Face[] = m.faces.map((f, i) => {
    const v = corner[i].flat();
    return face(v, f.mat, uvAt[i] && v.map((x) => uvAt[i]!(verts[x])));
  });
  // a strip for each bevelled edge (it takes the paint along the first face's side)
  for (const [a, b] of sel.values()) {
    const f1 = run(a, b), f2 = run(b, a);
    const at = (f: number, v: number) => corner[f][m.faces[f].v.indexOf(v)][0];
    const A1 = at(f1, a), B1 = at(f1, b), A2 = at(f2, a), B2 = at(f2, b);
    const ua = uvAt[f1]?.(verts[A1]), ub = uvAt[f1]?.(verts[B1]);
    faces.push(face([B1, A1, A2, B2], m.faces[f1].mat, ua && [ub!, ua, ua, ub!]));
  }
  // a face to close each corner where more than two points are left
  for (const { ring, cut } of fans) {
    if (!cut) continue;
    const loop: number[] = [];
    for (const c of ring) for (const q of [...corner[c.f][c.k]].reverse()) if (loop[loop.length - 1] !== q) loop.push(q);
    while (loop.length > 1 && loop[0] === loop[loop.length - 1]) loop.pop();
    if (loop.length < 3) continue;
    const f = ring[0].f, u = uvAt[f]?.(verts[corner[f][ring[0].k][0]]);
    faces.push(face(loop, m.faces[f].mat, u && loop.map(() => u)));
  }
  return compact({ verts, faces });
}

/** From a spot on a face to its place on the texture (null if the face has no UVs). */
function uvMap(m: Mesh, i: number): ((p: Vec) => UV) | null {
  const f = m.faces[i];
  if (!f.uv || f.uv.length !== f.v.length) return null;
  // measure from the face's biggest triangle
  let best: [number, number, number] = [0, 1, 2], big = -1;
  for (const t of triangulate(m, f.v)) {
    const [a, b, c] = t.map((k) => m.verts[f.v[k]]), area = len(cross(sub(b, a), sub(c, a)));
    if (area > big) {
      big = area;
      best = t;
    }
  }
  const [a, b, c] = best.map((k) => m.verts[f.v[k]]), [ua, ub, uc] = best.map((k) => f.uv![k]);
  const e1 = sub(b, a), e2 = sub(c, a), d11 = dot(e1, e1), d12 = dot(e1, e2), d22 = dot(e2, e2), den = d11 * d22 - d12 * d12;
  if (!(den > 1e-24)) return () => [...ua] as UV;
  return (p) => {
    const q = sub(p, a), x = dot(q, e1), y = dot(q, e2);
    const s = (d22 * x - d12 * y) / den, t = (d11 * y - d12 * x) / den;
    return [ua[0] + (ub[0] - ua[0]) * s + (uc[0] - ua[0]) * t, ua[1] + (ub[1] - ua[1]) * s + (uc[1] - ua[1]) * t];
  };
}

/** Pull vertices to their middle and join them into one. */
export function mergeAtCenter(m: Mesh, idx: number[]): Mesh {
  const list = [...new Set(idx)];
  if (list.length < 2) return clone(m);
  const c = centerOf(m, list), keep = list[0], gone = new Set(list);
  const out = clone(m);
  out.verts[keep] = c;
  out.faces = out.faces.map((f) => ({ ...f, v: f.v.map((x) => (gone.has(x) ? keep : x)) }));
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
  for (const i of new Set(idx)) turnRound(out.faces[i]);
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
          if (same) turnRound(out.faces[g]); // runs the shared edge the same way: turn it round
          seen.add(g);
          queue.push(g);
        }
      }
    }
    const vol = volume({ verts: out.verts, faces: piece.map((f) => out.faces[f]) });
    if (vol < 0) for (const f of piece) turnRound(out.faces[f]);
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
      for (const [a, b, c] of triangulate(m, f.v)) tri(f.mat, base + a, base + b, base + c);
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
    for (const f of m.faces) for (const [a, b, c] of triangulate(m, f.v)) tri(f.mat, f.v[a], f.v[b], f.v[c]);
  } else {
    m.faces.forEach((f, i) => {
      const n = faceNormal(m, i), base = positions.length / 3;
      for (const v of f.v) {
        positions.push(...m.verts[v]);
        normals.push(...n);
      }
      for (const [a, b, c] of triangulate(m, f.v)) tri(f.mat, base + a, base + b, base + c);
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
