/** Loom → Send to game: voxel models become the game's own blocks and blueprints (in blocks.json). */
import { describe, it, expect } from "vitest";
import { toGameBlock, addToBlocksFile, gameId } from "./game";
import type { VoxelData } from "./voxels";

/** A model made of `n`×`n`×`n` Loom voxels of `size` metres, colour 1, with colour 2 in its top half. */
function cube(n: number, size: number): VoxelData {
  const cells: Record<string, number> = {};
  for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) for (let z = 0; z < n; z++) cells[`${x},${y},${z}`] = y >= n / 2 ? 2 : 1;
  return { size, palette: ["#000000", "#ff0000", "#00ff00"], cells };
}

describe("toGameBlock", () => {
  it("a 1 m model of small voxels becomes a 4×4×4 block with its colours", () => {
    const b = toGameBlock(cube(16, 1 / 16), { name: "Red Green", kind: "block" });
    expect(b).toMatchObject({ id: "red_green", name: "Red Green", kind: "block", size: [4, 4, 4], palette: ["#ff0000", "#00ff00"] });
    expect(b.cells.length).toBe(64);
    expect(b.cells.slice(0, 16).every((c) => c === 1)).toBe(true); // bottom layer: red
    expect(b.cells.slice(48).every((c) => c === 2)).toBe(true); // top layer: green
  });
  it("world-sized voxels go across one to one; a small model sits at the bottom, in the middle", () => {
    const b = toGameBlock(cube(2, 0.25), { name: "Pebble", kind: "block" });
    expect(b.size).toEqual([4, 4, 4]);
    expect(b.cells.filter((c) => c).length).toBe(8);
    const at = (x: number, y: number, z: number) => b.cells[x + z * 4 + y * 16];
    expect(at(1, 0, 1)).toBe(1);
    expect(at(2, 1, 2)).toBe(2);
    expect(at(0, 0, 0)).toBe(0);
  });
  it("thin details survive (a one-voxel-thick panel), and big voxels fill several cells", () => {
    const thin: VoxelData = { size: 1 / 16, palette: ["#000", "#123456"], cells: {} };
    for (let x = 0; x < 16; x++) for (let y = 0; y < 16; y++) thin.cells[`${x},${y},0`] = 1;
    expect(toGameBlock(thin, { name: "Panel", kind: "blueprint" }).cells.filter((c) => c).length).toBe(16);
    const big: VoxelData = { size: 0.5, palette: ["#000", "#abcdef"], cells: { "0,0,0": 1 } };
    const g = toGameBlock(big, { name: "Big", kind: "blueprint" });
    expect(g.size).toEqual([2, 2, 2]);
    expect(g.cells).toEqual([1, 1, 1, 1, 1, 1, 1, 1]);
  });
  it("a blueprint keeps its whole size; a block bigger than 1 m is cut to 1 m and says so", () => {
    expect(toGameBlock(cube(8, 0.25), { name: "Room", kind: "blueprint" }).size).toEqual([8, 8, 8]);
    const big = toGameBlock(cube(8, 0.25), { name: "Too big", kind: "block" });
    expect(big.size).toEqual([4, 4, 4]);
    expect(big.warning).toMatch(/bigger than 1 m/);
  });
  it("needs a name and some voxels", () => {
    expect(() => toGameBlock(cube(2, 0.25), { name: "  ", kind: "block" })).toThrow(/name/);
    expect(() => toGameBlock({ size: 0.25, palette: ["#000"], cells: {} }, { name: "Nothing", kind: "block" })).toThrow(/empty/);
    expect(gameId("Stone Brick (mossy)!")).toBe("stone_brick_mossy");
  });
});

describe("blocks.json", () => {
  it("adds a block, replaces one with the same id, keeps the others", () => {
    const a = toGameBlock(cube(2, 0.25), { name: "A", kind: "block" });
    const b = toGameBlock(cube(2, 0.25), { name: "B", kind: "block" });
    let text = addToBlocksFile(null, a);
    text = addToBlocksFile(text, b);
    text = addToBlocksFile(text, { ...a, palette: ["#111111", "#222222"] });
    const data = JSON.parse(text);
    expect(data.version).toBe(1);
    expect(data.blocks.map((x: { id: string }) => x.id)).toEqual(["a", "b"]);
    expect(data.blocks[0].palette).toEqual(["#111111", "#222222"]);
    expect(() => addToBlocksFile("not json", a)).toThrow(/blocks.json/);
    // the file's other parts stay
    const withMaterials = addToBlocksFile(JSON.stringify({ version: 1, materials: [{ name: "marble", color: "#eeeeee" }], blocks: [] }), a);
    expect(JSON.parse(withMaterials).materials).toEqual([{ name: "marble", color: "#eeeeee" }]);
  });
});
