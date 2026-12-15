import { describe, it, expect, vi, afterEach } from "vitest";
import { Node3D, MeshInstance3D } from "@engine/runtime";
import { createEditorStore } from "../src/state/editorStore";

function setup() {
  const root = new Node3D();
  root.name = "Main";
  return { root, store: createEditorStore(root) };
}

afterEach(() => vi.useRealTimers());

describe("undo/redo", () => {
  it("undo addNode removes it, redo re-adds same node", () => {
    const { root, store } = setup();
    const a = store.addNode("Node3D");
    expect(store.getState().canUndo).toBe(true);
    store.undo();
    expect(root.children).toEqual([]);
    expect(store.getState().canRedo).toBe(true);
    store.redo();
    expect(root.children).toEqual([a]);
  });

  it("undo deleteNode restores at same index with same parent", () => {
    const { root, store } = setup();
    const a = store.addNode("Node3D", root);
    const b = store.addNode("Node3D", root);
    const c = store.addNode("Node3D", root);
    store.select(b);
    store.deleteNode(b);
    expect(store.getState().selected).toBeNull();
    store.undo();
    expect(root.children).toEqual([a, b, c]);
    expect(b.parent).toBe(root);
    store.redo();
    expect(root.children).toEqual([a, c]);
  });

  it("undo setProp restores old value", () => {
    const { store } = setup();
    const m = store.addNode("MeshInstance3D") as MeshInstance3D;
    store.setProp(m, "color", "#ff0000");
    store.undo();
    expect(m.color).toBe("#cccccc");
    store.redo();
    expect(m.color).toBe("#ff0000");
  });

  it("rapid setProp on same prop merges into one step", () => {
    vi.useFakeTimers();
    const { store } = setup();
    const m = store.addNode("MeshInstance3D") as MeshInstance3D;
    store.setProp(m, "position", [1, 0, 0]);
    vi.advanceTimersByTime(100);
    store.setProp(m, "position", [1.5, 0, 0]);
    store.undo();
    expect(m.position.toArray()).toEqual([0, 0, 0]);
    vi.advanceTimersByTime(1000);
    store.setProp(m, "position", [2, 0, 0]);
    store.setProp(m, "color", "#00ff00");
    store.undo();
    expect(m.position.x).toBe(2);
  });

  it("new action after undo clears redo", () => {
    const { store } = setup();
    store.addNode("Node3D");
    store.undo();
    store.addNode("Node3D");
    expect(store.getState().canRedo).toBe(false);
  });

  it("gizmo begin/end records one step", () => {
    const { store } = setup();
    const m = store.addNode("MeshInstance3D") as MeshInstance3D;
    store.beginEdit(m);
    m.position.set(3, 0, 0);
    m.rotation.y = 1;
    store.touched();
    store.endEdit(m);
    store.undo();
    expect(m.position.toArray()).toEqual([0, 0, 0]);
    expect(m.rotation.y).toBe(0);
    store.redo();
    expect(m.position.x).toBe(3);
    expect(m.rotation.y).toBe(1);
  });

  it("rename is undoable", () => {
    const { store } = setup();
    const a = store.addNode("Node3D");
    store.rename(a, "Thing");
    store.undo();
    expect(a.name).toBe("Node3D");
  });

  it("setRoot clears history", () => {
    const { store } = setup();
    store.addNode("Node3D");
    store.setRoot(new Node3D());
    expect(store.getState().canUndo).toBe(false);
  });

  it("history capped at 200", () => {
    const { store } = setup();
    for (let i = 0; i < 250; i++) store.addNode("Node3D");
    let n = 0;
    while (store.getState().canUndo) {
      store.undo();
      n++;
    }
    expect(n).toBe(200);
  });
});
