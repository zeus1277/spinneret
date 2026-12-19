import { describe, it, expect, vi, afterEach } from "vitest";
import * as THREE from "three";
import {
  AnimatedSprite2D,
  Node2D,
  SceneTree,
  setTextureLoader,
  setJSONLoader,
  serializeScene,
  deserializeScene,
} from "../src/index";

const SHEET = {
  texture: "assets/hero.png",
  hframes: 4,
  vframes: 1,
  animations: {
    idle: { frames: [0], fps: 4, loop: true },
    run: { frames: [1, 2], fps: 10, loop: true },
    jump: { frames: [3, 2], fps: 10, loop: false },
  },
};

async function make(opts: { autoplay?: boolean; animation?: string } = {}) {
  setTextureLoader(async () => {
    const t = new THREE.Texture();
    (t as unknown as { image: unknown }).image = { width: 64, height: 16 };
    return t;
  });
  setJSONLoader(async () => structuredClone(SHEET));
  const s = new AnimatedSprite2D();
  if (opts.animation) s.animation = opts.animation;
  s.autoplay = opts.autoplay ?? false;
  s.spriteFrames = "assets/hero.sprite.json";
  await s.loaded;
  return s;
}

afterEach(() => {
  setTextureLoader(null);
  setJSONLoader(null);
});

describe("AnimatedSprite2D", () => {
  it("loads its sheet: texture, frame grid and animation names", async () => {
    const s = await make();
    expect(s.texture).toBe("assets/hero.png");
    expect(s.hframes).toBe(4);
    expect(s.frameSize).toEqual({ w: 16, h: 16 });
    expect(s.animationNames()).toEqual(["idle", "run", "jump"]);
    expect(s.animation).toBe("idle");
  });

  it("autoplay starts in play mode and loops", async () => {
    const s = await make({ autoplay: true, animation: "run" });
    const root = new Node2D();
    root.addChild(s);
    const tree = new SceneTree(root, { mode: "play" });
    tree.start();
    expect(s.playing).toBe(true);
    expect(s.frame).toBe(1);
    tree.tick(0.1);
    expect(s.frame).toBe(2);
    tree.tick(0.1);
    expect(s.frame).toBe(1);
  });

  it("doesn't animate in the editor", async () => {
    const s = await make({ autoplay: true, animation: "run" });
    const tree = new SceneTree(s, { mode: "edit" });
    tree.start();
    tree.tick(0.5);
    expect(s.frame).toBe(1);
    expect(s.playing).toBe(false);
  });

  it("play(name) switches, non-looping stops on the last frame and says so", async () => {
    const s = await make();
    const tree = new SceneTree(s, { mode: "play" });
    tree.start();
    const done: string[] = [];
    s.animationFinished.connect((n) => done.push(n));
    s.play("jump");
    expect(s.frame).toBe(3);
    tree.tick(0.1);
    expect(s.frame).toBe(2);
    tree.tick(0.1);
    tree.tick(0.1);
    expect(s.frame).toBe(2);
    expect(s.playing).toBe(false);
    expect(done).toEqual(["jump"]);
  });

  it("playing the same animation again doesn't restart it", async () => {
    const s = await make();
    const tree = new SceneTree(s, { mode: "play" });
    s.play("run");
    tree.tick(0.1);
    s.play("run");
    expect(s.frame).toBe(2);
  });

  it("speedScale makes it faster", async () => {
    const s = await make();
    const tree = new SceneTree(s, { mode: "play" });
    s.speedScale = 2;
    s.play("run");
    tree.tick(0.05);
    expect(s.frame).toBe(2);
  });

  it("unknown animation warns once and keeps the current frame", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const s = await make();
    s.play("run");
    s.play("fly");
    s.play("fly");
    expect(s.animation).toBe("run");
    expect(s.frame).toBe(1);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it("serializes the sheet path and settings, not the generated frame grid", async () => {
    const s = await make({ animation: "run", autoplay: true });
    const json = serializeScene(s);
    expect(json.root.props).toMatchObject({ spriteFrames: "assets/hero.sprite.json", animation: "run", autoplay: true, speedScale: 1 });
    expect(json.root.props.texture).toBeUndefined();
    const back = deserializeScene(json) as AnimatedSprite2D;
    await back.loaded;
    expect(back.animation).toBe("run");
    expect(back.frame).toBe(1);
  });

  it("playing a finished one-shot again restarts it", async () => {
    const s = await make({ animation: "jump" });
    s.play("jump");
    s._engineProcess(0.1);
    s._engineProcess(0.1); // finished on frame 2
    expect(s.isPlaying()).toBe(false);
    s.play("jump");
    expect(s.frame).toBe(3);
    expect(s.isPlaying()).toBe(true);
  });
});
