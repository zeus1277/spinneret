/** Material looks: colour that changes voxel to voxel, with a pattern per material. */
import { describe, it, expect } from "vitest";
import { PATTERNS, DEFAULT_LOOKS, packLooks, normalizeLook } from "./looks";
import { VoxelGrid, MATERIALS, flatGenerator } from "./grid";
import { meshChunk, makePalette } from "./mesher";

describe("looks", () => {
  it("names the patterns", () => {
    expect(PATTERNS).toEqual(["plain", "speckle", "grain", "cracks", "blades", "ripples", "glints", "bricks", "tiles", "planks"]);
  });
  it("tidies a look: known pattern, numbers in range, a colour for the accent", () => {
    expect(normalizeLook({ pattern: "cracks", accent: "#202020", variation: 2, amount: -1, scale: 0 })).toEqual({ pattern: "cracks", accent: "#202020", variation: 1, amount: 0, scale: 1 });
    expect(normalizeLook({})).toEqual({ pattern: "plain", accent: "#000000", variation: 0.17, amount: 0.3, scale: 4 });
    expect(() => normalizeLook({ pattern: "zigzag" })).toThrow(/zigzag.*plain, speckle/);
  });
  it("the built-in materials have looks: grass blades, stone cracks, wood grain, sand ripples, ore glints, brick bricks", () => {
    expect(DEFAULT_LOOKS.grass.pattern).toBe("blades");
    expect(DEFAULT_LOOKS.stone.pattern).toBe("cracks");
    expect(DEFAULT_LOOKS.wood.pattern).toBe("grain");
    expect(DEFAULT_LOOKS.sand.pattern).toBe("ripples");
    expect(DEFAULT_LOOKS.coal_ore.pattern).toBe("glints");
    expect(DEFAULT_LOOKS.brick.pattern).toBe("bricks");
  });
  it("packs looks into the table the shader reads (two rows of 256)", () => {
    const t = packLooks({ 3: { pattern: "cracks", accent: "#ff8000", variation: 0.5, amount: 1, scale: 6 } });
    expect(t.length).toBe(256 * 2 * 4);
    expect([...t.slice(3 * 4, 3 * 4 + 4)]).toEqual([255, 128, 0, 128]); // accent + variation
    expect([...t.slice((256 + 3) * 4, (256 + 3) * 4 + 4)]).toEqual([3, 6, 255, 0]); // pattern, scale, amount
  });
  it("each face says which material it is, so the shader can draw its pattern", () => {
    const g = new VoxelGrid({ generator: flatGenerator(4), height: 64 });
    const m = meshChunk(g, 0, 0, 0, makePalette());
    expect(m.materials.length).toBe(m.positions.length / 3);
    expect(new Set(m.materials)).toEqual(new Set([MATERIALS.grass]));
  });
});
