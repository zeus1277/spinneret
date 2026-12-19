import { describe, it, expect, afterEach } from "vitest";
import * as THREE from "three";
import { Node2D, Sprite2D, setTextureLoader, collectSprites, planBatches, SpriteBatcher } from "../src/index";

const textures = new Map<string, THREE.Texture>();
function tex(name: string) {
  let t = textures.get(name);
  if (!t) {
    t = new THREE.Texture();
    (t as unknown as { image: unknown }).image = { width: 16, height: 16 };
    t.name = name;
    textures.set(name, t);
  }
  return t;
}

async function sprite(texName: string, x = 0, y = 0) {
  setTextureLoader(async (url) => tex(url));
  const s = new Sprite2D();
  s.name = texName;
  s.texture = texName;
  s.position.set(x, y);
  await s.loaded;
  return s;
}

afterEach(() => setTextureLoader(null));

describe("sprite batching", () => {
  it("1000 sprites with one texture → 1 batch", async () => {
    const root = new Node2D();
    for (let i = 0; i < 1000; i++) root.addChild(await sprite("a.png", i, 0));
    const plan = planBatches(collectSprites(root));
    expect(plan).toHaveLength(1);
    expect(plan[0].count).toBe(1000);
  });

  it("2 alternating textures → still 1 batch", async () => {
    const root = new Node2D();
    for (let i = 0; i < 100; i++) root.addChild(await sprite(i % 2 ? "a.png" : "b.png"));
    const plan = planBatches(collectSprites(root));
    expect(plan).toHaveLength(1);
    expect(plan[0].textures.map((t) => t.name).sort()).toEqual(["a.png", "b.png"]);
  });

  it("10 textures → 2 batches, draw order kept across the boundary", async () => {
    const root = new Node2D();
    for (let i = 0; i < 10; i++) root.addChild(await sprite(`t${i}.png`));
    const list = collectSprites(root);
    const plan = planBatches(list);
    expect(plan.map((b) => [b.start, b.count])).toEqual([
      [0, 8],
      [8, 2],
    ]);
    expect(list.map((s) => s.name)).toEqual(Array.from({ length: 10 }, (_, i) => `t${i}.png`));
  });

  it("batches split at the sprite limit", async () => {
    const root = new Node2D();
    for (let i = 0; i < 10; i++) root.addChild(await sprite("a.png"));
    expect(planBatches(collectSprites(root), { maxSprites: 4 }).map((b) => b.count)).toEqual([4, 4, 2]);
  });

  it("zIndex draws on top; children inherit their parent's zIndex", async () => {
    const root = new Node2D();
    const a = await sprite("a.png");
    const b = await sprite("b.png");
    const c = await sprite("c.png");
    const group = new Node2D();
    group.zIndex = 5;
    a.zIndex = 1;
    root.addChild(a);
    root.addChild(group);
    group.addChild(b);
    root.addChild(c);
    expect(collectSprites(root).map((s) => s.name)).toEqual(["c.png", "a.png", "b.png"]);
  });

  it("ySort draws lower sprites in front", async () => {
    const root = new Node2D();
    root.ySort = true;
    root.addChild(await sprite("low.png", 0, 100));
    root.addChild(await sprite("high.png", 0, 10));
    expect(collectSprites(root).map((s) => s.name)).toEqual(["high.png", "low.png"]);
  });

  it("hidden sprites and sprites without an image are skipped", async () => {
    const root = new Node2D();
    const hiddenParent = new Node2D();
    hiddenParent.visible = false;
    hiddenParent.addChild(await sprite("a.png"));
    root.addChild(hiddenParent);
    root.addChild(new Sprite2D());
    root.addChild(await sprite("b.png"));
    expect(collectSprites(root).map((s) => s.name)).toEqual(["b.png"]);
  });

  it("vertex corners follow the sprite's transform and UVs follow frame/flip", async () => {
    const root = new Node2D();
    const s = await sprite("a.png", 100, 50);
    s.scale.set(2, 1);
    s.hframes = 2;
    s.frame = 1;
    s.flipH = true;
    root.addChild(s);
    const batcher = new SpriteBatcher();
    batcher.update(root);
    const mesh = batcher.group.children[0] as THREE.Mesh;
    const pos = mesh.geometry.getAttribute("position");
    const uv = mesh.geometry.getAttribute("uv");
    // frame is 8x16, centered, x scaled by 2 → x from 92 to 108, y from 42 to 58
    const xs = [0, 1, 2, 3].map((i) => pos.getX(i));
    const ys = [0, 1, 2, 3].map((i) => pos.getY(i));
    expect(Math.min(...xs)).toBeCloseTo(92);
    expect(Math.max(...xs)).toBeCloseTo(108);
    expect(Math.min(...ys)).toBeCloseTo(42);
    expect(Math.max(...ys)).toBeCloseTo(58);
    // second frame of two, flipped: left corner uses u=1, right corner u=0.5
    expect(uv.getX(0)).toBeCloseTo(1);
    expect(uv.getX(1)).toBeCloseTo(0.5);
    expect(mesh.geometry.drawRange.count).toBe(6);
  });

  it("reuses meshes between frames and hides unused ones", async () => {
    const root = new Node2D();
    for (let i = 0; i < 10; i++) root.addChild(await sprite(`t${i}.png`));
    const batcher = new SpriteBatcher();
    batcher.update(root);
    const first = batcher.group.children[0];
    expect(batcher.group.children.filter((c) => c.visible)).toHaveLength(2);
    for (const c of [...root.children].slice(1)) root.removeChild(c);
    batcher.update(root);
    expect(batcher.group.children[0]).toBe(first);
    expect(batcher.group.children.filter((c) => c.visible)).toHaveLength(1);
  });
});

describe("repeating Parallax2D", () => {
  it("draws a sprite inside it once per copy, shifted by repeatSize", async () => {
    const { Parallax2D } = await import("../src/index");
    const root = new Node2D();
    const p = new Parallax2D();
    p.repeatSize = [16, 0];
    p.scrollScale = [1, 1];
    root.addChild(p);
    p.addChild(await sprite("a.png", 8, 8));
    p._engineStart();
    p.followView({ left: 0, right: 40, top: 0, bottom: 40 });
    expect(p.copies.x).toBe(3);
    const b = new SpriteBatcher();
    b.update(root);
    const mesh = b.group.children[0] as THREE.Mesh;
    expect(mesh.geometry.drawRange.count).toBe(3 * 6);
    const pos = mesh.geometry.getAttribute("position");
    const xs = [0, 4, 8].map((v) => pos.getX(v)); // first corner of each copy
    expect(xs[1] - xs[0]).toBeCloseTo(16);
    expect(xs[2] - xs[1]).toBeCloseTo(16);
  });
});
