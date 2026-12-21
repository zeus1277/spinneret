/** Loom's editing session: modes, selection, modal tools (like Blender's), undo, materials, saving. */
import { describe, it, expect } from "vitest";
import { LoomSession, newDoc, parseDoc, docToText } from "./session";
import * as M from "./mesh";

const topFace = (s: LoomSession) => s.mesh()!.faces.findIndex((_, i) => M.faceNormal(s.mesh()!, i)[1] > 0.9);

describe("Loom session", () => {
  it("a new model is one cube and a grey material; Tab goes into edit mode", () => {
    const s = new LoomSession(newDoc());
    expect(s.doc.objects.map((o) => o.name)).toEqual(["Cube"]);
    expect(s.doc.materials[0].color).toBe("#c8c8c8");
    expect(s.mode).toBe("object");
    s.toggleEdit();
    expect(s.mode).toBe("edit");
    expect(s.selectMode).toBe("vert");
  });

  it("E extrudes the selected face and then moves it with the mouse; Enter keeps it, Esc undoes it", () => {
    const s = new LoomSession(newDoc());
    s.toggleEdit();
    s.setSelectMode("face");
    s.select("face", topFace(s));
    s.begin("extrude");
    s.update(1.5);
    expect(s.modal?.kind).toBe("extrude");
    s.confirm();
    expect(s.mesh()!.faces.length).toBe(10);
    expect(M.volume(s.mesh()!)).toBeCloseTo(8 + 4 * 1.5);
    expect(s.sel.faces.size).toBe(1); // the new top face stays selected
    s.begin("extrude");
    s.update(1);
    s.cancel();
    expect(s.mesh()!.faces.length).toBe(10);
    s.undo();
    expect(s.mesh()!.faces.length).toBe(6);
    s.redo();
    expect(s.mesh()!.faces.length).toBe(10);
  });

  it("G moves the selection; X, Y or Z locks it to one axis", () => {
    const s = new LoomSession(newDoc());
    s.toggleEdit();
    s.select("vert", 0);
    const v0 = [...s.mesh()!.verts[0]];
    s.begin("grab");
    s.setAxis("y");
    s.update([3, 2, 1]);
    s.confirm();
    expect(s.mesh()!.verts[0]).toEqual([v0[0], v0[1] + 2, v0[2]]);
    // in object mode, G moves the object
    s.toggleEdit();
    s.begin("grab");
    s.update([1, 0, 0]);
    s.confirm();
    expect(s.doc.objects[0].position).toEqual([1, 0, 0]);
  });

  it("R rotates and S scales around the selection's middle", () => {
    const s = new LoomSession(newDoc());
    s.toggleEdit();
    s.selectAll();
    s.begin("scale");
    s.update(2);
    s.confirm();
    expect(M.volume(s.mesh()!)).toBeCloseTo(64);
    s.begin("rotate");
    s.setAxis("z");
    s.update(Math.PI / 4);
    s.confirm();
    expect(M.volume(s.mesh()!)).toBeCloseTo(64);
    expect(s.mesh()!.verts[0][2]).toBeCloseTo(-2); // z unchanged by a turn round z
  });

  it("I insets, Ctrl+B bevels, Ctrl+R loop cuts, M merges, X deletes; the mesh stays valid", () => {
    const s = new LoomSession(newDoc());
    s.toggleEdit();
    s.setSelectMode("face");
    s.select("face", topFace(s));
    s.begin("inset");
    s.update(0.3);
    s.confirm();
    expect(s.mesh()!.faces.length).toBe(10);
    s.setSelectMode("edge");
    s.selectNone();
    s.select("edge", M.edgeKey(...M.edges(s.mesh()!)[0]));
    s.begin("bevel");
    s.update(0.1);
    s.confirm();
    expect(M.validate(s.mesh()!)).toEqual([]);
    s.loopCut(M.edges(s.mesh()!)[2]);
    expect(M.validate(s.mesh()!)).toEqual([]);
    s.setSelectMode("vert");
    s.selectNone();
    const [a, b] = M.edges(s.mesh()!)[0]; // the two ends of an edge (collapsing it)
    s.select("vert", a);
    s.select("vert", b, true);
    s.merge();
    expect(M.validate(s.mesh()!)).toEqual([]);
    const n = s.mesh()!.faces.length;
    s.setSelectMode("face");
    s.selectNone();
    s.select("face", 0);
    s.deleteSelected();
    expect(s.mesh()!.faces.length).toBe(n - 1);
  });

  it("selection follows the select mode: whole faces stay selected when switching to face mode", () => {
    const s = new LoomSession(newDoc());
    s.toggleEdit();
    const f = s.mesh()!.faces[topFace(s)].v;
    for (const v of f) s.select("vert", v, true);
    s.select("vert", s.mesh()!.faces[0].v.find((v) => !f.includes(v))!, true); // one stray vertex
    s.setSelectMode("face");
    expect([...s.sel.faces]).toEqual([topFace(s)]);
    s.setSelectMode("vert");
    expect(s.sel.verts.size).toBe(4);
    s.toggleAll();
    expect(s.sel.verts.size).toBe(0);
    s.toggleAll();
    expect(s.sel.verts.size).toBe(8);
  });

  it("Shift+A adds a shape: a new object in object mode, part of the mesh in edit mode", () => {
    const s = new LoomSession(newDoc());
    s.add("cylinder");
    expect(s.doc.objects.map((o) => o.name)).toEqual(["Cube", "Cylinder"]);
    expect(s.active).toBe(1);
    s.toggleEdit();
    const before = s.mesh()!.faces.length;
    s.add("cube");
    expect(s.mesh()!.faces.length).toBe(before + 6);
    expect(s.sel.verts.size).toBe(8); // the new part is selected
    s.toggleEdit();
    s.duplicateObject();
    expect(s.doc.objects.length).toBe(3);
    s.deleteObject();
    expect(s.doc.objects.length).toBe(2);
  });

  it("materials: add one, give it to the selected faces; mirror and smooth per object", () => {
    const s = new LoomSession(newDoc());
    const red = s.addMaterial("Red", "#cc3333");
    s.toggleEdit();
    s.setSelectMode("face");
    s.select("face", topFace(s));
    s.assignMaterial(red);
    expect(s.mesh()!.faces[topFace(s)].mat).toBe(red);
    s.setMaterial(red, { color: "#ff0000" });
    expect(s.doc.materials[red].color).toBe("#ff0000");
    s.setObject({ mirror: true, smooth: true, name: "Rock" });
    expect(s.doc.objects[0]).toMatchObject({ mirror: true, smooth: true, name: "Rock" });
    s.undo();
    expect(s.doc.objects[0].name).toBe("Cube");
  });

  it("saves as text and loads back; a broken file is a clear error", () => {
    const s = new LoomSession(newDoc());
    s.add("torus");
    const text = docToText(s.doc);
    const back = parseDoc(text);
    expect(back).toEqual(s.doc);
    expect(() => parseDoc('{"objects": 3}')).toThrow(/isn't a Loom model/);
    expect(() => parseDoc("not json")).toThrow(/isn't a Loom model/);
    expect(parseDoc("").objects.length).toBe(1); // an empty file is a new model
  });

  it("tells listeners when something changes", () => {
    const s = new LoomSession(newDoc());
    let n = 0;
    s.subscribe(() => n++);
    s.toggleEdit();
    s.selectAll();
    expect(n).toBeGreaterThanOrEqual(2);
  });
});
