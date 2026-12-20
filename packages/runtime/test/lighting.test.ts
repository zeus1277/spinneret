import { describe, it, expect, afterEach } from "vitest";
import * as THREE from "three";
import {
  Node2D, PointLight2D, CanvasModulate, LightOccluder2D, TileMapLayer,
  collectLighting, shadowTriangles, tileOccluderSegments, setTextureLoader, setJSONLoader,
} from "../src/index";

afterEach(() => {
  setTextureLoader(null);
  setJSONLoader(null);
});

/** Is p inside any triangle of a flat [x,y, x,y, x,y, …] list? */
function inShadow(tris: Float32Array, p: { x: number; y: number }) {
  const sign = (ax: number, ay: number, bx: number, by: number) => (p.x - bx) * (ay - by) - (ax - bx) * (p.y - by);
  for (let i = 0; i < tris.length; i += 6) {
    const [ax, ay, bx, by, cx, cy] = tris.slice(i, i + 6);
    const d1 = sign(ax, ay, bx, by), d2 = sign(bx, by, cx, cy), d3 = sign(cx, cy, ax, ay);
    const neg = d1 < 0 || d2 < 0 || d3 < 0, pos = d1 > 0 || d2 > 0 || d3 > 0;
    if (!(neg && pos)) return true;
  }
  return false;
}

describe("collectLighting", () => {
  it("is null for a scene with no lights and no CanvasModulate (no cost)", () => {
    const root = new Node2D();
    root.addChild(new Node2D());
    expect(collectLighting(root)).toBeNull();
  });

  it("gathers the ambient colour, visible enabled lights and occluder edges in world space", () => {
    const root = new Node2D();
    const dark = new CanvasModulate();
    dark.color = "#333366";
    root.addChild(dark);
    const torch = new PointLight2D();
    torch.position.set(50, 60);
    torch.color = "#ff8800";
    root.addChild(torch);
    const off = new PointLight2D();
    off.enabled = false;
    root.addChild(off);
    const hidden = new PointLight2D();
    hidden.visible = false;
    root.addChild(hidden);
    const wall = new LightOccluder2D();
    wall.position.set(100, 0);
    wall.shape = { kind: "rect", size: [10, 20] };
    root.addChild(wall);
    const f = collectLighting(root)!;
    expect(f.ambient[0]).toBeCloseTo(0x33 / 255);
    expect(f.ambient[2]).toBeCloseTo(0x66 / 255);
    expect(f.lights).toHaveLength(1);
    expect(f.lights[0]).toMatchObject({ x: 50, y: 60, energy: 1, range: 128, shadows: true });
    expect(f.lights[0].color[1]).toBeCloseTo(0x88 / 255);
    expect(f.segments).toHaveLength(4);
    const xs = f.segments.flatMap((s) => [s[0], s[2]]);
    expect(Math.min(...xs)).toBeCloseTo(95);
    expect(Math.max(...xs)).toBeCloseTo(105);
  });

  it("without a CanvasModulate the ambient is white (lights only brighten)", () => {
    const root = new Node2D();
    root.addChild(new PointLight2D());
    expect(collectLighting(root)!.ambient).toEqual([1, 1, 1]);
  });
});

describe("shadowTriangles", () => {
  it("covers what's behind a wall from the light, and nothing beside it", () => {
    const light = { x: 0, y: 0 };
    const wall: [number, number, number, number][] = [[100, -10, 100, 10]]; // a vertical edge 100 px to the right
    const tris = shadowTriangles(light, wall, 1000);
    expect(inShadow(tris, { x: 150, y: 0 })).toBe(true);
    expect(inShadow(tris, { x: 500, y: 40 })).toBe(true); // the shadow widens with distance
    expect(inShadow(tris, { x: 50, y: 0 })).toBe(false); // between the light and the wall
    expect(inShadow(tris, { x: 150, y: 60 })).toBe(false); // beside it
    expect(tris.every(Number.isFinite)).toBe(true);
  });

  it("only edges facing away from the light cast, so the side of a wall facing the light stays lit", () => {
    // A 20×20 box at x 100–120, edges clockwise (y down), like tiles and occluders.
    const box: [number, number, number, number][] = [
      [100, -10, 120, -10],
      [120, -10, 120, 10],
      [120, 10, 100, 10],
      [100, 10, 100, -10],
    ];
    const tris = shadowTriangles({ x: 0, y: 0 }, box, 1000);
    expect(inShadow(tris, { x: 105, y: 0 })).toBe(false); // inside the box, near the lit face
    expect(inShadow(tris, { x: 200, y: 0 })).toBe(true); // behind it
  });

  it("an edge right on the light makes no NaNs", () => {
    expect(shadowTriangles({ x: 0, y: 0 }, [[0, 0, 0, 0]], 1000).every(Number.isFinite)).toBe(true);
  });
});

describe("tileOccluderSegments", () => {
  it("only the outside edges of solid tiles cast shadows", async () => {
    setTextureLoader(async () => {
      const t = new THREE.Texture();
      (t as unknown as { image: unknown }).image = { width: 32, height: 16 };
      return t;
    });
    setJSONLoader(async () => ({ texture: "t.png", tileSize: [16, 16], tiles: { "0": { solid: true } }, terrains: [] }));
    const map = new TileMapLayer();
    map.tileSet = "t.tileset.json";
    await map.loaded;
    map.castShadows = true;
    map.setCell(0, 0, 0);
    map.setCell(1, 0, 0); // a 2×1 block
    map.setCell(5, 5, 1); // not solid
    const segs = tileOccluderSegments(map, { left: -100, right: 100, top: -100, bottom: 100 });
    expect(segs).toHaveLength(6); // 2 top + 2 bottom + left + right; the shared middle edge is skipped
    // Tiles outside the area are ignored.
    expect(tileOccluderSegments(map, { left: 200, right: 300, top: 200, bottom: 300 })).toHaveLength(0);
  });
});

describe("LightRenderer colour space", () => {
  it("converts the light map to linear when the picture is linear (post-processing), so night stays dark", async () => {
    const { LightRenderer } = await import("../src/index");
    const l = new LightRenderer();
    expect(l.overlay.material.uniforms.linearOutput.value).toBe(false);
    l.setLinearOutput(true);
    expect(l.overlay.material.uniforms.linearOutput.value).toBe(true);
    expect(l.overlay.material.fragmentShader).toContain("linearOutput");
    l.dispose();
  });
});
