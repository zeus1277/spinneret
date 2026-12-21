/**
 * The pixel editor's data and tools, with no browser code so it can be tested directly.
 * A document has layers (index 0 = bottom) and frames; each frame has one "cel" (RGBA pixels) per layer.
 */

export type RGBA = [number, number, number, number];
export type Layer = { name: string; visible: boolean; opacity: number };
/** `sound`: a sound file that plays whenever an animation shows this frame (dropped onto the frame). */
export type Frame = { duration: number; sound?: string };
/** A named run of frames, e.g. "run" = frames 1–4 at 10 fps. Becomes an animation on export. */
export type Tag = { name: string; from: number; to: number; fps: number; loop: boolean };
export type PixelDoc = {
  width: number;
  height: number;
  layers: Layer[];
  frames: Frame[];
  /** cels[frame][layer] */
  cels: Uint8ClampedArray[][];
  palette: string[];
  tags: Tag[];
};

/** A friendly 32-color default palette (original, chosen for pixel art). */
export const DEFAULT_PALETTE = [
  "#000000", "#1d1a2b", "#3b3552", "#5d5a7a", "#8b8fa8", "#c2c6d6", "#ffffff", "#7a3b2e",
  "#b5563f", "#e3864f", "#f5b971", "#ffe6a8", "#5b2a3a", "#9e3d4d", "#db5a5a", "#ff9e9e",
  "#2e4a2a", "#3f7a37", "#5fb045", "#a6dc6a", "#1f3a5c", "#2f6db0", "#4fa3e8", "#9ad7ff",
  "#3a2a5c", "#6a45a8", "#a76fe0", "#f0a6ff", "#5c4630", "#8a6a45", "#c49a62", "#e8d2a2",
];

export const hexToRGBA = (hex: string): RGBA => {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), 255];
};
export const rgbaToHex = (c: RGBA | number[]) => "#" + [c[0], c[1], c[2]].map((v) => v.toString(16).padStart(2, "0")).join("");

const blank = (d: { width: number; height: number }) => new Uint8ClampedArray(d.width * d.height * 4);

export function createDoc(width: number, height: number): PixelDoc {
  const d: PixelDoc = { width, height, layers: [{ name: "Layer 1", visible: true, opacity: 1 }], frames: [{ duration: 100 }], cels: [], palette: [...DEFAULT_PALETTE], tags: [] };
  d.cels = [[blank(d)]];
  return d;
}

export const getCel = (d: PixelDoc, frame: number, layer: number) => d.cels[frame][layer];

// ---------- layers ----------
/** Add a layer above `below` (default: on top). Returns its index. */
export function addLayer(d: PixelDoc, name?: string, index = d.layers.length): number {
  d.layers.splice(index, 0, { name: name ?? `Layer ${d.layers.length + 1}`, visible: true, opacity: 1 });
  for (const row of d.cels) row.splice(index, 0, blank(d));
  return index;
}

export function removeLayer(d: PixelDoc, index: number): void {
  if (d.layers.length <= 1) return;
  d.layers.splice(index, 1);
  for (const row of d.cels) row.splice(index, 1);
}

export function moveLayer(d: PixelDoc, from: number, to: number): void {
  const move = <T>(a: T[]) => a.splice(to, 0, a.splice(from, 1)[0]);
  move(d.layers);
  for (const row of d.cels) move(row);
}

// ---------- frames ----------
const shiftTags = (d: PixelDoc, at: number, by: number) => {
  for (const t of d.tags) {
    if (t.from >= at) t.from = Math.max(0, t.from + by);
    if (t.to >= at) t.to = Math.max(0, t.to + by);
  }
};

/** Add an empty frame at `index` (default: at the end). Returns its index. */
export function addFrame(d: PixelDoc, index = d.frames.length): number {
  d.frames.splice(index, 0, { duration: 100 });
  d.cels.splice(index, 0, d.layers.map(() => blank(d)));
  if (index < d.frames.length - 1) shiftTags(d, index, 1);
  return index;
}

/** Copy a frame and put the copy right after it. Returns the copy's index. */
export function duplicateFrame(d: PixelDoc, index: number): number {
  d.frames.splice(index + 1, 0, { ...d.frames[index] });
  d.cels.splice(index + 1, 0, d.cels[index].map((c) => c.slice()));
  shiftTags(d, index + 1, 1);
  return index + 1;
}

export function removeFrame(d: PixelDoc, index: number): void {
  if (d.frames.length <= 1) return;
  d.frames.splice(index, 1);
  d.cels.splice(index, 1);
  shiftTags(d, index + 1, -1);
  const last = d.frames.length - 1;
  d.tags = d.tags.filter((t) => t.from <= last).map((t) => ({ ...t, to: Math.min(t.to, last) }));
}

// ---------- tools ----------
export function pencil(cel: Uint8ClampedArray, w: number, h: number, x: number, y: number, c: RGBA | number[]): boolean {
  if (x < 0 || y < 0 || x >= w || y >= h) return false;
  const i = (y * w + x) * 4;
  if (cel[i] === c[0] && cel[i + 1] === c[1] && cel[i + 2] === c[2] && cel[i + 3] === c[3]) return false;
  cel[i] = c[0];
  cel[i + 1] = c[1];
  cel[i + 2] = c[2];
  cel[i + 3] = c[3];
  return true;
}

/** Every pixel on the straight line between two points (Bresenham). */
export function linePoints(x0: number, y0: number, x1: number, y1: number): [number, number][] {
  const pts: [number, number][] = [];
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  for (;;) {
    pts.push([x0, y0]);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x0 += sx;
    }
    if (e2 < dx) {
      err += dx;
      y0 += sy;
    }
  }
  return pts;
}

export function line(cel: Uint8ClampedArray, w: number, h: number, x0: number, y0: number, x1: number, y1: number, c: RGBA | number[]) {
  for (const [x, y] of linePoints(x0, y0, x1, y1)) pencil(cel, w, h, x, y, c);
}

export function rect(cel: Uint8ClampedArray, w: number, h: number, x0: number, y0: number, x1: number, y1: number, c: RGBA | number[], filled: boolean) {
  const [l, r] = [Math.min(x0, x1), Math.max(x0, x1)];
  const [t, b] = [Math.min(y0, y1), Math.max(y0, y1)];
  for (let y = t; y <= b; y++)
    for (let x = l; x <= r; x++) if (filled || y === t || y === b || x === l || x === r) pencil(cel, w, h, x, y, c);
}

/** Paint-bucket: recolor the touching area of exactly the same color. Returns how many pixels changed. */
export function fill(cel: Uint8ClampedArray, w: number, h: number, x: number, y: number, c: RGBA | number[]): number {
  if (x < 0 || y < 0 || x >= w || y >= h) return 0;
  const at = (y * w + x) * 4;
  const target = [cel[at], cel[at + 1], cel[at + 2], cel[at + 3]];
  if (target.every((v, k) => v === c[k])) return 0;
  const same = (px: number, py: number) => {
    const i = (py * w + px) * 4;
    return cel[i] === target[0] && cel[i + 1] === target[1] && cel[i + 2] === target[2] && cel[i + 3] === target[3];
  };
  let count = 0;
  // Scanline fill with an explicit stack: no recursion, so huge areas are fine.
  const stack: [number, number][] = [[x, y]];
  while (stack.length) {
    const [sx, sy] = stack.pop()!;
    let lx = sx;
    while (lx > 0 && same(lx - 1, sy)) lx--;
    let up = false;
    let down = false;
    for (let px = lx; px < w && same(px, sy); px++) {
      pencil(cel, w, h, px, sy, c);
      count++;
      if (sy > 0) {
        const s = same(px, sy - 1);
        if (s && !up) stack.push([px, sy - 1]);
        up = s;
      }
      if (sy < h - 1) {
        const s = same(px, sy + 1);
        if (s && !down) stack.push([px, sy + 1]);
        down = s;
      }
    }
  }
  return count;
}

/** All visible layers of a frame blended together (bottom to top). */
export function composite(d: PixelDoc, frame: number): Uint8ClampedArray {
  const out = blank(d);
  d.layers.forEach((layer, li) => {
    if (!layer.visible || layer.opacity <= 0) return;
    const cel = d.cels[frame][li];
    for (let i = 0; i < out.length; i += 4) {
      const a = (cel[i + 3] / 255) * layer.opacity;
      if (a <= 0) continue;
      const ba = out[i + 3] / 255;
      const oa = a + ba * (1 - a);
      for (let k = 0; k < 3; k++) out[i + k] = (cel[i + k] * a + out[i + k] * ba * (1 - a)) / oa;
      out[i + 3] = oa * 255;
    }
  });
  return out;
}

/** The color you see at a pixel (eyedropper). */
export function pick(d: PixelDoc, frame: number, x: number, y: number): RGBA {
  const c = composite(d, frame);
  const i = (y * d.width + x) * 4;
  return [c[i], c[i + 1], c[i + 2], c[i + 3]];
}

// ---------- undo ----------
type Snapshot = { layers: Layer[]; frames: Frame[]; tags: Tag[]; cels: Uint8ClampedArray[][]; palette: string[] };
type Entry =
  | { kind: "pixels"; cel: Uint8ClampedArray; before: Uint8ClampedArray; after: Uint8ClampedArray }
  | { kind: "structure"; before: Snapshot; after: Snapshot };

// Structure snapshots keep the same cel objects (not copies), so pixel undo entries stay attached to the right cel.
const snap = (d: PixelDoc): Snapshot => ({
  layers: d.layers.map((l) => ({ ...l })),
  frames: d.frames.map((f) => ({ ...f })),
  tags: d.tags.map((t) => ({ ...t })),
  cels: d.cels.map((row) => [...row]),
  palette: [...d.palette],
});
const restore = (d: PixelDoc, s: Snapshot) => {
  const c = snap({ ...d, ...s } as PixelDoc);
  Object.assign(d, c);
};

export class History {
  private undoStack: Entry[] = [];
  private redoStack: Entry[] = [];
  private pending: { cel: Uint8ClampedArray; before: Uint8ClampedArray } | null = null;

  get canUndo() {
    return this.undoStack.length > 0;
  }
  get canRedo() {
    return this.redoStack.length > 0;
  }

  private push(e: Entry) {
    this.undoStack.push(e);
    if (this.undoStack.length > 300) this.undoStack.shift();
    this.redoStack = [];
  }

  /** Call when the mouse goes down on the canvas. */
  beginStroke(d: PixelDoc, frame: number, layer: number) {
    const cel = getCel(d, frame, layer);
    this.pending = { cel, before: cel.slice() };
  }

  /** Call when the mouse comes up: records the whole stroke as one step. */
  endStroke() {
    const p = this.pending;
    this.pending = null;
    if (!p) return;
    const after = p.cel.slice();
    if (after.every((v, i) => v === p.before[i])) return;
    this.push({ kind: "pixels", cel: p.cel, before: p.before, after });
  }

  /** Run a change to layers/frames/tags/palette as one undoable step. */
  record(d: PixelDoc, change: () => void) {
    const before = snap(d);
    change();
    this.push({ kind: "structure", before, after: snap(d) });
  }

  undo(d: PixelDoc) {
    const e = this.undoStack.pop();
    if (!e) return;
    if (e.kind === "pixels") e.cel.set(e.before);
    else restore(d, e.before);
    this.redoStack.push(e);
  }

  redo(d: PixelDoc) {
    const e = this.redoStack.pop();
    if (!e) return;
    if (e.kind === "pixels") e.cel.set(e.after);
    else restore(d, e.after);
    this.undoStack.push(e);
  }
}

// ---------- files ----------
function toBase64(a: Uint8ClampedArray): string {
  let s = "";
  for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromBase64(b: string): Uint8ClampedArray {
  const s = atob(b);
  const out = new Uint8ClampedArray(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** Save as a .pixel file (JSON). */
export function serialize(d: PixelDoc): string {
  return JSON.stringify(
    {
      version: 1,
      width: d.width,
      height: d.height,
      palette: d.palette,
      layers: d.layers,
      frames: d.frames,
      tags: d.tags,
      cels: d.cels.map((row) => row.map(toBase64)),
    },
    null,
    1,
  );
}

export function deserialize(text: string): PixelDoc {
  const j = JSON.parse(text);
  if (j.version !== 1) throw new Error(`Unsupported .pixel version: ${j.version}`);
  return {
    width: j.width,
    height: j.height,
    palette: j.palette ?? [...DEFAULT_PALETTE],
    layers: j.layers,
    frames: j.frames,
    tags: j.tags ?? [],
    cels: j.cels.map((row: string[]) => row.map(fromBase64)),
  };
}

export type SpriteFramesJSON = {
  texture: string;
  hframes: number;
  vframes: number;
  animations: Record<string, { frames: number[]; fps: number; loop: boolean; sounds?: Record<number, string> }>;
};

/** All frames side by side in one image, plus the animations (from tags) for AnimatedSprite2D. */
export function exportSheet(d: PixelDoc, texturePath: string) {
  const n = d.frames.length;
  const width = d.width * n;
  const height = d.height;
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let f = 0; f < n; f++) {
    const c = composite(d, f);
    for (let y = 0; y < height; y++) rgba.set(c.subarray(y * d.width * 4, (y + 1) * d.width * 4), (y * width + f * d.width) * 4);
  }
  const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  const animations: SpriteFramesJSON["animations"] = {};
  const withSounds = (frames: number[], anim: SpriteFramesJSON["animations"][string]) => {
    const sounds: Record<number, string> = {};
    frames.forEach((f, i) => d.frames[f]?.sound && (sounds[i] = d.frames[f].sound!));
    if (Object.keys(sounds).length) anim.sounds = sounds;
    return anim;
  };
  for (const t of d.tags) animations[t.name] = withSounds(range(t.from, t.to), { frames: range(t.from, t.to), fps: t.fps, loop: t.loop });
  if (!d.tags.length) animations.default = withSounds(range(0, n - 1), { frames: range(0, n - 1), fps: 8, loop: true });
  const sprite: SpriteFramesJSON = { texture: texturePath, hframes: n, vframes: 1, animations };
  return { rgba, width, height, sprite };
}

/** Make a document from an image; a strip of `hframes` frames becomes that many frames. */
export function importRGBA(rgba: Uint8ClampedArray, width: number, height: number, hframes = 1): PixelDoc {
  const fw = Math.floor(width / hframes);
  const d = createDoc(fw, height);
  for (let f = 0; f < hframes; f++) {
    if (f > 0) addFrame(d);
    const cel = getCel(d, f, 0);
    for (let y = 0; y < height; y++) cel.set(rgba.subarray((y * width + f * fw) * 4, (y * width + f * fw + fw) * 4), y * fw * 4);
  }
  return d;
}
