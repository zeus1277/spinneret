import { describe, it, expect, afterEach } from "vitest";
import * as THREE from "three";
import { ScreenShader, Node, collectScreenShaders, setTextLoader, serializeScene, deserializeScene } from "../src/index";

afterEach(() => setTextLoader(null));

const VIGNETTE = `uniform float strength = 0.5;
void fragment() {
  COLOR.rgb *= 1.0 - strength * length(UV - 0.5);
}`;

async function screen(path = "vignette.shader") {
  setTextLoader(async () => VIGNETTE);
  const s = new ScreenShader();
  s.shader = path;
  await s.shaderLoaded;
  return s;
}

describe("ScreenShader", () => {
  it("loads, takes params and saves them", async () => {
    const s = await screen();
    expect(s.usesShader()).toBe(true);
    s.setShaderParam("strength", 0.9);
    const copy = deserializeScene(serializeScene(s)) as ScreenShader;
    expect(copy.shader).toBe("vignette.shader");
    expect(copy.shaderParams).toEqual({ strength: 0.9 });
    expect(copy.enabled).toBe(true);
  });

  it("collectScreenShaders lists the working, enabled ones in tree order", async () => {
    const root = new Node();
    const a = await screen("a.shader");
    const b = await screen("b.shader");
    const off = await screen("c.shader");
    off.enabled = false;
    const notLoaded = new ScreenShader();
    root.addChild(a);
    root.addChild(off);
    root.addChild(notLoaded);
    root.addChild(b);
    expect(collectScreenShaders(root)).toEqual([a, b]);
    a.shaderFailed("line 1: oops");
    expect(collectScreenShaders(root)).toEqual([b]);
  });

  it("prepare() fills the built-ins and its params", async () => {
    const s = await screen();
    s.setShaderParam("strength", 0.25);
    s.prepare(640, 360);
    const u = s.material!.uniforms;
    expect(u.strength.value).toBe(0.25);
    expect((u.TEXTURE_PIXEL_SIZE.value as THREE.Vector2).x).toBeCloseTo(1 / 640);
    expect(typeof u.TIME.value).toBe("number");
  });
});
