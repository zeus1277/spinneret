import { describe, it, expect } from "vitest";
import { AnimationPlayer, Node2D, Sprite2D, type AnimationLibrary } from "@engine/runtime";
import {
  addAnimation,
  renameAnimation,
  removeAnimation,
  setAnimMeta,
  insertKey,
  moveKey,
  removeKey,
  setKey,
  removeTrack,
  trackPath,
} from "../src/anim/ops";

const lib = (): AnimationLibrary => ({
  bob: { length: 1, loop: true, tracks: [{ path: "Hero", prop: "position", keys: [{ t: 0, v: [0, 0] }, { t: 1, v: [0, -4] }] }] },
});

describe("animation ops", () => {
  it("adds animations with unique names, without touching the input", () => {
    const a = lib();
    const b = addAnimation(a, "bob");
    expect(Object.keys(b)).toEqual(["bob", "bob 2"]);
    expect(b["bob 2"]).toEqual({ length: 1, loop: false, tracks: [] });
    expect(Object.keys(a)).toEqual(["bob"]);
  });

  it("renames (keeping order), removes, and edits length/loop", () => {
    let l = addAnimation(lib(), "spin");
    l = renameAnimation(l, "bob", "float");
    expect(Object.keys(l)).toEqual(["float", "spin"]);
    expect(renameAnimation(l, "float", "spin")).toBe(l); // name taken → unchanged
    l = setAnimMeta(l, "float", { length: 2, loop: false });
    expect(l.float.length).toBe(2);
    expect(l.float.loop).toBe(false);
    expect(Object.keys(removeAnimation(l, "spin"))).toEqual(["float"]);
  });

  it("insertKey creates the track, keeps keys sorted and replaces a key at the same time", () => {
    const a = lib();
    let l = insertKey(a, "bob", "Hero", "modulate", 0.5, "#ff0000");
    expect(l.bob.tracks[1]).toEqual({ path: "Hero", prop: "modulate", keys: [{ t: 0.5, v: "#ff0000" }] });
    l = insertKey(l, "bob", "Hero", "position", 0.5, [0, -2]);
    expect(l.bob.tracks[0].keys.map((k) => k.t)).toEqual([0, 0.5, 1]);
    l = insertKey(l, "bob", "Hero", "position", 0.50004, [0, -3]);
    expect(l.bob.tracks[0].keys).toHaveLength(3);
    expect(l.bob.tracks[0].keys[1].v).toEqual([0, -3]);
    expect(a.bob.tracks).toHaveLength(1);
  });

  it("moves keys (re-sorting, clamped to the length) and edits/removes them", () => {
    let l = moveKey(lib(), "bob", 0, 0, 3);
    expect(l.bob.tracks[0].keys.map((k) => k.t)).toEqual([1, 1]);
    l = moveKey(lib(), "bob", 0, 1, 0.25);
    expect(l.bob.tracks[0].keys.map((k) => k.v)).toEqual([[0, 0], [0, -4]]);
    expect(l.bob.tracks[0].keys.map((k) => k.t)).toEqual([0, 0.25]);
    l = setKey(l, "bob", 0, 0, { ease: "inOut", v: [1, 1] });
    expect(l.bob.tracks[0].keys[0]).toEqual({ t: 0, v: [1, 1], ease: "inOut" });
    l = removeKey(l, "bob", 0, 0);
    expect(l.bob.tracks[0].keys).toHaveLength(1);
    expect(removeTrack(l, "bob", 0).bob.tracks).toHaveLength(0);
  });

  it("trackPath is relative to the player's parent", () => {
    const root = new Node2D();
    root.name = "Level";
    const hero = new Node2D();
    hero.name = "Hero";
    const sprite = new Sprite2D();
    sprite.name = "Sprite";
    const player = new AnimationPlayer();
    root.addChild(hero);
    hero.addChild(sprite);
    hero.addChild(player);
    expect(trackPath(player, sprite)).toBe("Sprite");
    expect(trackPath(player, hero)).toBe(".");
    expect(trackPath(player, root)).toBe("..");
    const coin = new Node2D();
    coin.name = "Coin";
    root.addChild(coin);
    expect(trackPath(player, coin)).toBe("../Coin");
  });
});

import { addSoundKey, isSoundFile } from "../src/anim/ops";

describe("sound keys", () => {
  const lib = { walk: { length: 1, loop: true, tracks: [{ path: "Sprite", prop: "frame", keys: [{ t: 0, v: 0 }] }] } };

  it("dropping a sound makes a Sounds track, and later drops add keys to it in time order", () => {
    const a = addSoundKey(lib, "walk", 0.5, "assets/step.wav");
    expect(a.walk.tracks[1]).toEqual({ path: ".", prop: "@sound", keys: [{ t: 0.5, v: "assets/step.wav" }] });
    const b = addSoundKey(a, "walk", 0.25, "assets/step2.wav");
    expect(b.walk.tracks).toHaveLength(2);
    expect(b.walk.tracks[1].keys.map((k) => k.t)).toEqual([0.25, 0.5]);
    expect(lib.walk.tracks).toHaveLength(1); // not changed in place
  });

  it("a drop at the same time replaces that key's sound", () => {
    const a = addSoundKey(addSoundKey(lib, "walk", 0.5, "a.wav"), "walk", 0.5, "b.wav");
    expect(a.walk.tracks[1].keys).toEqual([{ t: 0.5, v: "b.wav" }]);
  });

  it("knows sound files", () => {
    expect(["a.wav", "b.MP3", "c.ogg"].map(isSoundFile)).toEqual([true, true, true]);
    expect(isSoundFile("d.png")).toBe(false);
  });
});
