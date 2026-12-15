import { describe, it, expect } from "vitest";
import { Node3D, MeshInstance3D, type SceneJSON } from "@engine/runtime";
import { createEditorStore } from "../src/state/editorStore";

const crate: SceneJSON = {
  version: 1,
  root: {
    type: "Node3D",
    name: "Crate",
    props: { position: [0, 0, 0] },
    children: [{ type: "MeshInstance3D", name: "Box", props: { color: "#aa7744" }, children: [] }],
  },
};
const scenes = { "scenes/crate.scene.json": crate };

function setup() {
  const root = new Node3D();
  root.name = "Main";
  return { root, store: createEditorStore(root) };
}

describe("prefabs in the editor", () => {
  it("addInstance adds prefab under selection", () => {
    const { root, store } = setup();
    const holder = store.addNode("Node3D");
    store.select(holder);
    const inst = store.addInstance("scenes/crate.scene.json", scenes);
    expect(inst.parent).toBe(holder);
    expect(inst.name).toBe("Crate");
    expect(inst.instance).toBe("scenes/crate.scene.json");
    expect((inst.getNode("Box") as MeshInstance3D).color).toBe("#aa7744");
    expect(store.getState().selected).toBe(inst);
    expect(root.getNode("Node3D/Crate")).toBe(inst);
  });

  it("undo addInstance removes it", () => {
    const { root, store } = setup();
    store.addInstance("scenes/crate.scene.json", scenes, root);
    store.undo();
    expect(root.children).toEqual([]);
  });

  it("branchToScene zeroes root position and keeps children", () => {
    const { store } = setup();
    const group = store.addNode("Node3D") as Node3D;
    group.position.set(4, 0, 2);
    store.addNode("MeshInstance3D", group);
    const json = store.branchToScene(group);
    expect(json.root.props.position).toEqual([0, 0, 0]);
    expect(json.root.children.map((c) => c.type)).toEqual(["MeshInstance3D"]);
    expect(group.position.x).toBe(4);
  });

  it("replaceWithInstance swaps branch for instance at same index", () => {
    const { root, store } = setup();
    const a = store.addNode("Node3D", root);
    const group = store.addNode("Node3D", root) as Node3D;
    const c = store.addNode("Node3D", root);
    group.name = "Crate";
    group.position.set(4, 0, 2);
    const inst = store.replaceWithInstance(group, "scenes/crate.scene.json", scenes) as Node3D;
    expect(root.children).toEqual([a, inst, c]);
    expect(inst.position.toArray()).toEqual([4, 0, 2]);
    store.undo();
    expect(root.children).toEqual([a, group, c]);
  });

  it("deleteNode refuses owned nodes", () => {
    const { root, store } = setup();
    const inst = store.addInstance("scenes/crate.scene.json", scenes, root);
    const box = inst.getNode("Box")!;
    store.deleteNode(box);
    expect(box.parent).toBe(inst);
    store.deleteNode(inst);
    expect(inst.parent).toBeNull();
  });
});

describe("viewport picking inside prefabs", () => {
  it("clicking a part of a prefab picks the prefab copy, not the hidden part", async () => {
    const { pickTarget } = await import("../src/state/editorStore");
    const root = new Node3D();
    const store = createEditorStore(root);
    const inst = store.addInstance("scenes/crate.scene.json", scenes, root);
    expect(pickTarget(inst.getNode("Box")!)).toBe(inst);
    expect(pickTarget(inst)).toBe(inst);
  });
});
