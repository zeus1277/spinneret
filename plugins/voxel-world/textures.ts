/**
 * Block art: every material gets a 16 × 16 pixel picture for the tops, sides and bottoms of its 1 m blocks,
 * painted here in code (Spinneret's own art, in the style of classic block games). A 0.25 m voxel shows its
 * 4 × 4 piece of the picture, so a block you carve keeps its look.
 *
 * The picture comes from the material's colour and look (see looks.ts): its pattern picks the kind of picture
 * (stone, dirt, grass, logs, planks, bricks, ore…), the accent colours the details, and `variation` how much the
 * pixels differ. Some names get their own art (grass, logs, leaves, cobble, gravel, snow, sand, bedrock…).
 */
import type { Look } from "./looks";

export const TEX = 16;
/** Faces: 0 top, 1 side, 2 bottom. */
export type Face = 0 | 1 | 2;

type RGB = [number, number, number];
const hex = (h: string): RGB => {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const shade = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

/** A small seeded random generator, so the same material always gets the same picture. */
function rng(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/** A tile-able value noise (wraps every 16 pixels), 0–1. */
function noise(r: () => number, cells: number): (x: number, y: number) => number {
  const g = Array.from({ length: cells * cells }, r);
  const at = (x: number, y: number) => g[((y % cells) + cells) % cells * cells + (((x % cells) + cells) % cells)];
  return (x, y) => {
    const fx = (x / TEX) * cells, fy = (y / TEX) * cells;
    const ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const a = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * sx;
    const b = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * sx;
    return a + (b - a) * sy;
  };
}

/** Which picture a material gets. */
export type Art =
  | "stone" | "dirt" | "grass" | "sand" | "layered" | "snow" | "log" | "stripped" | "leaves" | "planks" | "brick"
  | "stone_bricks" | "cobble" | "gravel" | "ore" | "bedrock" | "tiles" | "polished" | "smooth" | "cloth" | "glass" | "ripples";

export function artFor(name: string, look: Look): Art {
  if (name === "grass") return "grass";
  if (name === "bedrock") return "bedrock";
  if (name === "snow") return "snow";
  if (name === "gravel") return "gravel";
  if (name === "sand" || name === "red_sand") return "sand";
  if (name.includes("glass")) return "glass";
  if (name.includes("leaves")) return "leaves";
  if (name.includes("cobble")) return "cobble";
  if (name.startsWith("stripped_")) return "stripped";
  if (name === "wood" || name.endsWith("_log")) return "log";
  if (name.includes("cloth") || name.includes("wool")) return "cloth";
  if (name.includes("concrete")) return "smooth";
  if (name === "brick") return "brick";
  switch (look.pattern) {
    case "speckle": return name === "dirt" || name === "mud" ? "dirt" : "stone";
    case "cracks": return "stone";
    case "blades": return "grass";
    case "ripples": return "ripples";
    case "grain": return "layered";
    case "glints": return "ore";
    case "bricks": return "stone_bricks";
    case "tiles": return name.startsWith("polished") ? "polished" : "tiles";
    case "planks": return "planks";
    default: return "smooth";
  }
}

/**
 * The 16 × 16 RGBA picture of a material's face. `base` is the material's colour (hex), `look` its look.
 */
export function paintTexture(name: string, base: string, look: Look, face: Face): Uint8Array {
  const out = new Uint8Array(TEX * TEX * 4);
  const r = rng(`${name}:${face}`);
  const c = hex(base), acc = hex(look.accent);
  const v = 0.35 + look.variation * 1.4; // how much pixels vary
  const px = (x: number, y: number, col: RGB) => {
    const i = (y * TEX + x) * 4;
    out[i] = Math.max(0, Math.min(255, col[0]));
    out[i + 1] = Math.max(0, Math.min(255, col[1]));
    out[i + 2] = Math.max(0, Math.min(255, col[2]));
    out[i + 3] = 255;
  };
  const each = (f: (x: number, y: number) => RGB) => {
    for (let y = 0; y < TEX; y++) for (let x = 0; x < TEX; x++) px(x, y, f(x, y));
  };
  const n1 = noise(r, 4), n2 = noise(r, 8);
  const grain = () => 1 + (r() - 0.5) * 0.22 * v;
  const mottled = (col: RGB, amt = 1) => (x: number, y: number): RGB => shade(col, 1 + ((n1(x, y) - 0.5) * 0.35 + (n2(x, y) - 0.5) * 0.25) * v * amt + (r() - 0.5) * 0.12 * v);

  const art = artFor(name, look);
  switch (art) {
    case "stone": {
      each(mottled(c));
      // a few darker cracks and lighter flecks
      for (let k = 0; k < 3; k++) {
        let x = Math.floor(r() * TEX), y = Math.floor(r() * TEX);
        for (let s = 0, len = 3 + Math.floor(r() * 4); s < len; s++) {
          px(x, y, mix(c, acc, 0.75));
          x = (x + (r() < 0.5 ? 1 : 0) + TEX) % TEX;
          y = (y + (r() < 0.6 ? 1 : -1) + TEX) % TEX;
        }
      }
      for (let k = 0; k < 6; k++) px(Math.floor(r() * TEX), Math.floor(r() * TEX), shade(c, 1.15));
      break;
    }
    case "dirt":
      each((x, y) => {
        const k = r();
        return k < 0.12 ? shade(mix(c, acc, 0.6), grain()) : k > 0.93 ? shade(c, 1.25) : mottled(c)(x, y);
      });
      break;
    case "grass": {
      const green = c, dirt = hex("#7a5534"), dark = mix(green, [20, 50, 10], 0.35), light = mix(green, acc, 0.6);
      if (face === 0)
        each((x, y) => {
          const k = r();
          return k < 0.18 ? shade(dark, grain()) : k > 0.85 ? shade(light, grain()) : mottled(green, 0.8)(x, y);
        });
      else if (face === 2) {
        const d = hex("#7a5534");
        each((x, y) => (r() < 0.12 ? shade(d, 0.7) : mottled(d)(x, y)));
      } else {
        // dirt with grass hanging over the top edge
        const drip = Array.from({ length: TEX }, () => 2 + Math.floor(r() * 3) + (r() < 0.25 ? 2 : 0));
        each((x, y) => (y < drip[x] ? shade(y === drip[x] - 1 ? dark : green, grain()) : r() < 0.12 ? shade(dirt, 0.7) : mottled(dirt)(x, y)));
      }
      break;
    }
    case "sand":
    case "ripples":
      each((x, y) => {
        const line = art === "ripples" || face !== 0 ? 0 : Math.sin((y + n1(x, y) * 4) * 1.4) > 0.85 ? 0.08 : 0;
        return shade(r() < 0.1 ? mix(c, acc, 0.5) : c, 1 + (r() - 0.5) * 0.14 * v - line + (n2(x, y) - 0.5) * 0.1);
      });
      break;
    case "layered":
      // sandstone and the like: smooth on top, bands of layers on the sides
      if (face !== 1) each(mottled(c, 0.5));
      else
        each((x, y) => {
          const band = y < 3 ? 1.08 : y > 12 ? 0.9 : y % 4 === 0 ? 0.88 : 1;
          return shade(mix(c, acc, y % 5 === 2 ? 0.25 : 0), band * (1 + (r() - 0.5) * 0.1 * v));
        });
      break;
    case "snow":
      each((x, y) => shade(mix(c, [200, 220, 245], r() < 0.15 ? 0.4 : 0), 1 - r() * 0.05));
      break;
    case "log":
    case "stripped": {
      const bark = art === "log" ? c : mix(c, hex("#ffffff"), 0);
      const inner = art === "log" ? mix(c, hex("#d8b07a"), 0.55) : shade(c, 1.1);
      if (face === 1) {
        // bark: vertical ridges
        const ridge = Array.from({ length: TEX }, () => r());
        each((x, y) => {
          const ridged = art === "log" && ridge[x] < 0.35;
          const knot = art === "log" && n2(x, y) > 0.78;
          return shade(ridged ? mix(bark, acc, 0.6) : knot ? mix(bark, acc, 0.4) : bark, 1 + (r() - 0.5) * 0.18 * v + (art === "stripped" && x % 4 === 0 ? -0.06 : 0));
        });
      } else {
        // the cut end: rings, with bark round the edge
        each((x, y) => {
          const d = Math.hypot(x - 7.5, y - 7.5);
          if (art === "log" && (x === 0 || y === 0 || x === 15 || y === 15)) return shade(bark, grain());
          const ring = Math.floor(d) % 3 === 0;
          return shade(ring ? mix(inner, acc, 0.35) : inner, 1 + (r() - 0.5) * 0.08);
        });
      }
      break;
    }
    case "leaves":
      each((x, y) => {
        const k = r();
        // dark gaps between leaves, lighter leaf tips
        return k < 0.16 ? shade(mix(c, [10, 25, 8], 0.6), 0.8) : k > 0.86 ? shade(mix(c, acc, 0.2), 1.25) : mottled(c, 1.2)(x, y);
      });
      break;
    case "planks": {
      // four boards, each with its own shade, seams between them and a joint along each
      const tone = [1, 0.94, 1.04, 0.97].map((t) => t * (1 + (r() - 0.5) * 0.06));
      const joint = [0, 1, 2, 3].map(() => Math.floor(r() * TEX));
      each((x, y) => {
        const b = Math.floor(y / 4);
        if (face !== 1 && false) return c;
        const seam = y % 4 === 3 || x === joint[b];
        const grainLine = (x + b * 5) % 7 === 0 && r() < 0.6;
        return seam ? mix(c, acc, 0.85) : shade(grainLine ? mix(c, acc, 0.3) : c, tone[b] * (1 + (r() - 0.5) * 0.06 * v));
      });
      break;
    }
    case "brick":
      each((x, y) => {
        const row = Math.floor(y / 4), off = row % 2 ? 4 : 0;
        const mortar = y % 4 === 3 || (x + off) % 8 === 7;
        return mortar ? shade(acc, 1 + (r() - 0.5) * 0.1) : shade(c, 1 + (r() - 0.5) * 0.18 * v + ((x + off) % 8 === 0 ? 0.08 : 0) + (y % 4 === 0 ? 0.05 : 0));
      });
      break;
    case "stone_bricks":
      each((x, y) => {
        const row = Math.floor(y / 8), off = row % 2 ? 8 : 0;
        const edge = y % 8 === 7 || (x + off) % 16 === 15;
        const bevel = y % 8 === 0 || (x + off) % 16 === 0;
        return edge ? mix(c, acc, 0.85) : shade(c, (bevel ? 1.1 : 1) + (n2(x, y) - 0.5) * 0.15 * v + (r() - 0.5) * 0.08);
      });
      break;
    case "cobble": {
      // irregular stones (nearest of a few points) with dark gaps; moss in the accent colour if green
      const pts = Array.from({ length: 9 }, () => [r() * TEX, r() * TEX, 0.85 + r() * 0.3] as const);
      const mossy = acc[1] > acc[0] * 1.2 && acc[1] > acc[2];
      each((x, y) => {
        let best = 1e9, second = 1e9, tone = 1;
        for (const [px0, py0, t] of pts)
          for (const ox of [-TEX, 0, TEX])
            for (const oy of [-TEX, 0, TEX]) {
              const d = Math.hypot(x - px0 - ox, y - py0 - oy);
              if (d < best) {
                second = best;
                best = d;
                tone = t;
              } else if (d < second) second = d;
            }
        if (second - best < 1.1) return shade(mix(c, hex("#3b3c40"), 0.6), 0.9);
        if (mossy && n1(x, y) > 0.6) return shade(acc, 1 + (r() - 0.5) * 0.2);
        return shade(c, tone * (1 + (r() - 0.5) * 0.12 * v) + (best < 1.5 ? 0.06 : 0));
      });
      break;
    }
    case "gravel":
      each(() => {
        const k = r();
        return k < 0.3 ? shade(c, 0.7 + r() * 0.15) : k < 0.55 ? shade(mix(c, [130, 110, 95], 0.5), 1) : k < 0.75 ? shade(c, 1.25) : shade(c, 1 + (r() - 0.5) * 0.1);
      });
      break;
    case "ore": {
      // the stone it sits in, with clusters of the ore's colour (and a highlight on each piece)
      const stone = hex("#7d7f86");
      each(mottled(stone));
      for (let k = 0; k < 5; k++) {
        const cx = 2 + Math.floor(r() * 12), cy = 2 + Math.floor(r() * 12);
        for (let s = 0; s < 4; s++) {
          const x = cx + Math.floor(r() * 3) - 1, y = cy + Math.floor(r() * 3) - 1;
          px(x, y, shade(acc, 0.85 + r() * 0.3));
          if (r() < 0.4) px(x, Math.max(0, y - 1), shade(mix(acc, [255, 255, 255], 0.4), 1));
        }
      }
      break;
    }
    case "bedrock":
      each(() => {
        const k = r();
        return k < 0.35 ? shade(c, 0.6) : k < 0.7 ? shade(c, 1.4) : shade(c, 1);
      });
      break;
    case "tiles":
      each((x, y) => (x % 8 === 0 || y % 8 === 0 ? mix(c, acc, 0.8) : shade(c, 1 + (n2(x, y) - 0.5) * 0.1 * v + (x % 8 === 1 || y % 8 === 1 ? 0.06 : 0))));
      break;
    case "polished":
      each((x, y) => {
        const edge = x === 0 || y === 0 ? 1.12 : x === 15 || y === 15 ? 0.84 : 1;
        return shade(c, edge * (1 + (n1(x, y) - 0.5) * 0.12 * v));
      });
      break;
    case "cloth":
      each((x, y) => shade(c, 1 + ((x + y) % 2 === 0 ? 0.04 : -0.04) + (y % 4 === 0 ? -0.05 : 0) + (r() - 0.5) * 0.06));
      break;
    case "glass":
      each((x, y) => (x === 0 || y === 0 || x === 15 || y === 15 ? shade(c, 0.85) : (x - y === 3 || x - y === 5) && x > 3 && x < 12 ? shade(c, 1.25) : c));
      break;
    default:
      each(mottled(c, 0.4));
  }
  return out;
}

/** The atlas the shader reads: 16 × 16 materials across, the three faces stacked (tops, sides, bottoms). */
export const ATLAS_W = 16 * TEX;
export const ATLAS_H = 16 * TEX * 3;

export function buildAtlas(materials: { id: number; name: string; color: string; look: Look }[], into?: Uint8Array): Uint8Array {
  const atlas = into ?? new Uint8Array(ATLAS_W * ATLAS_H * 4);
  for (const m of materials) {
    if (m.id < 0 || m.id > 255) continue;
    for (const face of [0, 1, 2] as Face[]) {
      const tile = paintTexture(m.name, m.color, m.look, face);
      const tx = (m.id % 16) * TEX, ty = (Math.floor(m.id / 16) + face * 16) * TEX;
      for (let y = 0; y < TEX; y++) atlas.set(tile.subarray(y * TEX * 4, (y + 1) * TEX * 4), ((ty + y) * ATLAS_W + tx) * 4);
    }
  }
  return atlas;
}
