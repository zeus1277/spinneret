import { describe, it, expect, vi } from "vitest";
import {
  AnimationPlayer,
  Node2D,
  Sprite2D,
  SceneTree,
  sampleTrack,
  lerpValue,
  serializeScene,
  deserializeScene,
  type Track,
} from "../src/index";

const track = (keys: Track["keys"]): Track => ({ path: "Hero", prop: "x", keys });

describe("sampling", () => {
  it("interpolates numbers, vectors and colors", () => {
    expect(sampleTrack(track([{ t: 0, v: 0 }, { t: 1, v: 10 }]), 0.5)).toBe(5);
    expect(sampleTrack(track([{ t: 0, v: [0, 0] }, { t: 1, v: [10, 20] }]), 0.5)).toEqual([5, 10]);
    expect(lerpValue("#000000", "#ffffff", 0.5)).toBe("#808080");
  });

  it("clamps before the first and after the last key", () => {
    const tr = track([{ t: 0.2, v: 1 }, { t: 0.8, v: 3 }]);
    expect(sampleTrack(tr, 0)).toBe(1);
    expect(sampleTrack(tr, 5)).toBe(3);
  });

  it("step holds, ease-in starts slow, non-numbers step", () => {
    expect(sampleTrack(track([{ t: 0, v: 0, ease: "step" }, { t: 1, v: 10 }]), 0.9)).toBe(0);
    const eased = sampleTrack(track([{ t: 0, v: 0, ease: "in" }, { t: 1, v: 10 }]), 0.5) as number;
    expect(eased).toBeLessThan(5);
    expect(eased).toBeGreaterThan(0);
    expect(sampleTrack(track([{ t: 0, v: false }, { t: 1, v: true }]), 0.99)).toBe(false);
    expect(sampleTrack(track([{ t: 0, v: "a" }, { t: 1, v: "b" }]), 1)).toBe("b");
  });

  it("handles keys at the same time and empty tracks", () => {
    expect(sampleTrack(track([{ t: 0.5, v: 1 }, { t: 0.5, v: 2 }]), 0.5)).toBe(2);
    expect(sampleTrack(track([]), 0.5)).toBeUndefined();
    expect(Number.isNaN(sampleTrack(track([{ t: 0, v: 1 }, { t: 0, v: 4 }]), 0) as number)).toBe(false);
  });
});

function scene(opts: { loop?: boolean; autoplay?: string; speed?: number } = {}) {
  const root = new Node2D();
  root.name = "Root";
  const hero = new Sprite2D();
  hero.name = "Hero";
  const player = new AnimationPlayer();
  player.name = "AnimationPlayer";
  root.addChild(hero);
  root.addChild(player);
  player.animations = {
    bob: {
      length: 1,
      loop: opts.loop ?? false,
      tracks: [{ path: "Hero", prop: "position", keys: [{ t: 0, v: [0, 0] }, { t: 1, v: [0, -10] }] }],
    },
  };
  if (opts.autoplay) player.autoplay = opts.autoplay;
  if (opts.speed) player.speedScale = opts.speed;
  const tree = new SceneTree(root, { mode: "play" });
  return { root, hero, player, tree };
}

describe("AnimationPlayer", () => {
  it("plays a track on a sibling node", () => {
    const { hero, player, tree } = scene();
    tree.start();
    player.play("bob");
    tree.tick(0.5);
    expect(hero.position.y).toBeCloseTo(-5);
    expect(player.currentAnimation).toBe("bob");
    expect(player.isPlaying()).toBe(true);
  });

  it("loops", () => {
    const { hero, player, tree } = scene({ loop: true });
    tree.start();
    player.play("bob");
    tree.tick(0.75);
    tree.tick(0.5); // 1.25 → 0.25
    expect(hero.position.y).toBeCloseTo(-2.5);
    expect(player.isPlaying()).toBe(true);
  });

  it("stops at the end and says so once", () => {
    const { hero, player, tree } = scene();
    const done = vi.fn();
    player.animationFinished.connect(done);
    tree.start();
    player.play("bob");
    tree.tick(0.8);
    tree.tick(0.8);
    tree.tick(0.8);
    expect(hero.position.y).toBeCloseTo(-10);
    expect(player.isPlaying()).toBe(false);
    expect(done).toHaveBeenCalledTimes(1);
    expect(done).toHaveBeenCalledWith("bob");
  });

  it("autoplays and respects speedScale", () => {
    const { hero, tree } = scene({ autoplay: "bob", speed: 2 });
    tree.start();
    tree.tick(0.25);
    expect(hero.position.y).toBeCloseTo(-5);
  });

  it("skips tracks whose node is gone", () => {
    const { root, hero, player, tree } = scene();
    root.removeChild(hero);
    tree.start();
    player.play("bob");
    expect(() => tree.tick(0.5)).not.toThrow();
  });

  it("seek(t) applies the pose; stop(true) goes back to the start", () => {
    const { hero, player } = scene();
    player.play("bob");
    player.seek(0.5, true);
    expect(hero.position.y).toBeCloseTo(-5);
    player.stop(true);
    expect(hero.position.y).toBeCloseTo(0);
    expect(player.isPlaying()).toBe(false);
  });

  it("saves and loads its animations", () => {
    const { root } = scene({ autoplay: "bob" });
    const copy = deserializeScene(serializeScene(root));
    const p = copy.children.find((c) => c instanceof AnimationPlayer) as AnimationPlayer;
    expect(p.animationNames()).toEqual(["bob"]);
    expect(p.autoplay).toBe("bob");
    expect(p.animations.bob.tracks[0].keys[1].v).toEqual([0, -10]);
  });
});
