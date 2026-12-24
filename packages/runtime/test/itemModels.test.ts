import { describe, expect, it } from "vitest";
import { ItemModels, modelBounds, modelFromLoom, modelGeometry, modelIcon } from "../src/index";

const loom = (objects: object[]) => JSON.stringify({ version: 1, materials: [{ name: "M", color: "#fff", roughness: 1, metalness: 0 }], objects });
const obj = (position: number[], size: number, cells: Record<string, number>, palette = ["#ff0000", "#00ff00"]) => ({ name: "v", position, rotation: [0, 0, 0], scale: [1, 1, 1], mesh: { verts: [], faces: [] }, mirror: false, smooth: false, voxels: { size, palette, cells } });

describe("item models", () => {
  it("reads every voxel object of a Loom file, where it sits, with one palette", () => {
    // (Loom numbers colours from 0)
    const m = modelFromLoom(loom([obj([0, 0, 0], 0.0625, { "0,0,0": 0, "1,0,0": 1 }), obj([0.125, 0, 0], 0.0625, { "0,0,0": 0 }, ["#0000ff"])]))!;
    expect(m.size).toBe(0.0625);
    expect(Object.keys(m.cells).sort()).toEqual(["0,0,0", "1,0,0", "2,0,0"]);
    expect(m.palette).toEqual(["#ff0000", "#00ff00", "#0000ff"]);
    expect(m.cells["2,0,0"]).toBe(3);
    expect(modelBounds(m)).toEqual({ min: [0, 0, 0], size: [3, 1, 1] });
    expect(modelFromLoom(loom([{ ...obj([0, 0, 0], 1, {}), voxels: undefined }]))).toBeNull();
  });

  it("makes a mesh without the hidden faces between cubes, centred and standing on the ground", () => {
    const g = modelGeometry({ size: 0.5, palette: ["#808080"], cells: { "0,0,0": 1, "1,0,0": 1 } });
    // two cubes side by side: 10 outside faces, 4 corners each
    expect(g.getAttribute("position").count).toBe(40);
    g.computeBoundingBox();
    expect(g.boundingBox!.min.toArray()).toEqual([-0.5, 0, -0.25]);
    expect(g.boundingBox!.max.toArray()).toEqual([0.5, 0.5, 0.25]);
  });

  it("keeps models by item, with a version that moves when they change", () => {
    ItemModels.clear();
    const v = ItemModels.version;
    ItemModels.set("pick", { size: 1 / 16, palette: ["#888888"], cells: { "0,0,0": 1 } });
    expect(ItemModels.has("pick")).toBe(true);
    expect(ItemModels.list()).toEqual(["pick"]);
    expect(ItemModels.version).toBeGreaterThan(v);
    expect(ItemModels.geometry("pick")).toBe(ItemModels.geometry("pick")); // shared
    expect(ItemModels.geometry("nothing")).toBeNull();
    expect(modelIcon(ItemModels.get("pick")!)).toBeNull(); // no canvas in tests
    ItemModels.clear();
    expect(ItemModels.has("pick")).toBe(false);
  });
});
