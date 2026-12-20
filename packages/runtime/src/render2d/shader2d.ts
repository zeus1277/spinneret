import * as THREE from "three";
import { loadText } from "../resources";

export type UniformType = "float" | "int" | "bool" | "vec2" | "vec3" | "vec4";
export type ShaderValue = number | boolean | number[];
export type UniformDef = { name: string; type: UniformType; color: boolean; default: ShaderValue };
/** A .shader file, ready to compile. `error` is set when it can't work at all. */
export type ParsedShader = { uniforms: UniformDef[]; code: string; error: string | null };

const SIZES: Record<UniformType, number> = { float: 1, int: 1, bool: 1, vec2: 2, vec3: 3, vec4: 4 };
const UNIFORM = /^(\s*)uniform\s+(float|int|bool|vec2|vec3|vec4)\s+([A-Za-z_]\w*)\s*(?::\s*(\w+))?\s*(?:=\s*([^;]+))?;/;

function zero(type: UniformType, color: boolean): ShaderValue {
  if (type === "bool") return false;
  if (SIZES[type] === 1) return 0;
  return Array.from({ length: SIZES[type] }, (_, i) => (color && i === 3 ? 1 : color ? 1 : 0));
}

/** Read a default like `0.5`, `true`, `vec4(1.0, 0.5, 0.0, 1.0)` or `vec3(1.0)`. */
function parseDefault(type: UniformType, text: string, color: boolean): ShaderValue {
  const t = text.trim();
  if (type === "bool") return t === "true";
  const inside = t.replace(/^[a-z]+\d?\s*\(/i, ""); // drop "vec4(" so its 4 isn't read as a number
  const nums = (inside.match(/-?\d*\.?\d+(?:e-?\d+)?/gi) ?? []).map(Number);
  if (SIZES[type] === 1) return nums[0] ?? 0;
  if (!nums.length) return zero(type, color);
  if (nums.length === 1) return Array(SIZES[type]).fill(nums[0]);
  return Array.from({ length: SIZES[type] }, (_, i) => nums[i] ?? 0);
}

/**
 * Read a .shader file: Godot-style `void fragment()` that changes COLOR, plus uniforms that may have
 * defaults (`= 1.0`) and a `: color` hint. Both are taken out so GLSL accepts the code.
 */
export function parseShader(source: string): ParsedShader {
  const uniforms: UniformDef[] = [];
  const lines = String(source ?? "").split("\n").map((line) => {
    const m = UNIFORM.exec(line);
    if (!m) return line;
    const [, indent, type, name, hint, def] = m;
    const color = hint === "color" || hint === "source_color";
    const t = type as UniformType;
    uniforms.push({ name, type: t, color, default: def ? parseDefault(t, def, color) : zero(t, color) });
    return `${indent}uniform ${type} ${name};`; // same line count, so error line numbers still match
  });
  const code = lines.join("\n");
  const error = /void\s+fragment\s*\(\s*\)/.test(code) ? null : "A shader needs a `void fragment()` function that changes COLOR.";
  return { uniforms, code, error };
}

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/** The full fragment shader: built-ins, then the user's code (error lines match the file), then main(). */
export function fragmentSource(p: ParsedShader): string {
  return `
uniform sampler2D TEXTURE;
uniform float TIME;
uniform vec2 TEXTURE_PIXEL_SIZE;
uniform vec4 MODULATE;
uniform vec4 FRAME_RECT;
varying vec2 vUv;
vec2 UV;
vec4 COLOR;
#line 1
${p.code}
void main() {
  UV = vUv;
  COLOR = texture2D(TEXTURE, UV) * MODULATE;
  fragment();
  if (COLOR.a < 0.01) discard;
  gl_FragColor = COLOR;
  #include <colorspace_fragment>
}
`;
}

/** A three.js value for a uniform (colours are given as "#rrggbb" or numbers 0–1). */
export function uniformValue(def: UniformDef, raw: unknown): number | THREE.Vector2 | THREE.Vector3 | THREE.Vector4 | boolean {
  let v: ShaderValue = (raw ?? def.default) as ShaderValue;
  if (typeof raw === "string" && /^#?[0-9a-f]{6,8}$/i.test(raw)) {
    const c = new THREE.Color(raw.slice(0, 7));
    const a = raw.length >= 9 ? parseInt(raw.slice(7, 9), 16) / 255 : 1;
    v = [c.r, c.g, c.b, a];
  }
  if (def.type === "bool") return !!v;
  if (SIZES[def.type] === 1) return Number(Array.isArray(v) ? v[0] : v) || 0;
  const a = Array.isArray(v) ? v.map(Number) : Array(SIZES[def.type]).fill(Number(v) || 0);
  if (def.type === "vec2") return new THREE.Vector2(a[0] ?? 0, a[1] ?? 0);
  if (def.type === "vec3") return new THREE.Vector3(a[0] ?? 0, a[1] ?? 0, a[2] ?? 0);
  return new THREE.Vector4(a[0] ?? 0, a[1] ?? 0, a[2] ?? 0, a[3] ?? 1);
}

/** A ShaderMaterial for a sprite shader (also used for screen shaders, with the screen as TEXTURE). */
export function buildShaderMaterial(p: ParsedShader): THREE.ShaderMaterial {
  const uniforms: Record<string, THREE.IUniform> = {
    TEXTURE: { value: null },
    TIME: { value: 0 },
    TEXTURE_PIXEL_SIZE: { value: new THREE.Vector2(1, 1) },
    MODULATE: { value: new THREE.Vector4(1, 1, 1, 1) },
    FRAME_RECT: { value: new THREE.Vector4(0, 0, 1, 1) },
  };
  for (const u of p.uniforms) uniforms[u.name] = { value: uniformValue(u, undefined) };
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: fragmentSource(p),
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

// ---- shader files: loaded once, reloaded when the editor saves one ----

let version = 0;
const cache = new Map<string, Promise<ParsedShader>>();

/** Load and read a .shader file (cached until reloadShaders). */
export function loadShader(path: string): Promise<ParsedShader> {
  let p = cache.get(path);
  if (!p) {
    p = loadText(path).then(parseShader, (e) => ({ uniforms: [], code: "", error: `Couldn't load "${path}": ${e}` }));
    cache.set(path, p);
  }
  return p;
}

/** Forget loaded shader files, so everything using them loads the new version (the editor calls this on save). */
export function reloadShaders(): void {
  cache.clear();
  version++;
}

export function shaderVersion(): number {
  return version;
}

/** Seconds for TIME (same clock for every shader). */
export function shaderTime(): number {
  return (typeof performance !== "undefined" ? performance.now() : Date.now()) / 1000;
}
