import { describe, it, expect, vi } from "vitest";
import { AnimationPlayer, Node2D, Sprite2D, serializeScene } from "@engine/runtime";
import { createEditorStore } from "../src/state/editorStore";
import { createAnimEdit } from "../src/anim/animEdit";

function setup() {
  const root = new Node2D();
  root.name = "Root";
  const hero = new Sprite2D();
  hero.name = "Hero";
  hero.position.set(5, 5);
  const player = new AnimationPlayer();
  player.name = "AnimationPlayer";
  player.animations = {
    bob: { length: 1, loop: true, tracks: [{ path: "Hero", prop: "position", keys: [{ t: 0, v: [0, 0] }, { t: 1, v: [0, -10] }] }] },
    other: { length: 2, loop: false, tracks: [] },
  };
  root.addChild(hero);
  root.addChild(player);
  const store = createEditorStore(root);
  const edit = createAnimEdit(store);
  return { root, hero, player, store, edit };
}

describe("animation editing session", () => {
  it("opening picks the first animation; seeking previews the pose", () => {
    const { hero, player, edit } = setup();
    edit.open(player);
    expect(edit.getState().anim).toBe("bob");
    edit.seek(0.5);
    expect(hero.position.toArray()).toEqual([0, -5]);
    expect(edit.getState().time).toBe(0.5);
  });

  it("closing puts the scene back how it was", () => {
    const { hero, player, edit } = setup();
    edit.open(player);
    edit.seek(0.5);
    edit.close();
    expect(hero.position.toArray()).toEqual([5, 5]);
    expect(edit.getState().player).toBeNull();
  });

  it("saving while previewing saves the real values and keeps the preview", () => {
    const { root, hero, player, edit } = setup();
    edit.open(player);
    edit.seek(0.5);
    const json = edit.restoreForSave(() => serializeScene(root));
    expect(json.root.children[0].props.position).toEqual([5, 5]);
    expect(hero.position.toArray()).toEqual([0, -5]);
  });

  it("seek clamps to the animation length; switching animations re-previews", () => {
    const { player, edit } = setup();
    edit.open(player);
    edit.seek(7);
    expect(edit.getState().time).toBe(1);
    edit.setAnim("other");
    expect(edit.getState().anim).toBe("other");
  });

  it("notifies listeners", () => {
    const { player, edit } = setup();
    const fn = vi.fn();
    edit.subscribe(fn);
    edit.open(player);
    edit.seek(0.25);
    expect(fn).toHaveBeenCalled();
  });

  it("closes by itself when the scene is replaced", () => {
    const { hero, player, store, edit } = setup();
    edit.open(player);
    edit.seek(0.5);
    store.setRoot(new Node2D());
    expect(edit.getState().player).toBeNull();
    expect(hero.position.toArray()).toEqual([5, 5]);
  });
});
