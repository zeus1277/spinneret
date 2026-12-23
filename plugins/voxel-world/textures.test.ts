import { describe, it, expect } from "vitest";
import { paintTexture, artFor, buildAtlas, ATLAS_W, TEX } from "./textures";
import { normalizeLook, DEFAULT_LOOKS } from "./looks";

const look = (n: string) => normalizeLook(DEFAULT_LOOKS[n] ?? {});
const px = (t: Uint8Array, x: number, y: number) => [...t.subarray((y * TEX + x) * 4, (y * TEX + x) * 4 + 3)];

describe("block art", () => {
  it("each material gets the same 16 × 16 picture every time, fully opaque", () => {
    const a = paintTexture("stone", "#7d7f86", look("stone"), 1);
    expect(a).toEqual(paintTexture("stone", "#7d7f86", look("stone"), 1));
    expect(a.length).toBe(16 * 16 * 4);
    for (let i = 3; i < a.length; i += 4) expect(a[i]).toBe(255);
  });

  it("grass is green on top, and its sides are dirt with green along the top edge", () => {
    const top = paintTexture("grass", "#5f9e3c", look("grass"), 0);
    const side = paintTexture("grass", "#5f9e3c", look("grass"), 1);
    const green = (p: number[]) => p[1] > p[0] && p[1] > p[2];
    expect(green(px(top, 8, 8))).toBe(true);
    expect(green(px(side, 5, 0))).toBe(true);
    expect(green(px(side, 5, 14))).toBe(false);
  });

  it("names and patterns pick the kind of picture", () => {
    expect(artFor("wood", look("wood"))).toBe("log");
    expect(artFor("birch_log", normalizeLook({ pattern: "grain" }))).toBe("log");
    expect(artFor("sandstone", look("sandstone"))).toBe("layered");
    expect(artFor("iron_ore", look("iron_ore"))).toBe("ore");
    expect(artFor("granite_bricks", normalizeLook({ pattern: "bricks" }))).toBe("stone_bricks");
    expect(artFor("oak_leaves", normalizeLook({}))).toBe("leaves");
  });

  it("ores show their own colour in the stone", () => {
    const t = paintTexture("gold_ore", "#7d7f86", normalizeLook({ pattern: "glints", accent: "#f2c94c" }), 1);
    let gold = 0;
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const [r, g, b] = px(t, x, y); if (r > 180 && g > 140 && b < 120) gold++; }
    expect(gold).toBeGreaterThan(4);
  });

  it("the atlas puts each material's top, side and bottom in its place", () => {
    const atlas = buildAtlas([{ id: 4, name: "grass", color: "#5f9e3c", look: look("grass") }]);
    const side = paintTexture("grass", "#5f9e3c", look("grass"), 1);
    const at = (x: number, y: number) => [...atlas.subarray((y * ATLAS_W + x) * 4, (y * ATLAS_W + x) * 4 + 3)];
    expect(at(4 * 16 + 3, 16 * 16 + 2)).toEqual(px(side, 3, 2));
  });
});
