/**
 * Textures for painting: plain RGBA pixels. (0, 0) in UV is the bottom-left corner, as in glTF and three.js
 * after flipping; row 0 of the pixels is the top. Saved in the .loom as base64 of the raw pixels.
 */
export type Texture = { w: number; h: number; data: Uint8ClampedArray };
export type SavedTexture = { w: number; h: number; rgba: string };

const rgb = (hex: string) => {
  const n = parseInt(hex.replace("#", "").slice(0, 6).padEnd(6, "0"), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

export function newTexture(w = 256, h = 256, color = "#ffffff"): Texture {
  const data = new Uint8ClampedArray(w * h * 4);
  const [r, g, b] = rgb(color);
  for (let i = 0; i < w * h; i++) data.set([r, g, b, 255], i * 4);
  return { w, h, data };
}
export const copyTexture = (t: Texture): Texture => ({ w: t.w, h: t.h, data: new Uint8ClampedArray(t.data) });
export const pixel = (t: Texture, x: number, y: number) => t.data.subarray((y * t.w + x) * 4, (y * t.w + x) * 4 + 4);

/** A round brush dab at a UV spot: `radius` in pixels, `hardness` 1 = a sharp edge, 0 = fades from the middle. */
export function dab(t: Texture, u: number, v: number, radius: number, color: string, hardness = 0.8, opacity = 1): void {
  const cx = u * t.w, cy = (1 - v) * t.h;
  const [r, g, b] = rgb(color);
  const x0 = Math.max(0, Math.floor(cx - radius)), x1 = Math.min(t.w - 1, Math.ceil(cx + radius));
  const y0 = Math.max(0, Math.floor(cy - radius)), y1 = Math.min(t.h - 1, Math.ceil(cy + radius));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / Math.max(radius, 1e-6);
    if (d > 1) continue;
    const s = hardness >= 1 || d <= hardness ? 1 : 1 - (d - hardness) / (1 - hardness);
    const a = Math.max(0, Math.min(1, s * opacity));
    const i = (y * t.w + x) * 4;
    t.data[i] = t.data[i] + (r - t.data[i]) * a;
    t.data[i + 1] = t.data[i + 1] + (g - t.data[i + 1]) * a;
    t.data[i + 2] = t.data[i + 2] + (b - t.data[i + 2]) * a;
    t.data[i + 3] = 255;
  }
}

/** Fill a polygon given in UVs (a face's corners). */
export function fillPolygon(t: Texture, uvs: [number, number][], color: string): void {
  const pts = uvs.map(([u, v]) => [u * t.w, (1 - v) * t.h]);
  const [r, g, b] = rgb(color);
  const ys = pts.map((p) => p[1]);
  for (let y = Math.max(0, Math.floor(Math.min(...ys))); y <= Math.min(t.h - 1, Math.ceil(Math.max(...ys))); y++) {
    const py = y + 0.5;
    const xs: number[] = [];
    for (let k = 0; k < pts.length; k++) {
      const [ax, ay] = pts[k], [bx, by] = pts[(k + 1) % pts.length];
      if ((ay <= py && by > py) || (by <= py && ay > py)) xs.push(ax + ((py - ay) / (by - ay)) * (bx - ax));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2)
      for (let x = Math.max(0, Math.ceil(xs[k] - 0.5)); x <= Math.min(t.w - 1, Math.floor(xs[k + 1] - 0.5)); x++) t.data.set([r, g, b, 255], (y * t.w + x) * 4);
  }
}

export function encode(t: Texture): SavedTexture {
  let s = "";
  for (let i = 0; i < t.data.length; i += 0x8000) s += String.fromCharCode(...t.data.subarray(i, i + 0x8000));
  return { w: t.w, h: t.h, rgba: btoa(s) };
}
/** Is a saved texture complete (every pixel there, and readable)? */
export function isWhole(s: SavedTexture): boolean {
  const bytes = s.w * s.h * 4;
  return bytes > 0 && s.rgba.length === Math.ceil(bytes / 3) * 4 && !/[^A-Za-z0-9+/=]/.test(s.rgba);
}
export function decode(s: SavedTexture): Texture {
  const bin = atob(s.rgba);
  const data = new Uint8ClampedArray(bin.length);
  for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i);
  if (data.length !== s.w * s.h * 4) throw new Error("A texture in this model is the wrong size.");
  return { w: s.w, h: s.h, data };
}
