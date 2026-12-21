import { describe, it, expect } from "vitest";
import {
  createDoc,
  addLayer,
  removeLayer,
  moveLayer,
  addFrame,
  duplicateFrame,
  removeFrame,
  getCel,
  pencil,
  line,
  rect,
  fill,
  pick,
  composite,
  History,
  serialize,
  deserialize,
  exportSheet,
  importRGBA,
  hexToRGBA,
  rgbaToHex,
} from "../src/pixel/model";

const RED = hexToRGBA("#ff0000");
const BLUE = hexToRGBA("#0000ff");
const px = (cel: Uint8ClampedArray, w: number, x: number, y: number) => Array.from(cel.slice((y * w + x) * 4, (y * w + x) * 4 + 4));

describe("documents", () => {
  it("starts with one transparent layer and one frame", () => {
    const d = createDoc(8, 4);
    expect(d.layers).toHaveLength(1);
    expect(d.frames).toHaveLength(1);
    expect(getCel(d, 0, 0).length).toBe(8 * 4 * 4);
    expect(getCel(d, 0, 0).every((v) => v === 0)).toBe(true);
    expect(d.palette.length).toBeGreaterThanOrEqual(16);
  });

  it("layers: add above, remove (never the last), reorder", () => {
    const d = createDoc(2, 2);
    const i = addLayer(d, "Ink");
    expect(i).toBe(1);
    expect(d.layers.map((l) => l.name)).toEqual(["Layer 1", "Ink"]);
    pencil(getCel(d, 0, 1), 2, 2, 0, 0, RED);
    moveLayer(d, 1, 0);
    expect(d.layers.map((l) => l.name)).toEqual(["Ink", "Layer 1"]);
    expect(px(getCel(d, 0, 0), 2, 0, 0)).toEqual(RED);
    removeLayer(d, 0);
    removeLayer(d, 0);
    expect(d.layers).toHaveLength(1);
  });

  it("frames: add, duplicate (copies pixels), remove (never the last), tags follow", () => {
    const d = createDoc(2, 2);
    pencil(getCel(d, 0, 0), 2, 2, 1, 1, RED);
    duplicateFrame(d, 0);
    expect(px(getCel(d, 1, 0), 2, 1, 1)).toEqual(RED);
    expect(getCel(d, 1, 0)).not.toBe(getCel(d, 0, 0));
    addFrame(d);
    expect(d.frames).toHaveLength(3);
    d.tags.push({ name: "run", from: 1, to: 2, fps: 10, loop: true });
    removeFrame(d, 0);
    expect(d.tags[0]).toMatchObject({ from: 0, to: 1 });
    removeFrame(d, 0);
    removeFrame(d, 0);
    expect(d.frames).toHaveLength(1);
  });
});

describe("tools", () => {
  it("pencil and erase", () => {
    const cel = new Uint8ClampedArray(4 * 4 * 4);
    pencil(cel, 4, 4, 2, 1, RED);
    expect(px(cel, 4, 2, 1)).toEqual(RED);
    pencil(cel, 4, 4, 2, 1, [0, 0, 0, 0]);
    expect(px(cel, 4, 2, 1)).toEqual([0, 0, 0, 0]);
    pencil(cel, 4, 4, 9, 9, RED); // outside: ignored
  });

  it("line draws every pixel between the ends (Bresenham)", () => {
    const cel = new Uint8ClampedArray(5 * 5 * 4);
    line(cel, 5, 5, 0, 0, 4, 2, RED);
    const lit = [];
    for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) if (cel[(y * 5 + x) * 4 + 3]) lit.push(`${x},${y}`);
    expect(lit).toEqual(["0,0", "1,0", "2,1", "3,1", "4,2"]);
  });

  it("rect outline and filled", () => {
    const cel = new Uint8ClampedArray(5 * 5 * 4);
    rect(cel, 5, 5, 3, 3, 1, 1, RED, false);
    expect(px(cel, 5, 2, 2)).toEqual([0, 0, 0, 0]);
    expect(px(cel, 5, 1, 3)).toEqual(RED);
    rect(cel, 5, 5, 1, 1, 3, 3, BLUE, true);
    expect(px(cel, 5, 2, 2)).toEqual(BLUE);
  });

  it("fill replaces only the touching region of the exact same color", () => {
    const cel = new Uint8ClampedArray(5 * 5 * 4);
    // a wall down column 2
    line(cel, 5, 5, 2, 0, 2, 4, RED);
    const changed = fill(cel, 5, 5, 0, 0, BLUE);
    expect(changed).toBe(10);
    expect(px(cel, 5, 4, 4)).toEqual([0, 0, 0, 0]);
    expect(px(cel, 5, 1, 4)).toEqual(BLUE);
    expect(fill(cel, 5, 5, 0, 0, BLUE)).toBe(0);
  });

  it("fill on a big empty canvas doesn't overflow and fills it all", () => {
    const w = 512;
    const cel = new Uint8ClampedArray(w * w * 4);
    expect(fill(cel, w, w, 100, 100, RED)).toBe(w * w);
  });

  it("pick reads the visible color", () => {
    const d = createDoc(2, 2);
    addLayer(d);
    pencil(getCel(d, 0, 0), 2, 2, 0, 0, RED);
    pencil(getCel(d, 0, 1), 2, 2, 0, 0, BLUE);
    expect(pick(d, 0, 0, 0)).toEqual(BLUE);
    d.layers[1].visible = false;
    expect(pick(d, 0, 0, 0)).toEqual(RED);
  });
});

describe("composite", () => {
  it("draws layers bottom to top with opacity", () => {
    const d = createDoc(1, 1);
    addLayer(d);
    pencil(getCel(d, 0, 0), 1, 1, 0, 0, [0, 0, 255, 255]);
    pencil(getCel(d, 0, 1), 1, 1, 0, 0, [255, 0, 0, 255]);
    d.layers[1].opacity = 0.5;
    const [r, g, b, a] = composite(d, 0);
    expect(r).toBeGreaterThan(120);
    expect(r).toBeLessThan(135);
    expect(b).toBeGreaterThan(120);
    expect(g).toBe(0);
    expect(a).toBe(255);
  });
});

describe("history", () => {
  it("undo/redo a stroke", () => {
    const d = createDoc(2, 2);
    const h = new History();
    h.beginStroke(d, 0, 0);
    pencil(getCel(d, 0, 0), 2, 2, 0, 0, RED);
    h.endStroke();
    h.undo(d);
    expect(px(getCel(d, 0, 0), 2, 0, 0)).toEqual([0, 0, 0, 0]);
    h.redo(d);
    expect(px(getCel(d, 0, 0), 2, 0, 0)).toEqual(RED);
  });

  it("undo after switching frames restores the right cel, even after frames move", () => {
    const d = createDoc(2, 2);
    addFrame(d);
    const h = new History();
    h.beginStroke(d, 1, 0);
    pencil(getCel(d, 1, 0), 2, 2, 1, 1, RED);
    h.endStroke();
    h.record(d, () => addFrame(d, 0)); // a new frame in front shifts everything
    h.beginStroke(d, 0, 0);
    pencil(getCel(d, 0, 0), 2, 2, 0, 0, BLUE);
    h.endStroke();
    h.undo(d); // blue stroke
    h.undo(d); // added frame
    expect(d.frames).toHaveLength(2);
    h.undo(d); // red stroke on what is frame 1 again
    expect(px(getCel(d, 1, 0), 2, 1, 1)).toEqual([0, 0, 0, 0]);
    expect(px(getCel(d, 0, 0), 2, 0, 0)).toEqual([0, 0, 0, 0]);
  });

  it("strokes that change nothing aren't recorded", () => {
    const d = createDoc(2, 2);
    const h = new History();
    h.beginStroke(d, 0, 0);
    h.endStroke();
    expect(h.canUndo).toBe(false);
  });
});

describe("files", () => {
  it(".pixel round-trips", () => {
    const d = createDoc(3, 2);
    addLayer(d, "Top");
    duplicateFrame(d, 0);
    pencil(getCel(d, 1, 1), 3, 2, 2, 1, RED);
    d.tags.push({ name: "idle", from: 0, to: 1, fps: 6, loop: true });
    const back = deserialize(serialize(d));
    expect(back.width).toBe(3);
    expect(back.layers.map((l) => l.name)).toEqual(["Layer 1", "Top"]);
    expect(px(getCel(back, 1, 1), 3, 2, 1)).toEqual(RED);
    expect(back.tags).toEqual(d.tags);
  });

  it("exportSheet lays frames out in a row with animations from tags", () => {
    const d = createDoc(2, 2);
    duplicateFrame(d, 0);
    duplicateFrame(d, 0);
    pencil(getCel(d, 2, 0), 2, 2, 1, 0, RED);
    d.tags.push({ name: "idle", from: 0, to: 0, fps: 4, loop: true }, { name: "run", from: 1, to: 2, fps: 10, loop: false });
    const out = exportSheet(d, "art/hero.png");
    expect([out.width, out.height]).toEqual([6, 2]);
    expect(px(out.rgba, 6, 5, 0)).toEqual(RED);
    expect(out.sprite).toEqual({
      texture: "art/hero.png",
      hframes: 3,
      vframes: 1,
      animations: { idle: { frames: [0], fps: 4, loop: true }, run: { frames: [1, 2], fps: 10, loop: false } },
    });
  });

  it("a frame's sound goes into each animation that shows that frame (by its place in the animation)", () => {
    const d = createDoc(2, 2);
    duplicateFrame(d, 0);
    duplicateFrame(d, 0);
    d.frames[2].sound = "assets/step.wav";
    d.tags.push({ name: "idle", from: 0, to: 0, fps: 4, loop: true }, { name: "run", from: 1, to: 2, fps: 10, loop: true });
    const out = exportSheet(d, "art/hero.png");
    expect(out.sprite.animations.run).toEqual({ frames: [1, 2], fps: 10, loop: true, sounds: { 1: "assets/step.wav" } });
    expect(out.sprite.animations.idle.sounds).toBeUndefined();
  });

  it("without tags, one 'default' animation plays every frame", () => {
    const d = createDoc(1, 1);
    addFrame(d);
    expect(exportSheet(d, "a.png").sprite.animations).toEqual({ default: { frames: [0, 1], fps: 8, loop: true } });
  });

  it("importRGBA splits a strip into frames", () => {
    const rgba = new Uint8ClampedArray(4 * 1 * 4);
    rgba.set(RED, 3 * 4);
    const d = importRGBA(rgba, 4, 1, 2);
    expect(d.width).toBe(2);
    expect(d.frames).toHaveLength(2);
    expect(px(getCel(d, 1, 0), 2, 1, 0)).toEqual(RED);
  });

  it("hex helpers", () => {
    expect(hexToRGBA("#12ab34")).toEqual([0x12, 0xab, 0x34, 255]);
    expect(rgbaToHex([0x12, 0xab, 0x34, 255])).toBe("#12ab34");
  });
});
