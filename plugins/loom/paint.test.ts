/** UV unwrapping and texture painting. */
import { describe, it, expect } from "vitest";
import * as M from "./mesh";
import { smartUnwrap, hasUVs } from "./uv";
import * as T from "./texture";
import { LoomSession, newDoc, parseDoc, docToText } from "./session";

function bboxes(m: M.Mesh) {
  // the UV boxes of each connected group of faces (faces sharing a UV corner are in one group)
  const boxes: { lo: number[]; hi: number[] }[] = [];
  for (const f of m.faces) {
    const us = f.uv!.map((p) => p[0]), vs = f.uv!.map((p) => p[1]);
    boxes.push({ lo: [Math.min(...us), Math.min(...vs)], hi: [Math.max(...us), Math.max(...vs)] });
  }
  return boxes;
}

describe("smart unwrap", () => {
  it("gives every face corner a UV inside 0–1, with faces of a cube not overlapping", () => {
    const m = smartUnwrap(M.cube());
    expect(hasUVs(m)).toBe(true);
    for (const f of m.faces) for (const [u, v] of f.uv!) {
      expect(u).toBeGreaterThanOrEqual(0);
      expect(u).toBeLessThanOrEqual(1);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
    const b = bboxes(m);
    for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) {
      const overlap = b[i].lo[0] < b[j].hi[0] - 1e-9 && b[j].lo[0] < b[i].hi[0] - 1e-9 && b[i].lo[1] < b[j].hi[1] - 1e-9 && b[j].lo[1] < b[i].hi[1] - 1e-9;
      expect(overlap).toBe(false);
    }
  });

  it("keeps the same texture density everywhere, and works on round shapes and extruded ones", () => {
    const m = smartUnwrap(M.cube());
    const area = (f: M.Face) => {
      let a = 0;
      for (let k = 0; k < f.uv!.length; k++) {
        const p = f.uv![k], q = f.uv![(k + 1) % f.uv!.length];
        a += p[0] * q[1] - q[0] * p[1];
      }
      return Math.abs(a / 2);
    };
    const areas = m.faces.map(area);
    for (const a of areas) expect(a).toBeCloseTo(areas[0], 6);
    for (const shape of [M.cylinder(), M.uvSphere(), M.extrudeFaces(M.cube(), [5], 1).mesh]) {
      const u = smartUnwrap(shape);
      expect(hasUVs(u)).toBe(true);
      for (const f of u.faces) for (const [x, y] of f.uv!) expect(x >= 0 && x <= 1 && y >= 0 && y <= 1).toBe(true);
    }
  });

  it("UVs follow faces through moves; changing the shape drops them (unwrap again)", () => {
    const m = smartUnwrap(M.cube());
    expect(hasUVs(M.translate(m, [0], [1, 0, 0]))).toBe(true);
    expect(hasUVs(M.extrudeFaces(m, [0], 1).mesh)).toBe(false);
  });

  it("evaluate gives each face corner its own vertex with its UV", () => {
    const e = M.evaluate({ mesh: smartUnwrap(M.cube()), smooth: true, mirror: false });
    expect(e.uvs!.length / 2).toBe(24);
    expect(e.positions.length / 3).toBe(24);
    expect(M.evaluate({ mesh: M.cube(), smooth: true, mirror: false }).uvs).toBeUndefined();
  });
});

describe("textures", () => {
  it("a new texture is one colour; a dab paints a soft round spot", () => {
    const t = T.newTexture(64, 64, "#ffffff");
    expect([...T.pixel(t, 10, 10)]).toEqual([255, 255, 255, 255]);
    T.dab(t, 0.5, 0.5, 6, "#ff0000", 1, 1);
    expect([...T.pixel(t, 32, 32)]).toEqual([255, 0, 0, 255]);
    expect([...T.pixel(t, 32, 45)]).toEqual([255, 255, 255, 255]);
    const soft = T.newTexture(64, 64, "#000000");
    T.dab(soft, 0.5, 0.5, 8, "#ffffff", 0, 1);
    expect(T.pixel(soft, 32, 32)[0]).toBeGreaterThan(200);
    expect(T.pixel(soft, 38, 32)[0]).toBeGreaterThan(0);
    expect(T.pixel(soft, 38, 32)[0]).toBeLessThan(200);
  });

  it("fills a UV triangle; saves as text and reads back exactly", () => {
    const t = T.newTexture(32, 32, "#000000");
    T.fillPolygon(t, [[0, 0], [1, 0], [0, 1]], "#00ff00");
    expect(T.pixel(t, 2, 29)[1]).toBe(255); // v = 1 is the top row
    expect(T.pixel(t, 29, 2)[1]).toBe(0);
    const back = T.decode(T.encode(t));
    expect(back.w).toBe(32);
    expect([...back.data]).toEqual([...t.data]);
  });
});

describe("paint mode", () => {
  it("entering paint mode unwraps the object and gives it a texture; a stroke is one undo step", () => {
    const s = new LoomSession(newDoc());
    s.setMode("paint");
    expect(s.mode).toBe("paint");
    expect(hasUVs(s.mesh()!)).toBe(true);
    const tex = s.texture()!;
    expect(tex.w).toBe(256);
    const before = [...tex.data];
    s.brush = { color: "#3366ff", size: 10, hardness: 1, opacity: 1 };
    s.beginStroke();
    s.paintAt([0.1, 0.1]);
    s.paintAt([0.12, 0.1]);
    s.endStroke();
    expect([...s.texture()!.data]).not.toEqual(before);
    s.undo();
    expect([...s.texture()!.data]).toEqual(before);
    s.redo();
    expect([...s.texture()!.data]).not.toEqual(before);
  });

  it("fill face paints a whole face; the texture saves with the model", () => {
    const s = new LoomSession(newDoc());
    s.setMode("paint");
    s.brush = { color: "#ff0000", size: 4, hardness: 1, opacity: 1 };
    s.fillFace(0);
    const t = s.texture()!;
    const [u, v] = s.mesh()!.faces[0].uv![0];
    const c = M.centerOf({ verts: s.mesh()!.faces[0].uv!.map(([a, b]) => [a, b, 0] as M.Vec), faces: [] }, [0, 1, 2, 3]);
    void u;
    void v;
    expect([...T.pixel(t, Math.floor(c[0] * t.w), Math.floor((1 - c[1]) * t.h))]).toEqual([255, 0, 0, 255]);
    const back = parseDoc(docToText(s.doc));
    expect(back.objects[0].texture!.rgba).toBe(s.doc.objects[0].texture!.rgba);
    expect(() => new LoomSession(newDoc()).add("voxels")).not.toThrow();
  });

  it("voxel objects don't have a paint mode (they're painted with the voxel paint tool)", () => {
    const s = new LoomSession(newDoc());
    s.add("voxels");
    s.setMode("paint");
    expect(s.mode).toBe("object");
  });
});

describe("drawing and export", async () => {
  const { geometryOf, materialsFor } = await import("./export");
  it("voxel objects draw with a colour per vertex; painted objects with UVs and their texture", () => {
    const s = new LoomSession(newDoc());
    s.add("voxels");
    const vg = geometryOf(s.obj()!);
    expect(vg.getAttribute("color").count).toBe(vg.getAttribute("position").count);
    expect(materialsFor(s.doc, s.obj()!).every((m) => m.vertexColors)).toBe(true);
    s.setActive(0);
    s.setMode("paint");
    const pg = geometryOf(s.obj()!);
    expect(pg.getAttribute("uv").count).toBe(pg.getAttribute("position").count);
    expect(materialsFor(s.doc, s.obj()!).every((m) => !!m.map)).toBe(true);
    s.setMode("object");
    expect(materialsFor(s.doc, newDoc().objects[0]).every((m) => !m.map && !m.vertexColors)).toBe(true);
  });
});
