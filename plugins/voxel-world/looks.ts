/**
 * How materials look: every voxel gets its own shade, and each material can have a pattern drawn across its voxels
 * (grass blades, stone cracks, wood grain…). It's done in the shader from the voxel's position, so big merged faces
 * stay cheap to draw.
 *
 * A look: { pattern, accent, variation, amount, scale }
 * - pattern: plain, speckle, grain (up a log), cracks, blades, ripples, glints, bricks, tiles or planks;
 * - accent: the pattern's colour (cracks, grain lines, mortar, ore glints…);
 * - variation: how much each voxel's shade differs from the next (0 = flat colour, 1 = a lot);
 * - amount: how much of the pattern there is (0–1);
 * - scale: the pattern's size in voxels (grain spacing, crack size, brick length…).
 */
import * as THREE from "three";
import { VOXEL } from "./grid";

export const PATTERNS = ["plain", "speckle", "grain", "cracks", "blades", "ripples", "glints", "bricks", "tiles", "planks"] as const;
export type Pattern = (typeof PATTERNS)[number];
export type Look = { pattern: Pattern; accent: string; variation: number; amount: number; scale: number };

const clamp = (n: unknown, lo: number, hi: number, d: number) => (typeof n === "number" && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d);

/** Fill in a look's missing parts and keep its numbers in range. */
export function normalizeLook(l: Partial<Look> | Record<string, unknown>): Look {
  const p = (l.pattern ?? "plain") as Pattern;
  if (!PATTERNS.includes(p)) throw new Error(`There's no pattern "${p}". Patterns: ${PATTERNS.join(", ")}.`);
  const accent = typeof l.accent === "string" && /^#[0-9a-f]{6}$/i.test(l.accent) ? l.accent.toLowerCase() : "#000000";
  return { pattern: p, accent, variation: clamp(l.variation, 0, 1, 0.17), amount: clamp(l.amount, 0, 1, 0.3), scale: clamp(l.scale, 1, 64, 4) };
}

/** The built-in materials' looks. */
export const DEFAULT_LOOKS: Record<string, Partial<Look>> = {
  stone: { pattern: "cracks", accent: "#5c5e64", variation: 0.2, amount: 0.6, scale: 6 },
  dirt: { pattern: "speckle", accent: "#5e3f25", variation: 0.25, amount: 0.25 },
  grass: { pattern: "blades", accent: "#7dbb4a", variation: 0.22, amount: 0.45 },
  sand: { pattern: "ripples", accent: "#c9b577", variation: 0.12, amount: 0.5, scale: 6 },
  sandstone: { pattern: "grain", accent: "#b39258", variation: 0.12, amount: 0.5, scale: 3 },
  snow: { pattern: "speckle", accent: "#dfe9f2", variation: 0.06, amount: 0.3 },
  wood: { pattern: "grain", accent: "#33210f", variation: 0.12, amount: 0.85, scale: 3 },
  leaves: { pattern: "speckle", accent: "#2f6626", variation: 0.3, amount: 0.4 },
  planks: { pattern: "planks", accent: "#8a6038", variation: 0.1, amount: 0.8, scale: 2 },
  brick: { pattern: "bricks", accent: "#b9ab9b", variation: 0.15, amount: 1, scale: 5 },
  glass: { pattern: "plain", variation: 0.04 },
  cobble: { pattern: "speckle", accent: "#5f6166", variation: 0.3, amount: 0.45 },
  gravel: { pattern: "speckle", accent: "#6b6660", variation: 0.35, amount: 0.5 },
  clay: { pattern: "speckle", accent: "#9c6049", variation: 0.1, amount: 0.2 },
  coal_ore: { pattern: "glints", accent: "#1c1c1f", variation: 0.15, amount: 0.3 },
  iron_ore: { pattern: "glints", accent: "#d9a886", variation: 0.15, amount: 0.3 },
};

/**
 * The table the shader reads: 256 materials × 2 rows of RGBA bytes.
 * Row 0: accent colour, variation. Row 1: pattern number, scale, amount.
 */
export function packLooks(looks: Record<number, Look>): Uint8Array {
  const t = new Uint8Array(256 * 2 * 4);
  for (const [k, l] of Object.entries(looks)) {
    const id = Number(k);
    if (!(id >= 0 && id < 256)) continue;
    const n = parseInt(l.accent.slice(1), 16);
    t.set([(n >> 16) & 255, (n >> 8) & 255, n & 255, Math.round(l.variation * 255)], id * 4);
    t.set([PATTERNS.indexOf(l.pattern), Math.round(l.scale), Math.round(l.amount * 255), 0], (256 + id) * 4);
  }
  return t;
}

/** Wind for the shader: which materials sway (a 256 × 1 table, 255 = fully), the time, and how strong the wind is (0–1+). */
export type WindUniforms = { sway: THREE.DataTexture; time: { value: number }; strength: { value: number } };

/** A fresh sway table (no material sways). */
export function makeSwayTable(): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array(256 * 4), 256, 1, THREE.RGBAFormat);
  t.needsUpdate = true;
  return t;
}

/** The block art (textures.ts) for the shader: the atlas, each material's base colour, and whether it's on. */
export type ArtUniforms = { atlas: THREE.DataTexture; base: THREE.DataTexture; on: { value: number } };

/**
 * The shader part. With block art on: each face shows its piece of the material's 16 × 16 picture (keeping
 * the mesher's corner shading). Otherwise: every voxel its own shade, then the material's pattern.
 */
export function looksShader(material: THREE.Material, table: THREE.DataTexture, art?: ArtUniforms, wind?: WindUniforms): void {
  material.onBeforeCompile = (s) => {
    s.uniforms.voxSway = { value: wind?.sway ?? table };
    s.uniforms.voxTime = wind?.time ?? { value: 0 };
    s.uniforms.voxWind = wind?.strength ?? { value: 0 };
    s.uniforms.voxLooks = { value: table };
    s.uniforms.voxAtlas = { value: art?.atlas ?? table };
    s.uniforms.voxBase = { value: art?.base ?? table };
    s.uniforms.voxArt = art?.on ?? { value: 0 };
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float voxMat;\nuniform sampler2D voxSway;\nuniform float voxTime;\nuniform float voxWind;\nvarying vec3 vVoxPos;\nvarying vec3 vVoxN;\nflat varying float vVoxMat;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vVoxPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vVoxN = normal;
        vVoxMat = voxMat;
        // Leaves sway in the wind. The push depends only on where a corner is in the world, so corners that touch
        // move together and the leaves never crack apart (the picture stays put: it uses the place before moving).
        float sway = texture2D(voxSway, vec2((voxMat + 0.5) / 256.0, 0.5)).r * voxWind;
        if (sway > 0.0) {
          vec3 wp = vVoxPos;
          float gust = 0.6 + 0.4 * sin(voxTime * 0.35 + wp.x * 0.05 + wp.z * 0.04);
          transformed.x += (sin(wp.x * 1.3 + wp.y * 0.8 + voxTime * 1.9) * 0.045 + sin(voxTime * 0.9 + wp.z * 0.37) * 0.03) * sway * gust;
          transformed.z += cos(wp.z * 1.2 + wp.y * 0.7 + voxTime * 1.6) * 0.045 * sway * gust;
          transformed.y += sin(wp.x * 0.9 + wp.z * 1.1 + voxTime * 2.3) * 0.015 * sway;
        }`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform sampler2D voxLooks;
        uniform sampler2D voxAtlas;
        uniform sampler2D voxBase;
        uniform float voxArt;
        varying vec3 vVoxPos;
        varying vec3 vVoxN;
        flat varying float vVoxMat;
        float voxHash(vec3 p, float salt) { return fract(sin(dot(p + salt, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
        float voxNoise(vec3 p) {
          vec3 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(voxHash(i, 0.0), voxHash(i + vec3(1,0,0), 0.0), f.x), mix(voxHash(i + vec3(0,1,0), 0.0), voxHash(i + vec3(1,1,0), 0.0), f.x), f.y),
                     mix(mix(voxHash(i + vec3(0,0,1), 0.0), voxHash(i + vec3(1,0,1), 0.0), f.x), mix(voxHash(i + vec3(0,1,1), 0.0), voxHash(i + vec3(1,1,1), 0.0), f.x), f.y), f.z);
        }`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        if (voxArt > 0.5) {
          // Which face, and where on its 1 m block: a voxel shows its piece of the block's picture.
          vec3 p = vVoxPos - vVoxN * 0.002;
          vec2 uv; float face;
          if (vVoxN.y > 0.5) { uv = vec2(fract(p.x), fract(p.z)); face = 0.0; }
          else if (vVoxN.y < -0.5) { uv = vec2(fract(p.x), 1.0 - fract(p.z)); face = 2.0; }
          else if (abs(vVoxN.x) > 0.5) { uv = vec2(vVoxN.x > 0.0 ? 1.0 - fract(p.z) : fract(p.z), 1.0 - fract(p.y)); face = 1.0; }
          else { uv = vec2(vVoxN.z > 0.0 ? fract(p.x) : 1.0 - fract(p.x), 1.0 - fract(p.y)); face = 1.0; }
          vec2 pix = min(floor(uv * 16.0), vec2(15.0));
          float id = vVoxMat;
          vec2 tile = vec2(mod(id, 16.0), floor(id / 16.0) + face * 16.0);
          vec3 texel = texture2D(voxAtlas, (tile * 16.0 + pix + 0.5) / vec2(256.0, 768.0)).rgb;
          vec3 base = texture2D(voxBase, vec2((id + 0.5) / 256.0, 0.5)).rgb;
          // the mesher's colour is base × corner shading: keep the shading, use the picture's colour
          float shadeK = (diffuseColor.r + diffuseColor.g + diffuseColor.b) / max(0.0001, base.r + base.g + base.b);
          diffuseColor.rgb = pow(texel, vec3(2.2)) * shadeK;
        } else {
          vec3 cell = floor(vVoxPos * ${(1 / VOXEL).toFixed(1)} - vVoxN * 0.01);
          vec4 a = texture2D(voxLooks, vec2((vVoxMat + 0.5) / 256.0, 0.25));
          vec4 b = texture2D(voxLooks, vec2((vVoxMat + 0.5) / 256.0, 0.75));
          vec3 accent = pow(a.rgb, vec3(2.2));
          float variation = a.a;
          int pattern = int(b.r * 255.0 + 0.5);
          float scale = max(1.0, b.g * 255.0);
          float amount = b.b;
          float h = voxHash(cell, 0.0), h2 = voxHash(cell, 7.0);
          // every voxel its own shade
          diffuseColor.rgb *= 1.0 - variation * 0.5 + variation * h;
          float k = 0.0; // how much accent this voxel gets
          if (pattern == 1) k = step(1.0 - amount * 0.5, h2) * 0.75;                                   // speckle
          else if (pattern == 2) {                                                                     // grain: lines up a log
            if (abs(vVoxN.y) > 0.5) k = step(abs(fract(length(fract(cell.xz / (scale * 2.0)) - 0.5) * 3.0) - 0.5), 0.12) * amount; // rings on top
            else {
              float col = abs(vVoxN.x) > 0.5 ? cell.z : cell.x;
              col += floor(voxNoise(vec3(col * 0.5, cell.y / 5.0, 1.0)) * 2.0);
              k = step(mod(col, scale), 0.5) * amount;
            }
          }
          else if (pattern == 3) {                                                                     // cracks
            float n = voxNoise(cell / scale);
            k = step(abs(n - 0.5), 0.045) * amount + step(1.0 - amount * 0.15, h2) * 0.4;
          }
          else if (pattern == 4) k = step(1.0 - amount, h2) * (0.55 + 0.45 * h);                       // blades
          else if (pattern == 5) k = step(0.55, sin((cell.x + cell.z * 0.6 + voxNoise(cell / 4.0) * 3.0) / scale * 6.2831)) * amount * 0.6; // ripples
          else if (pattern == 6) k = step(1.0 - amount * 0.6, h2);                                     // glints
          else if (pattern == 7) {                                                                     // bricks
            // rows of bricks two voxels tall with a voxel of mortar, every other row shifted half a brick
            float rowB = floor(cell.y / 3.0);
            float along = (abs(vVoxN.x) > 0.5 ? cell.z : cell.x + (abs(vVoxN.z) > 0.5 ? 0.0 : cell.z)) + mod(rowB, 2.0) * floor(scale * 0.5);
            k = max(step(mod(cell.y, 3.0), 0.5), step(mod(along, scale), 0.5)) * amount;
          }
          else if (pattern == 8) {                                                                     // tiles
            vec3 m = mod(cell, scale);
            float edge = abs(vVoxN.y) > 0.5 ? min(m.x, m.z) : abs(vVoxN.x) > 0.5 ? min(m.y, m.z) : min(m.x, m.y);
            k = step(edge, 0.5) * amount;
          }
          else if (pattern == 9) {                                                                     // planks: boards with seams and joints
            float board = floor(cell.y / scale);
            float along = (abs(vVoxN.x) > 0.5 ? cell.z : cell.x) + floor(voxHash(vec3(board, 0.0, 0.0), 5.0) * scale * 4.0);
            float seam = abs(vVoxN.y) > 0.5 ? step(mod(cell.z, scale), 0.5) : step(mod(cell.y, scale), 0.5);
            k = max(seam, step(mod(along, scale * 4.0), 0.5)) * amount + step(0.93, h2) * 0.3;
          }
          diffuseColor.rgb = mix(diffuseColor.rgb, accent * (0.85 + 0.3 * h), clamp(k, 0.0, 1.0));
        }`,
      );
  };
  material.customProgramCacheKey = () => "voxel-looks-art";
}
