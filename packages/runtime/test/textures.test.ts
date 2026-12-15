import { describe, it, expect, afterEach } from "vitest";
import * as THREE from "three";
import { loadTexture, reloadTexture, setTextureLoader } from "../src/index";

afterEach(() => setTextureLoader(null));

describe("texture reloading", () => {
  it("reloadTexture swaps the image inside the same texture so every sprite updates", async () => {
    let version = 0;
    const urls: string[] = [];
    setTextureLoader(async (url) => {
      urls.push(url);
      const t = new THREE.Texture();
      (t as unknown as { image: unknown }).image = { width: 8, height: 8, v: ++version };
      return t;
    });
    const a = await loadTexture("assets/hero.png");
    const b = await loadTexture("assets/hero.png");
    expect(a).toBe(b);
    const vBefore = a.version;
    await reloadTexture("assets/hero.png");
    expect((a.image as { v: number }).v).toBe(2);
    expect(a.version).toBeGreaterThan(vBefore);
    // asks for a fresh copy, not the browser's cached one
    expect(urls[1]).not.toBe(urls[0]);
  });

  it("reloading something never loaded does nothing", async () => {
    let calls = 0;
    setTextureLoader(async () => {
      calls++;
      return new THREE.Texture();
    });
    await reloadTexture("nothing.png");
    expect(calls).toBe(0);
  });
});
