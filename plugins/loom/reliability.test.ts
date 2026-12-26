/** The promises Loom makes: faces fill properly, no tool tears a model or wipes its paint, and nothing gets lost. */
import { describe, it, expect } from "vitest";
import * as THREE from "three";
import * as M from "./mesh";
import type { Mesh, Vec } from "./mesh";
import { hasUVs, smartUnwrap } from "./uv";
import * as T from "./texture";
import { LoomSession, docToText, newDoc, parseDoc } from "./session";

/** A repeatable random number generator, so a failure can be run again. */
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const polygon = (p: [number, number][]): Mesh => ({ verts: p.map(([x, y]) => [x, y, 0] as Vec), faces: [{ v: p.map((_, i) => i), mat: 0 }] });
const drawnArea = (m: Mesh) => {
  const e = M.evaluate({ mesh: m, smooth: false, mirror: false });
  let a = 0;
  for (let i = 0; i < e.indices.length; i += 3) {
    const [p, q, r] = [0, 1, 2].map((k) => e.positions.slice(e.indices[i + k] * 3, e.indices[i + k] * 3 + 3));
    const u = q.map((x, k) => x - p[k]), v = r.map((x, k) => x - p[k]);
    a += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
  }
  return a;
};
const prism = (p: [number, number][]): Mesh => {
  const n = p.length;
  return M.recalcNormals({
    verts: [...p.map(([x, y]) => [x, y, 0] as Vec), ...p.map(([x, y]) => [x, y, 1] as Vec)],
    faces: [{ v: [...Array(n).keys()], mat: 0 }, { v: [...Array(n).keys()].map((i) => n + i), mat: 0 }, ...p.map((_, i) => ({ v: [i, (i + 1) % n, n + ((i + 1) % n), n + i], mat: 0 }))],
  });
};
const L: [number, number][] = [[0, 0], [3, 0], [3, 1], [1, 1], [1, 3], [0, 3]];
const C: [number, number][] = [[0, 0], [3, 0], [3, 1], [1, 1], [1, 2], [3, 2], [3, 3], [0, 3]];

describe("faces that bend inwards", () => {
  const star = [...Array(10).keys()].map((i) => [Math.cos((i * Math.PI) / 5) * (i % 2 ? 0.4 : 1), Math.sin((i * Math.PI) / 5) * (i % 2 ? 0.4 : 1)] as [number, number]);
  it("fill only what's inside them, from whichever corner they start", () => {
    for (const shape of [L, C, star])
      for (let s = 0; s < shape.length; s++)
        for (const p of [[...shape.slice(s), ...shape.slice(0, s)], [...shape.slice(s), ...shape.slice(0, s)].reverse()]) expect(drawnArea(polygon(p))).toBeCloseTo(M.faceArea(polygon(p), 0), 9);
  });
  it("still fill when corners lie on a straight line", () => {
    expect(drawnArea(polygon([[0, 0], [1, 0], [2, 0], [2, 2], [1, 2], [0, 2], [0, 1]]))).toBeCloseTo(4, 9);
  });
});

/** One random tool on a mesh. Returns null when it doesn't apply. */
function randomTool(m: Mesh, r: () => number): [string, Mesh] {
  const pick = <X,>(a: X[]) => a[Math.floor(r() * a.length)];
  const faces = [...new Set([...Array(1 + Math.floor(r() * 3))].map(() => Math.floor(r() * m.faces.length)))];
  const es = M.edges(m);
  switch (Math.floor(r() * 6)) {
    case 0: return ["extrude", M.extrudeFaces(m, faces, 0.1 + r() * 0.5).mesh];
    case 1: return ["inset", M.insetFaces(m, faces, 0.1 + r() * 0.6).mesh];
    case 2: return ["loop cut", M.loopCut(m, pick(es), 0.2 + r() * 0.6).mesh];
    case 3: return ["bevel", M.bevelEdges(m, [pick(es), pick(es), pick(es)], 0.01 + r() * 3)];
    case 4: return ["bevel all", es.length < 60 ? M.bevelEdges(m, es, 0.02 + r()) : m];
    default: return ["move", M.translate(m, m.faces[faces[0]].v, [r() * 0.2, r() * 0.2, r() * 0.2])];
  }
}
const starts: [string, () => Mesh][] = [["cube", () => M.cube()], ["cylinder", () => M.cylinder(1, 2, 7)], ["sphere", () => M.uvSphere(1, 6, 4)], ["torus", () => M.torus(1, 0.3, 6, 4)], ["C", () => prism(C)]];

describe("tools never tear a model", () => {
  for (const [name, make] of starts)
    it(`${name}: 120 random runs of tools leave it solid`, () => {
      for (let seed = 1; seed <= 120; seed++) {
        const r = rng(seed), log: string[] = [];
        let m = make();
        for (let i = 0; i < 6 && m.faces.length < 1500; i++) {
          const [tool, next] = randomTool(m, r);
          log.push(tool);
          m = next;
          const why = `seed ${seed}: ${log.join(" → ")}`;
          expect(M.validate(m), why).toEqual([]);
          expect(M.boundaryEdges(m).length, why).toBe(0);
        }
      }
    });
  it("a bevel that's too wide stops before it turns the model inside out", () => {
    for (const [name, make] of starts) {
      const m = make(), b = M.bevelEdges(m, M.edges(m), 50);
      expect(M.volume(b), name).toBeGreaterThan(0);
      expect(M.volume(b), name).toBeLessThan(M.volume(m));
    }
  });
  it("a loop cut that crosses itself has no gaps", () => {
    // a 3-sided corner: rings of quads that turn back across themselves
    let m = M.cube();
    m = M.loopCut(m, M.edges(m)[0]).mesh;
    for (const e of M.edges(m)) {
      const c = M.loopCut(m, e).mesh;
      expect(M.validate(c)).toEqual([]);
      expect(M.boundaryEdges(c).length).toBe(0);
    }
  });
  it("bevelling next to a hole doesn't open the model up", () => {
    const open = M.deleteFaces(M.cube(), [0]);
    for (const e of M.edges(open)) {
      const b = M.bevelEdges(open, [e], 0.2);
      expect(M.validate(b), e.join()).toEqual([]);
      const rim = M.boundaryEdges(b), ends = new Map<number, number>();
      for (const [x, y] of rim) for (const v of [x, y]) ends.set(v, (ends.get(v) ?? 0) + 1);
      expect([...ends.values()].every((n) => n === 2), e.join()).toBe(true); // one clean rim
      // walk the rim: it's a single loop
      const seen = new Set([rim[0][0]]);
      for (let grew = true; grew; ) { grew = false; for (const [x, y] of rim) if (seen.has(x) !== seen.has(y)) { seen.add(x).add(y); grew = true; } }
      expect(seen.size, e.join()).toBe(ends.size);
    }
  });
  it("welding joins corners that are close, wherever they are", () => {
    for (const x of [0.5, 0.95, 1.5, 0.00005, 0.99995]) {
      const m: Mesh = { verts: [[x - 1e-9, 0, 0], [1, 1, 0], [0, 1, 0], [x + 1e-9, 0, 0], [0, 1, 0], [-1, 0, 0]], faces: [{ v: [0, 1, 2], mat: 0 }, { v: [3, 4, 5], mat: 0 }] };
      expect(M.weld(m, 1e-4).verts.length).toBe(4);
    }
  });
});

const painted = () => {
  const s = new LoomSession(newDoc());
  s.setMode("paint");
  s.mesh()!.faces.forEach((_, i) => {
    s.brush = { ...s.brush, color: ["#ff0000", "#00ff00", "#0000ff", "#ffff00", "#ff00ff", "#00ffff"][i] };
    s.fillFace(i);
  });
  s.setMode("edit");
  s.setSelectMode("face");
  return s;
};
/** The paint in the middle of a face. */
const colorOf = (s: LoomSession, i: number) => {
  const uv = s.mesh()!.faces[i].uv!, t = T.decode(s.obj()!.texture!);
  const u = uv.reduce((a, p) => a + p[0], 0) / uv.length, v = uv.reduce((a, p) => a + p[1], 0) / uv.length;
  return [...T.pixel(t, Math.min(t.w - 1, Math.floor(u * t.w)), Math.min(t.h - 1, Math.floor((1 - v) * t.h)))].slice(0, 3).map((c) => (c > 127 ? "f" : "0")).join("");
};
const colorFacing = (s: LoomSession, d: Vec) => colorOf(s, s.mesh()!.faces.findIndex((_, i) => M.faceNormal(s.mesh()!, i).every((x, k) => Math.abs(x - d[k]) < 1e-6)));

describe("paint survives editing", () => {
  const tools: [string, (s: LoomSession) => void][] = [
    ["extrude", (s) => (s.select("face", 5), s.begin("extrude"), s.update(1), s.confirm())],
    ["inset", (s) => (s.select("face", 5), s.begin("inset"), s.update(0.4), s.confirm())],
    ["bevel", (s) => (s.setSelectMode("edge"), s.select("edge", M.edgeKey(...M.edges(s.mesh()!)[0])), s.begin("bevel"), s.update(0.2), s.confirm())],
    ["loop cut", (s) => s.loopCut(M.edges(s.mesh()!)[0])],
    ["merge", (s) => (s.setSelectMode("vert"), s.select("vert", 0), s.select("vert", 1, true), s.merge())],
    ["add a shape", (s) => s.add("cube")],
    ["normals", (s) => s.recalcNormals()],
    ["delete a face", (s) => (s.select("face", 0), s.deleteSelected())],
    ["subtle move", (s) => (s.select("face", 5), s.begin("grab"), s.update([0, 0.5, 0]), s.confirm())],
  ];
  for (const [name, run] of tools)
    it(`${name}: the model keeps its paint, on the same sides`, () => {
      const s = painted();
      const up = colorFacing(s, [0, 1, 0]), front = colorFacing(s, [0, 0, 1]);
      run(s);
      expect(hasUVs(s.mesh()!)).toBe(true);
      expect(colorFacing(s, [0, 1, 0])).toBe(up);
      expect(colorFacing(s, [0, 0, 1])).toBe(front);
      s.setMode("paint"); // new faces get room of their own, and the paint moves with them
      expect(colorFacing(s, [0, 1, 0])).toBe(up);
      expect(colorFacing(s, [0, 0, 1])).toBe(front);
      s.mesh()!.faces.forEach((f, i) => {
        let a = 0;
        f.uv!.forEach((p, k) => { const q = f.uv![(k + 1) % f.uv!.length]; a += (p[0] * q[1] - q[0] * p[1]) / 2; });
        expect(Math.abs(a), `face ${i} has nowhere to paint`).toBeGreaterThan(1e-6);
      });
    });
  it("Unwrap moves the paint along with the faces", () => {
    const s = painted();
    const before = s.mesh()!.faces.map((_, i) => colorOf(s, i));
    s.setMode("object");
    s.setMode("edit");
    s.setSelectMode("face");
    s.select("face", 5);
    s.begin("scale");
    s.update(0.3);
    s.confirm();
    s.setMode("paint");
    s.unwrap();
    expect(s.mesh()!.faces.map((_, i) => colorOf(s, i))).toEqual(before);
  });
  it("turning a face round keeps its picture the right way", () => {
    const m = smartUnwrap(M.cube());
    const f = M.flipFaces(m, [0]);
    for (const v of m.faces[0].v) expect(f.faces[0].uv![f.faces[0].v.indexOf(v)]).toEqual(m.faces[0].uv![m.faces[0].v.indexOf(v)]);
  });
});

describe("undo", () => {
  const snap = (s: LoomSession) => docToText(s.doc);
  it("goes back through anything exactly, and forward again", () => {
    for (let seed = 1; seed <= 60; seed++) {
      const r = rng(seed), s = new LoomSession(newDoc()), states: (string | null)[] = [snap(s)];
      for (let i = 0; i < 25; i++) {
        const nf = s.mesh()?.faces.length ?? 0;
        const go = Math.floor(r() * 14), was = snap(s), steps = s.undoSteps;
        if (go === 0) s.toggleEdit();
        else if (go === 1) s.add((["cube", "plane", "cylinder", "voxels"] as const)[Math.floor(r() * 4)]);
        else if (go === 2) s.setActive(Math.floor(r() * s.doc.objects.length));
        else if (go === 3) s.duplicateObject();
        else if (go === 4) s.deleteSelected();
        else if (go === 5) s.setMode("paint"), s.beginStroke(), s.paintAt([r(), r()]), s.endStroke();
        else if (go === 6) s.merge();
        else if (go === 7) s.unwrap();
        else if (go === 8) s.recalcNormals();
        else if (go < 12) {
          if (nf) s.setSelectMode("face"), s.select("face", Math.floor(r() * nf));
          s.begin((["extrude", "inset", "bevel", "grab", "rotate", "scale"] as const)[Math.floor(r() * 6)]);
          if (s.modal) s.update(s.modal.kind === "grab" ? [r(), r(), r()] : r());
          r() < 0.25 ? s.cancel() : s.confirm();
        } else if (nf && s.mode === "edit") s.loopCut(M.edges(s.mesh()!)[0]);
        s.selVerts(); s.selEdges(); s.selFaces(); // must never point at something that's gone
        for (const o of s.doc.objects) expect(M.validate(o.mesh).filter((x) => !x.includes("isn't used") && !x.includes("more than two") && !x.includes("twice")), `seed ${seed}`).toEqual([]);
        if (s.undoSteps > steps) states.push(...Array(s.undoSteps - steps - 1).fill(null), snap(s)); // null: a step in between
        else expect(snap(s), `seed ${seed}: changed without an undo step`).toBe(was);
      }
      for (let i = states.length - 2; i >= 0; i--) { s.undo(); expect(states[i] === null || snap(s) === states[i], `seed ${seed}, back to ${i}`).toBe(true); }
      for (let i = 1; i < states.length; i++) { s.redo(); expect(states[i] === null || snap(s) === states[i], `seed ${seed}, forward to ${i}`).toBe(true); }
    }
  });
  it("stays quick and small with big painted models", () => {
    const s = new LoomSession(newDoc());
    s.obj()!.mesh = smartUnwrap(s.mesh()!);
    s.obj()!.texture = T.encode(T.newTexture(1024, 1024, "#884422"));
    const t0 = performance.now();
    for (let i = 0; i < 150; i++) s.setObject({ position: [i, 0, 0] });
    s.begin("grab");
    for (let i = 0; i < 300; i++) s.update([i, 0, 0]);
    s.confirm();
    expect(performance.now() - t0).toBeLessThan(500);
  });
  it("Esc gives back the selection too, and an extrude that never moved leaves nothing behind", () => {
    const s = new LoomSession(newDoc());
    s.toggleEdit();
    s.setSelectMode("face");
    s.select("face", 3);
    s.begin("extrude");
    s.update(1);
    s.cancel();
    expect([...s.sel.faces]).toEqual([3]);
    s.begin("extrude");
    s.confirm();
    expect(s.mesh()!.faces.length).toBe(6);
  });
  it("a selection belongs to its object: switching objects can't leave it pointing at nothing", () => {
    const s = new LoomSession(newDoc());
    s.add("sphere");
    s.toggleEdit();
    s.selectAll();
    s.toggleEdit();
    s.setActive(0);
    s.toggleEdit();
    expect(() => { s.setSelectMode("face"); s.begin("grab"); s.update([1, 0, 0]); s.confirm(); s.deleteSelected(); }).not.toThrow();
    for (const v of s.selVerts()) expect(v).toBeLessThan(s.mesh()!.verts.length);
  });
  it("dragging a colour or typing a number is one step, not hundreds", () => {
    const s = new LoomSession(newDoc());
    for (let i = 10; i < 90; i++) s.setMaterial(0, { color: `#${i}${i}${i}` });
    expect(s.undoSteps).toBe(1);
    s.undo();
    expect(s.doc.materials[0].color).toBe("#c8c8c8");
  });
  it("adding a shape while painting makes a new object and leaves paint mode", () => {
    const s = painted();
    s.setMode("paint");
    s.add("sphere");
    expect(s.mode).toBe("object");
    expect(s.doc.objects.length).toBe(2);
  });
  it("Delete in paint mode doesn't take faces away", () => {
    const s = painted();
    s.select("face", 2);
    s.setMode("paint");
    s.deleteSelected();
    expect(s.mesh()!.faces.length).toBe(6);
  });
});

describe("turning objects", () => {
  it("turns round the axis you lock, whichever way the object already faces", () => {
    const s = new LoomSession(newDoc());
    s.setObject({ rotation: [0, 90, 0] });
    s.begin("rotate");
    s.setAxis("x");
    s.update(Math.PI / 2);
    s.confirm();
    // facing +X after the first turn, so a turn round X must leave its front there
    const { x, y, z } = new THREE.Vector3(0, 0, 1).applyEuler(new THREE.Euler(...(s.obj()!.rotation.map((d) => (d * Math.PI) / 180) as Vec)));
    expect([x, y, z].map((v) => Math.round(v * 1e6) / 1e6 + 0)).toEqual([1, 0, 0]);
  });
  it("matches three.js for any turn", () => {
    const r = rng(5);
    for (let i = 0; i < 300; i++) {
      const deg = [r() * 360 - 180, r() * 360 - 180, r() * 360 - 180] as Vec, axis = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), a = r() * 7;
      const q = new THREE.Quaternion().setFromAxisAngle(axis, a).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...(deg.map((d) => (d * Math.PI) / 180) as Vec))));
      const got = new THREE.Quaternion().setFromEuler(new THREE.Euler(...(M.turn(deg, axis.toArray() as Vec, a).map((d) => (d * Math.PI) / 180) as Vec)));
      expect(Math.abs(got.dot(q))).toBeCloseTo(1, 6);
    }
  });
});

describe("unwrapping", () => {
  it("never lays two faces over each other, even on a spiral stair", () => {
    // a ramp that winds round twice: every step faces up and touches the next
    const n = 32, m: Mesh = { verts: [], faces: [] };
    for (let i = 0; i <= n; i++) { const a = (i / 16) * Math.PI * 2; m.verts.push([Math.cos(a), i * 0.05, Math.sin(a)], [Math.cos(a) * 2, i * 0.05, Math.sin(a) * 2]); }
    for (let i = 0; i < n; i++) m.faces.push({ v: [2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1], mat: 0 });
    const s = new LoomSession({ ...newDoc(), objects: [{ ...newDoc().objects[0], mesh: m }] });
    s.setMode("paint");
    s.brush.color = "#ff0000";
    s.fillFace(3);
    expect(s.mesh()!.faces.map((_, i) => colorOf(s, i)).filter((c) => c === "f00").length).toBe(1);
  });
});

describe("opening damaged files", () => {
  const file = (change: (d: any) => void) => {
    const d = JSON.parse(docToText(newDoc()));
    change(d);
    return JSON.stringify(d);
  };
  it("repairs what it can: bad faces go, materials that don't exist become the first", () => {
    const d = parseDoc(file((x) => { x.objects[0].mesh.faces.push({ v: [0, 1], mat: 0 }, { v: [0, 1, 1, 2], mat: 0 }); x.objects[0].mesh.faces[0].mat = 9; x.objects[0].mesh.faces[1].uv = [[0, 0]]; }));
    expect(M.validate(d.objects[0].mesh).filter((s) => s.includes("fewer") || s.includes("repeats"))).toEqual([]);
    expect(d.objects[0].mesh.faces[0].mat).toBe(0);
    expect(d.objects[0].mesh.faces.length).toBeGreaterThanOrEqual(6);
  });
  it("says so plainly when the paint is cut short, instead of crashing later", () => {
    expect(() => parseDoc(file((x) => (x.objects[0].texture = { w: 256, h: 256, rgba: "AAAA" })))).toThrow(/broken texture/);
    expect(() => parseDoc(file((x) => (x.objects[0].texture = { w: 1, h: 1, rgba: "!!" })))).toThrow(/broken texture/);
  });
});
