import { describe, it, expect, afterEach } from "vitest";
import * as THREE from "three";
import {
  Node,
  Node2D,
  Node3D,
  Sprite2D,
  Camera2D,
  camera2dView,
  computeDisplay,
  setTextureLoader,
  serializeScene,
  deserializeScene,
  SceneTree,
} from "../src/index";

function fakeTexture(w: number, h: number) {
  const t = new THREE.Texture();
  (t as unknown as { image: unknown }).image = { width: w, height: h };
  return t;
}

afterEach(() => setTextureLoader(null));

describe("Node2D", () => {
  it("transforms write through to the 3D object (y down, rotation on z)", () => {
    const n = new Node2D();
    n.position.set(10, 20);
    n.rotationDegrees = 90;
    n.scale.x = 2;
    expect(n.object3d.position.x).toBe(10);
    expect(n.object3d.position.y).toBe(20);
    expect(n.rotation).toBeCloseTo(Math.PI / 2);
    expect(n.object3d.rotation.z).toBeCloseTo(Math.PI / 2);
    expect(n.object3d.scale.x).toBe(2);
    n.position.x += 5;
    expect(n.position.toArray()).toEqual([15, 20]);
  });

  it("nests through plain Nodes and reports globalPosition", () => {
    const a = new Node2D();
    a.position.set(100, 0);
    const mid = new Node();
    const b = new Node2D();
    b.position.set(5, 5);
    a.addChild(mid);
    mid.addChild(b);
    expect(b.object3d.parent).toBe(a.object3d);
    expect(b.globalPosition).toEqual({ x: 105, y: 5 });
    b.globalPosition = { x: 0, y: 0 };
    expect(b.position.toArray()).toEqual([-100, 0]);
  });

  it("2D and 3D objects never attach to each other", () => {
    const n3 = new Node3D();
    const n2 = new Node2D();
    n3.addChild(n2);
    expect(n2.object3d.parent).toBeNull();
  });

  it("serializes position/rotationDegrees/scale/zIndex", () => {
    const n = new Node2D();
    n.position.set(3, 4);
    n.rotationDegrees = 45;
    n.zIndex = 2;
    const json = serializeScene(n);
    expect(json.root.props).toMatchObject({ position: [3, 4], rotationDegrees: 45, scale: [1, 1], zIndex: 2 });
    const back = deserializeScene(json) as Node2D;
    expect(back.position.toArray()).toEqual([3, 4]);
    expect(back.rotationDegrees).toBeCloseTo(45);
  });
});

describe("Sprite2D", () => {
  it("frame math: hframes/vframes/frame → frame size and UV rect", async () => {
    setTextureLoader(async () => fakeTexture(64, 32));
    const s = new Sprite2D();
    s.texture = "assets/hero.png";
    s.hframes = 4;
    s.vframes = 2;
    s.frame = 5; // second row, second column
    await s.loaded;
    expect(s.frameSize).toEqual({ w: 16, h: 16 });
    expect(s.frameUV()).toEqual({ u0: 0.25, v0: 0.5, u1: 0.5, v1: 1 });
    s.frame = 99;
    expect(s.frame).toBe(7);
  });

  it("containsPoint respects centered, position and rotation", async () => {
    setTextureLoader(async () => fakeTexture(20, 10));
    const s = new Sprite2D();
    s.texture = "a.png";
    await s.loaded;
    s.position.set(100, 100);
    expect(s.containsPoint(109, 104)).toBe(true);
    expect(s.containsPoint(111, 100)).toBe(false);
    s.centered = false;
    expect(s.containsPoint(119, 109)).toBe(true);
    s.centered = true;
    s.rotationDegrees = 90;
    expect(s.containsPoint(104, 109)).toBe(true);
    expect(s.containsPoint(109, 100)).toBe(false);
  });

  it("missing texture still has a small pickable box", () => {
    const s = new Sprite2D();
    expect(s.frameSize).toEqual({ w: 0, h: 0 });
    expect(s.containsPoint(0, 0)).toBe(true);
  });
});

describe("Camera2D", () => {
  it("view is centered on the camera and scaled by zoom", () => {
    const c = new Camera2D();
    c.position.set(160, 90);
    c.zoom = 2;
    expect(camera2dView(c, 320, 180)).toEqual({ left: 80, right: 240, top: 45, bottom: 135 });
  });

  it("limits keep the view inside the level", () => {
    const c = new Camera2D();
    c.position.set(0, 0);
    c.limitLeft = 0;
    c.limitTop = 0;
    c.limitRight = 1000;
    c.limitBottom = 500;
    expect(camera2dView(c, 320, 180)).toEqual({ left: 0, right: 320, top: 0, bottom: 180 });
    c.position.set(5000, 5000);
    expect(camera2dView(c, 320, 180)).toEqual({ left: 680, right: 1000, top: 320, bottom: 500 });
  });

  it("smoothing eases toward the target in play mode", () => {
    const root = new Node2D();
    const c = new Camera2D();
    c.smoothing = 5;
    root.addChild(c);
    const tree = new SceneTree(root, { mode: "play" });
    tree.start();
    c.position.set(100, 0);
    tree.tick(1 / 60);
    const v = camera2dView(c, 100, 100);
    const center = (v.left + v.right) / 2;
    expect(center).toBeGreaterThan(0);
    expect(center).toBeLessThan(100);
  });
});

describe("pixel-perfect display", () => {
  it("pixel mode uses the largest whole-number scale and letterboxes", () => {
    const d = computeDisplay(1000, 700, { width: 320, height: 180, stretch: "pixel" });
    expect(d).toEqual({ canvasW: 320, canvasH: 180, cssW: 960, cssH: 540, offsetX: 20, offsetY: 80, viewW: 320, viewH: 180 });
  });

  it("odd sizes never stretch unevenly", () => {
    for (const [w, h] of [[333, 777], [1281, 719], [100, 50]]) {
      const d = computeDisplay(w, h, { width: 320, height: 180, stretch: "pixel" });
      expect(d.cssW / d.cssH).toBeCloseTo(320 / 180, 5);
      expect(d.cssW).toBeLessThanOrEqual(w);
      expect(d.cssH).toBeLessThanOrEqual(h);
    }
  });

  it("fit mode scales smoothly, none mode uses the window size", () => {
    expect(computeDisplay(640, 480, { width: 320, height: 180, stretch: "fit" })).toMatchObject({ cssW: 640, cssH: 360, viewW: 320 });
    expect(computeDisplay(640, 480, { width: 320, height: 180, stretch: "none" })).toMatchObject({ canvasW: 640, cssW: 640, viewW: 640, viewH: 480 });
  });
});
