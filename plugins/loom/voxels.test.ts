/** Loom's voxel models: coloured cubes, tools, mirror, merged faces, .vox import. */
import { describe, it, expect } from "vitest";
import * as V from "./voxels";
import * as M from "./mesh";
import { LoomSession, newDoc, parseDoc, docToText } from "./session";

const closed = (m: M.Mesh) => M.boundaryEdges(m).length === 0;

describe("voxel data and tools", () => {
  it("starts with a palette and a voxel size of 1/16 m", () => {
    const v = V.newVoxels();
    expect(v.size).toBeCloseTo(1 / 16);
    expect(v.palette.length).toBeGreaterThanOrEqual(8);
    expect(Object.keys(v.cells).length).toBe(0);
  });

  it("add, erase and paint; nothing changes the input", () => {
    const v = V.newVoxels();
    const a = V.setCells(v, [[0, 0, 0], [1, 0, 0]], 2);
    expect(V.get(a, 1, 0, 0)).toBe(2);
    expect(Object.keys(v.cells).length).toBe(0);
    const b = V.setCells(a, [[1, 0, 0]], null);
    expect(V.get(b, 1, 0, 0)).toBeUndefined();
    const c = V.paintCells(a, [[0, 0, 0], [5, 5, 5]], 4); // painting empty space does nothing
    expect(V.get(c, 0, 0, 0)).toBe(4);
    expect(V.get(c, 5, 5, 5)).toBeUndefined();
  });

  it("box cells between two corners; fill recolours the connected voxels of one colour", () => {
    expect(V.boxCells([0, 0, 0], [2, 1, 0]).length).toBe(6);
    let v = V.setCells(V.newVoxels(), V.boxCells([0, 0, 0], [3, 0, 0]), 1);
    v = V.setCells(v, [[5, 0, 0]], 1); // not connected
    v = V.setCells(v, [[2, 0, 0]], 3); // a different colour in the middle
    const f = V.fill(v, [0, 0, 0], 6);
    expect(V.get(f, 0, 0, 0)).toBe(6);
    expect(V.get(f, 1, 0, 0)).toBe(6);
    expect(V.get(f, 2, 0, 0)).toBe(3);
    expect(V.get(f, 3, 0, 0)).toBe(1); // cut off by the other colour
    expect(V.get(f, 5, 0, 0)).toBe(1);
  });

  it("mirror on X copies every change across (x ↔ -1 - x)", () => {
    let v = V.setCells(V.newVoxels(), [[2, 0, 0]], 1, true);
    expect(V.get(v, -3, 0, 0)).toBe(1);
    v = V.paintCells(v, [[2, 0, 0]], 5, true);
    expect(V.get(v, -3, 0, 0)).toBe(5);
    v = V.setCells(v, [[2, 0, 0]], null, true);
    expect(Object.keys(v.cells).length).toBe(0);
  });
});

describe("voxel meshes", () => {
  it("one voxel is a closed cube of the voxel size", () => {
    const v = { ...V.setCells(V.newVoxels(), [[0, 0, 0]], 1), size: 0.5 };
    const m = V.toMesh(v);
    expect(M.validate(m)).toEqual([]);
    expect(closed(m)).toBe(true);
    expect(m.faces.length).toBe(6);
    expect(M.volume(m)).toBeCloseTo(0.125);
  });

  it("faces merge across voxels of one colour, never across colours", () => {
    const same = V.toMesh(V.setCells(V.newVoxels(), V.boxCells([0, 0, 0], [3, 3, 3]), 1));
    expect(same.faces.length).toBe(6);
    const two = V.toMesh(V.setCells(V.setCells(V.newVoxels(), [[0, 0, 0]], 1), [[1, 0, 0]], 2));
    expect(two.faces.length).toBe(10);
    expect(M.validate(two)).toEqual([]);
    expect(closed(two)).toBe(true);
    // every face keeps its voxel's colour (as the face's material)
    expect(new Set(two.faces.map((f) => f.mat))).toEqual(new Set([1, 2]));
  });

  it("an L shape and a shape with a hole are closed and face outwards", () => {
    let v = V.setCells(V.newVoxels(), V.boxCells([0, 0, 0], [2, 0, 0]), 1);
    v = V.setCells(v, V.boxCells([0, 1, 0], [0, 2, 0]), 1);
    const l = V.toMesh(v);
    expect(M.validate(l)).toEqual([]);
    expect(M.volume(l)).toBeCloseTo(5 * (1 / 16) ** 3);
    const ring = V.setCells(V.newVoxels(), V.boxCells([0, 0, 0], [2, 2, 0]).filter(([x, y]) => !(x === 1 && y === 1)), 1);
    const r = V.toMesh(ring);
    expect(M.validate(r)).toEqual([]);
    expect(closed(r)).toBe(true);
    expect(M.volume(r)).toBeCloseTo(8 * (1 / 16) ** 3);
  });

  it("colours for drawing: each vertex gets its voxel's colour", () => {
    const v = V.setCells(V.newVoxels(), [[0, 0, 0]], 1);
    const e = V.evaluate(v);
    expect(e.colors.length).toBe(e.positions.length);
    expect(e.indices.length).toBe(36);
  });
});

describe(".vox import", () => {
  it("reads MagicaVoxel's SIZE, XYZI and RGBA chunks (z up becomes y up)", () => {
    const chunk = (id: string, content: number[]) => {
      const out = [...id].map((c) => c.charCodeAt(0));
      const n = content.length;
      out.push(n & 255, (n >> 8) & 255, (n >> 16) & 255, n >>> 24, 0, 0, 0, 0);
      return out.concat(content);
    };
    const u32 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, n >>> 24];
    const size = chunk("SIZE", [...u32(4), ...u32(4), ...u32(4)]);
    const xyzi = chunk("XYZI", [...u32(2), 1, 2, 3, 1, 0, 0, 0, 2]);
    const rgba: number[] = [];
    for (let i = 0; i < 256; i++) rgba.push(i === 0 ? 255 : 0, i === 1 ? 255 : 0, 0, 255);
    const rgbaChunk = chunk("RGBA", rgba);
    const children = [...size, ...xyzi, ...rgbaChunk];
    const main = [...[..."MAIN"].map((c) => c.charCodeAt(0)), 0, 0, 0, 0, ...u32(children.length), ...children];
    const file = new Uint8Array([..."VOX ".split("").map((c) => c.charCodeAt(0)), ...u32(150), ...main]);
    const v = V.importVox(file);
    expect(Object.keys(v.cells).length).toBe(2);
    const colours = Object.values(v.cells).map((i) => v.palette[i]);
    expect(colours.sort()).toEqual(["#00ff00", "#ff0000"]);
    expect(() => V.importVox(new Uint8Array([1, 2, 3]))).toThrow(/isn't a \.vox file/);
  });
});

describe("voxel objects in a Loom session", () => {
  it("Shift+A adds a voxel model; in edit mode the tools add, erase, paint, box and fill (with undo)", () => {
    const s = new LoomSession(newDoc());
    s.add("voxels");
    const o = s.obj()!;
    expect(o.voxels).toBeTruthy();
    expect(Object.keys(o.voxels!.cells).length).toBe(1);
    s.toggleEdit();
    s.voxelTool = "add";
    s.voxelColor = 3;
    s.voxelClick({ cell: [0, 0, 0], place: [0, 1, 0] });
    expect(V.get(s.obj()!.voxels!, 0, 1, 0)).toBe(3);
    s.voxelTool = "paint";
    s.voxelColor = 5;
    s.voxelClick({ cell: [0, 0, 0], place: [0, 1, 0] });
    expect(V.get(s.obj()!.voxels!, 0, 0, 0)).toBe(5);
    s.voxelTool = "box";
    s.voxelColor = 2;
    s.voxelClick({ cell: [0, 0, 0], place: [1, 0, 0] });
    expect(s.boxStart).toEqual([1, 0, 0]);
    s.voxelClick({ cell: [0, 0, 0], place: [3, 0, 2] });
    expect(V.get(s.obj()!.voxels!, 3, 0, 2)).toBe(2);
    expect(Object.keys(s.obj()!.voxels!.cells).length).toBe(2 + 9);
    s.voxelTool = "erase";
    s.voxelClick({ cell: [3, 0, 2], place: [3, 1, 2] });
    expect(V.get(s.obj()!.voxels!, 3, 0, 2)).toBeUndefined();
    s.undo();
    expect(V.get(s.obj()!.voxels!, 3, 0, 2)).toBe(2);
    s.voxelTool = "fill";
    s.voxelColor = 7;
    s.voxelClick({ cell: [3, 0, 2], place: [3, 1, 2] });
    expect(V.get(s.obj()!.voxels!, 1, 0, 0)).toBe(7);
    s.setObject({ mirror: true });
    s.voxelTool = "add";
    s.voxelClick({ cell: [0, 0, 0], place: [0, 0, 1] });
    expect(V.get(s.obj()!.voxels!, -1, 0, 1)).toBe(7);
  });

  it("palette colours can change; voxel models save and load; Loom 1 files still open", () => {
    const s = new LoomSession(newDoc());
    s.add("voxels");
    s.setPaletteColor(1, "#123456");
    expect(s.obj()!.voxels!.palette[1]).toBe("#123456");
    const back = parseDoc(docToText(s.doc));
    expect(back).toEqual(s.doc);
    const old = JSON.stringify({ version: 1, materials: [{ name: "M", color: "#fff", roughness: 1, metalness: 0 }], objects: [{ name: "Cube", position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], mesh: M.cube(), mirror: false, smooth: false }] });
    expect(parseDoc(old).objects[0].voxels).toBeUndefined();
  });
});
