import { describe, it, expect } from "vitest";
import { Node3D, MeshInstance3D } from "@engine/runtime";
import { createEditorStore } from "../src/state/editorStore";

function setup() {
  const root = new Node3D();
  root.name = "Main";
  return { root, store: createEditorStore(root) };
}

describe("editor store", () => {
  it("addNode adds under selected node or root", () => {
    const { root, store } = setup();
    const a = store.addNode("Node3D");
    expect(a.parent).toBe(root);
    store.select(a);
    const b = store.addNode("MeshInstance3D");
    expect(b.parent).toBe(a);
    expect(b).toBeInstanceOf(MeshInstance3D);
    const c = store.addNode("Node3D", root);
    expect(c.parent).toBe(root);
  });

  it("addNode selects the new node and names it after its type", () => {
    const { store } = setup();
    const a = store.addNode("MeshInstance3D");
    expect(a.name).toBe("MeshInstance3D");
    expect(store.getState().selected).toBe(a);
  });

  it("deleteNode of selected clears selection", () => {
    const { root, store } = setup();
    const a = store.addNode("Node3D");
    store.select(a);
    store.deleteNode(a);
    expect(store.getState().selected).toBeNull();
    expect(root.children).toEqual([]);
  });

  it("deleteNode of an ancestor of the selection clears selection", () => {
    const { store } = setup();
    const a = store.addNode("Node3D");
    const b = store.addNode("Node3D", a);
    store.select(b);
    store.deleteNode(a);
    expect(store.getState().selected).toBeNull();
  });

  it("cannot delete the scene root", () => {
    const { root, store } = setup();
    store.deleteNode(root);
    expect(store.getState().root).toBe(root);
  });

  it("setProp updates node and marks dirty", () => {
    const { store } = setup();
    const m = store.addNode("MeshInstance3D") as MeshInstance3D;
    store.markSaved();
    expect(store.getState().dirty).toBe(false);
    store.setProp(m, "position", [1, 2, 3]);
    expect(m.position.toArray()).toEqual([1, 2, 3]);
    store.setProp(m, "color", "#123456");
    expect(m.color).toBe("#123456");
    expect(store.getState().dirty).toBe(true);
  });

  it("subscribe fires on change", () => {
    const { store } = setup();
    let n = 0;
    const off = store.subscribe(() => n++);
    store.addNode("Node3D");
    expect(n).toBeGreaterThan(0);
    off();
    const before = n;
    store.addNode("Node3D");
    expect(n).toBe(before);
  });
});
