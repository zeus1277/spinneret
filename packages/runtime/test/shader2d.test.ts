import { describe, it, expect, afterEach, vi } from "vitest";
import * as THREE from "three";
import {
  parseShader, fragmentSource, Sprite2D, Node2D, SpriteBatcher, serializeScene, deserializeScene,
  setTextLoader, setTextureLoader, reloadShaders,
} from "../src/index";

afterEach(() => {
  setTextLoader(null);
  setTextureLoader(null);
});

const FLASH = `
// Flash white when hit.
uniform float amount = 0.0;
uniform vec4 flash_color : color = vec4(1.0, 1.0, 1.0, 1.0);
uniform vec2 wobble;
uniform bool on = true;

void fragment() {
  COLOR.rgb = mix(COLOR.rgb, flash_color.rgb, amount);
}
`;

describe("parseShader", () => {
  it("finds uniforms with their types, defaults and colour hints, and strips what GLSL can't take", () => {
    const p = parseShader(FLASH);
    expect(p.uniforms).toEqual([
      { name: "amount", type: "float", color: false, default: 0 },
      { name: "flash_color", type: "vec4", color: true, default: [1, 1, 1, 1] },
      { name: "wobble", type: "vec2", color: false, default: [0, 0] },
      { name: "on", type: "bool", color: false, default: true },
    ]);
    expect(p.code).toContain("uniform float amount;");
    expect(p.code).toContain("uniform vec4 flash_color;");
    expect(p.code).not.toMatch(/: color|= 0\.0;|= true/);
    expect(p.error).toBeNull();
  });

  it("explains a missing fragment() function", () => {
    expect(parseShader("uniform float x;").error).toMatch(/void fragment\(\)/);
  });

  it("wraps the code with the built-ins and keeps the user's line numbers", () => {
    const src = fragmentSource(parseShader(FLASH));
    for (const w of ["uniform vec4 FRAME_RECT", "uniform sampler2D TEXTURE", "uniform float TIME", "TEXTURE_PIXEL_SIZE", "vec4 COLOR", "vec2 UV", "#line 1", "fragment();"]) expect(src).toContain(w);
  });
});

async function shadedSprite() {
  setTextureLoader(async () => {
    const t = new THREE.Texture();
    (t as unknown as { image: unknown }).image = { width: 16, height: 16 };
    return t;
  });
  setTextLoader(async () => FLASH);
  const s = new Sprite2D();
  s.texture = "hero.png";
  s.shader = "flash.shader";
  await s.loaded;
  await s.shaderLoaded;
  return s;
}

describe("Sprite2D with a shader", () => {
  it("loads the shader, takes params from code, and saves them with the scene", async () => {
    const s = await shadedSprite();
    expect(s.usesShader()).toBe(true);
    expect(s.getShaderParam("amount")).toBe(0); // the default
    s.setShaderParam("amount", 0.75);
    expect(s.getShaderParam("amount")).toBe(0.75);
    const copy = deserializeScene(serializeScene(s)) as Sprite2D;
    expect(copy.shader).toBe("flash.shader");
    expect(copy.shaderParams).toEqual({ amount: 0.75 });
  });

  it("draws on its own instead of in the batch, with its params as uniforms", async () => {
    const s = await shadedSprite();
    const plain = new Sprite2D();
    plain.texture = "other.png";
    await plain.loaded;
    const root = new Node2D();
    root.addChild(s);
    root.addChild(plain);
    s.setShaderParam("amount", 0.5);
    const b = new SpriteBatcher();
    b.update(root);
    const batch = b.group.children.find((c) => (c as THREE.Mesh).visible) as THREE.Mesh;
    expect(batch.geometry.drawRange.count).toBe(6); // only the plain sprite is batched
    const own = s.object3d.children.find((c) => c instanceof THREE.Mesh) as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
    expect(own.visible).toBe(true);
    expect(own.material.uniforms.amount.value).toBe(0.5);
    expect(own.material.uniforms.flash_color.value).toBeInstanceOf(THREE.Vector4);
    expect(own.material.uniforms.TEXTURE.value).toBe(s.textureObject);
    // FRAME_RECT: the current frame's area in UV space (min u, min v, max u, max v).
    s.hframes = 4;
    s.frame = 1;
    b.update(root);
    const r = own.material.uniforms.FRAME_RECT.value as THREE.Vector4;
    expect([r.x, r.y, r.z, r.w]).toEqual([0.25, 0, 0.5, 1]);
  });

  it("a shader that won't compile falls back to the normal look and says why, once", async () => {
    const s = await shadedSprite();
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    s.shaderFailed("ERROR: 0:9: 'COLR' : undeclared identifier");
    s.shaderFailed("ERROR: 0:9: 'COLR' : undeclared identifier");
    expect(s.usesShader()).toBe(false);
    expect(s.shaderError).toMatch(/COLR/);
    expect(err).toHaveBeenCalledTimes(1);
    expect(String(err.mock.calls[0][0])).toContain("flash.shader");
    err.mockRestore();
  });

  it("reloadShaders picks up an edited file", async () => {
    const s = await shadedSprite();
    setTextLoader(async () => FLASH.replace("amount = 0.0", "amount = 0.3"));
    s.setShaderParam("amount", undefined as unknown as number); // back to the file's default
    reloadShaders();
    s.prepareDraw();
    await s.shaderLoaded;
    expect(s.getShaderParam("amount")).toBeCloseTo(0.3);
  });
});

describe("readableShaderError", () => {
  it("turns the GPU's log into line numbers from the user's file", async () => {
    const { readableShaderError } = await import("../src/Viewport");
    expect(readableShaderError("ERROR: 0:9: 'COLR' : undeclared identifier\nERROR: 0:9: '' : compilation terminated\n")).toBe(
      "line 9: 'COLR' : undeclared identifier\nline 9: '' : compilation terminated",
    );
  });
});

describe("AnimatedSprite2D shaders", () => {
  it("has the shader properties too, saved with the scene", async () => {
    const { AnimatedSprite2D } = await import("../src/index");
    const a = new AnimatedSprite2D();
    a.shader = "flash.shader";
    a.shaderParams = { amount: 0.5 };
    const copy = deserializeScene(serializeScene(a)) as InstanceType<typeof AnimatedSprite2D>;
    expect(copy.shader).toBe("flash.shader");
    expect(copy.shaderParams).toEqual({ amount: 0.5 });
  });
});

describe("shaded sprites leaving the tree", () => {
  it("free their GPU mesh, and rebuild it if they come back", async () => {
    const s = await shadedSprite();
    const root = new Node2D();
    root.addChild(s);
    s.prepareDraw();
    const mesh = s.shaderObject!;
    let disposed = 0;
    mesh.geometry.addEventListener("dispose", () => disposed++);
    mesh.material.addEventListener("dispose", () => disposed++);
    root.removeChild(s);
    expect(disposed).toBe(2);
    expect(s.shaderObject).toBeNull();
    root.addChild(s);
    s.prepareDraw();
    expect(s.shaderObject).not.toBeNull();
    expect(s.usesShader()).toBe(true);
  });
});

describe("shaded sprites and elevation", () => {
  it("are raised like plain sprites", async () => {
    const s = await shadedSprite();
    s.elevation = 12;
    s.prepareDraw();
    expect(s.shaderObject!.position.y).toBe(-12);
  });
});
