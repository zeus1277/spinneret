/** Loom's mesh tools: every tool leaves a valid mesh, and closed shapes stay closed. */
import { describe, it, expect } from "vitest";
import * as M from "./mesh";

const closed = (m: M.Mesh) => M.boundaryEdges(m).length === 0;
const ok = (m: M.Mesh) => expect(M.validate(m)).toEqual([]);
const top = (m: M.Mesh) => m.faces.findIndex((_, i) => M.faceNormal(m, i)[1] > 0.9);

describe("primitives", () => {
  it("are valid, closed (except the plane) and face outwards", () => {
    for (const [name, m] of [["cube", M.cube()], ["cylinder", M.cylinder()], ["sphere", M.uvSphere()], ["torus", M.torus()]] as const) {
      ok(m);
      expect(closed(m), name).toBe(true);
      expect(M.volume(m), name).toBeGreaterThan(0);
    }
    const p = M.plane();
    ok(p);
    expect(M.boundaryEdges(p).length).toBe(4);
    expect(M.cube().verts.length).toBe(8);
    expect(M.cube().faces.length).toBe(6);
    expect(M.volume(M.cube(2))).toBeCloseTo(8);
  });
});

describe("tools", () => {
  it("move, rotate and scale act on the chosen vertices only, and don't change the input", () => {
    const m = M.cube();
    const before = JSON.stringify(m);
    const moved = M.translate(m, [0, 1], [0, 3, 0]);
    expect(JSON.stringify(m)).toBe(before);
    expect(moved.verts[0][1]).toBeCloseTo(m.verts[0][1] + 3);
    expect(moved.verts[2]).toEqual(m.verts[2]);
    const sc = M.scale(m, m.verts.map((_, i) => i), [2, 2, 2], [0, 0, 0]);
    expect(M.volume(sc)).toBeCloseTo(64);
    const rot = M.rotate(m, m.verts.map((_, i) => i), [0, 1, 0], Math.PI / 2, [0, 0, 0]);
    ok(rot);
    expect(M.volume(rot)).toBeCloseTo(8);
  });

  it("extrude pushes faces out along their normal and builds walls round them", () => {
    const m = M.cube();
    const t = top(m);
    const r = M.extrudeFaces(m, [t], 1);
    ok(r.mesh);
    expect(closed(r.mesh)).toBe(true);
    expect(r.mesh.verts.length).toBe(12);
    expect(r.mesh.faces.length).toBe(10);
    expect(M.volume(r.mesh)).toBeCloseTo(12);
    expect(M.faceCenter(r.mesh, r.faces[0])[1]).toBeCloseTo(2);
    // two neighbouring faces extruded together: one region, no wall between them
    const two = M.extrudeFaces(m, [t, m.faces.findIndex((_, i) => M.faceNormal(m, i)[0] > 0.9)], 0.5);
    ok(two.mesh);
    expect(closed(two.mesh)).toBe(true);
  });

  it("inset makes a smaller face inside each face", () => {
    const m = M.cube();
    const r = M.insetFaces(m, [top(m)], 0.5); // halfway to the middle
    ok(r.mesh);
    expect(closed(r.mesh)).toBe(true);
    expect(r.mesh.verts.length).toBe(12);
    expect(r.mesh.faces.length).toBe(10);
    expect(M.faceArea(r.mesh, r.faces[0])).toBeCloseTo(1); // the 2 × 2 top, each corner halfway to the middle → 1 × 1
  });

  it("loop cut splits a ring of quads; it closes round a cube and stops at a cylinder's caps", () => {
    const m = M.cube();
    const e = M.edges(m)[0];
    const r = M.loopCut(m, e, 0.5);
    ok(r.mesh);
    expect(closed(r.mesh)).toBe(true);
    expect(r.mesh.verts.length).toBe(12);
    expect(r.mesh.faces.length).toBe(10);
    expect(r.verts.length).toBe(4);
    const c = M.cylinder(1, 2, 8);
    const vertical = M.edges(c).find(([a, b]) => Math.abs(c.verts[a][1] - c.verts[b][1]) > 1)!;
    const rc = M.loopCut(c, vertical, 0.5);
    ok(rc.mesh);
    expect(closed(rc.mesh)).toBe(true);
    expect(rc.verts.length).toBe(8); // round the middle
    const horizontal = M.edges(c).find(([a, b]) => Math.abs(c.verts[a][1] - c.verts[b][1]) < 1e-6)!;
    const rh = M.loopCut(c, horizontal, 0.5); // a cap edge: the ring is just the side quad, stopping at the caps
    ok(rh.mesh);
    expect(closed(rh.mesh)).toBe(true);
  });

  it("bevel one edge of a cube: a sloped face where the edge was, still closed", () => {
    const m = M.cube();
    const r = M.bevelEdges(m, [M.edges(m)[0]], 0.25);
    ok(r);
    expect(closed(r)).toBe(true);
    expect(r.verts.length).toBe(10);
    expect(r.faces.length).toBe(7);
    expect(M.volume(r)).toBeCloseTo(8 - 0.25 * 0.25 * 2 / 2);
  });

  it("bevel every edge of a cube: 6 faces, 12 strips, 8 corner triangles, closed", () => {
    const m = M.cube();
    const r = M.bevelEdges(m, M.edges(m), 0.2);
    ok(r);
    expect(closed(r)).toBe(true);
    expect(r.verts.length).toBe(24);
    expect(r.faces.length).toBe(26);
    expect(M.volume(r)).toBeLessThan(8);
    expect(M.volume(r)).toBeGreaterThan(7);
  });

  it("merge pulls vertices to their centre: a cube's top becomes a point (a pyramid)", () => {
    const m = M.cube();
    const tv = m.faces[top(m)].v;
    const r = M.mergeAtCenter(m, tv);
    ok(r);
    expect(closed(r)).toBe(true);
    expect(r.verts.length).toBe(5);
    expect(r.faces.length).toBe(5);
  });

  it("delete faces opens a hole; delete vertices removes the faces that used them", () => {
    const m = M.cube();
    const df = M.deleteFaces(m, [0]);
    ok(df);
    expect(df.faces.length).toBe(5);
    expect(M.boundaryEdges(df).length).toBe(4);
    const dv = M.deleteVerts(m, [0]);
    ok(dv);
    expect(dv.verts.length).toBe(7);
    expect(dv.faces.length).toBe(3);
  });

  it("recalculate normals turns flipped faces back outwards", () => {
    const m = M.flipFaces(M.cube(), [0, 3]);
    expect(M.validate(m).length).toBeGreaterThan(0); // inconsistent winding is reported
    const r = M.recalcNormals(m);
    ok(r);
    expect(M.volume(r)).toBeCloseTo(8);
    expect(M.volume(M.recalcNormals(M.flipFaces(M.cube(), [0, 1, 2, 3, 4, 5])))).toBeCloseTo(8);
  });
});

describe("evaluating an object for drawing", () => {
  it("mirror on x copies the half across and welds the middle; flat or smooth normals", () => {
    // a half box: x from 0 to 1, open on the x = 0 side
    const m = M.deleteFaces(M.scale(M.translate(M.cube(), M.cube().verts.map((_, i) => i), [1, 0, 0]), M.cube().verts.map((_, i) => i), [0.5, 1, 1], [0, 0, 0]), []);
    const open = M.deleteFaces(m, [m.faces.findIndex((_, i) => M.faceNormal(m, i)[0] < -0.9)]);
    const whole = M.applyMirror(open);
    ok(whole);
    expect(closed(whole)).toBe(true);
    expect(M.volume(whole)).toBeCloseTo(8); // the whole 2 × 2 × 2 box
    const flat = M.evaluate({ mesh: M.cube(), smooth: false, mirror: false });
    expect(flat.positions.length / 3).toBe(24); // each face has its own corners
    const smooth = M.evaluate({ mesh: M.cube(), smooth: true, mirror: false });
    expect(smooth.positions.length / 3).toBe(8);
    expect(smooth.indices.length).toBe(36);
  });

  it("each material gets its own group of triangles", () => {
    const m = M.setMaterial(M.cube(), [0, 1], 1);
    const e = M.evaluate({ mesh: m, smooth: false, mirror: false });
    expect(e.groups).toEqual([{ start: 0, count: 24, material: 0 }, { start: 24, count: 12, material: 1 }]);
  });
});

describe("more shapes and combinations", () => {
  it("bevel works on other shapes: a cylinder's cap rim, and a cube after an extrude", () => {
    const c = M.cylinder(1, 2, 8);
    const rim = M.edges(c).filter(([a, b]) => c.verts[a][1] > 0.9 && c.verts[b][1] > 0.9);
    const r = M.bevelEdges(c, rim, 0.1);
    ok(r);
    expect(closed(r)).toBe(true);
    expect(M.volume(r)).toBeLessThan(M.volume(c));
    const e = M.extrudeFaces(M.cube(), [top(M.cube())], 1).mesh;
    const b = M.bevelEdges(e, M.edges(e).slice(0, 5), 0.1);
    ok(b);
    expect(closed(b)).toBe(true);
  });

  it("loop cut round a sphere (a closed ring, with triangles at the poles)", () => {
    const s = M.uvSphere(1, 12, 6);
    const ringEdge = M.edges(s).find(([a, b]) => Math.abs(s.verts[a][1] - s.verts[b][1]) > 0.1 && s.verts[a][1] < 0.6 && s.verts[a][1] > -0.6 && s.verts[b][1] < 0.6 && s.verts[b][1] > -0.6)!;
    const r = M.loopCut(s, ringEdge, 0.5);
    ok(r.mesh);
    expect(closed(r.mesh)).toBe(true);
    expect(r.verts.length).toBe(12);
  });

  it("no tool changes the mesh it was given (so undo is just keeping the old one)", () => {
    const m = M.cube();
    const before = JSON.stringify(m);
    M.extrudeFaces(m, [0], 1);
    M.insetFaces(m, [0], 0.3);
    M.loopCut(m, M.edges(m)[0], 0.5);
    M.bevelEdges(m, M.edges(m), 0.2);
    M.mergeAtCenter(m, [0, 1]);
    M.deleteFaces(m, [0]);
    M.deleteVerts(m, [0]);
    M.flipFaces(m, [0]);
    M.setMaterial(m, [0], 2);
    M.recalcNormals(m);
    M.applyMirror(m);
    M.rotate(m, [0], [0, 1, 0], 1, [0, 0, 0]);
    expect(JSON.stringify(m)).toBe(before);
  });
});
