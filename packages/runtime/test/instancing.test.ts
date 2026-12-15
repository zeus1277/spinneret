import { describe, it, expect, vi } from "vitest";
import {
  Node,
  Node3D,
  MeshInstance3D,
  serializeScene,
  deserializeScene,
  loadSceneBundle,
  collectInstancePaths,
  type SceneJSON,
} from "../src/index";

const vec = (x = 0, y = 0, z = 0) => [x, y, z];

const tree: SceneJSON = {
  version: 1,
  root: {
    type: "Node3D",
    name: "Tree",
    props: { position: vec(), rotation: vec(), scale: vec(1, 1, 1) },
    children: [
      {
        type: "MeshInstance3D",
        name: "Trunk",
        props: { position: vec(0, 1, 0), color: "#664422" },
        children: [],
      },
    ],
  },
};

const level: SceneJSON = {
  version: 1,
  root: {
    type: "Node3D",
    name: "Level",
    props: {},
    children: [
      { type: "Node3D", name: "Oak", instance: "scenes/tree.scene.json", props: { position: vec(5, 0, 0) }, children: [] },
    ],
  },
};

const scenes = { "scenes/tree.scene.json": tree };

describe("scene instancing", () => {
  it("instance builds prefab children marked with owner", () => {
    const root = deserializeScene(level, { scenes });
    const oak = root.getNode("Oak")!;
    expect(oak.instance).toBe("scenes/tree.scene.json");
    expect(oak.owner).toBeUndefined();
    const trunk = oak.getNode("Trunk") as MeshInstance3D;
    expect(trunk).toBeInstanceOf(MeshInstance3D);
    expect(trunk.owner).toBe(oak);
    expect(trunk.color).toBe("#664422");
  });

  it("instance root props override prefab root props", () => {
    const oak = deserializeScene(level, { scenes }).getNode("Oak") as Node3D;
    expect(oak.name).toBe("Oak");
    expect(oak.position.toArray()).toEqual([5, 0, 0]);
  });

  it("serialize writes reference only", () => {
    const json = serializeScene(deserializeScene(level, { scenes }));
    const oak = json.root.children[0];
    expect(oak.instance).toBe("scenes/tree.scene.json");
    expect(oak.children).toEqual([]);
    expect(oak.props.position).toEqual([5, 0, 0]);
  });

  it("round-trip keeps extra children added under an instance", () => {
    const root = deserializeScene(level, { scenes });
    const extra = new Node();
    extra.name = "Bird";
    root.getNode("Oak")!.addChild(extra);
    const json = serializeScene(root);
    expect(json.root.children[0].children.map((c) => c.name)).toEqual(["Bird"]);
    const back = deserializeScene(json, { scenes });
    expect(back.getNode("Oak/Bird")).not.toBeNull();
    expect(back.getNode("Oak/Trunk")).not.toBeNull();
  });

  it("missing prefab → plain Node keeping instance path, warns", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const root = deserializeScene(level, { scenes: {} });
    const oak = root.getNode("Oak")!;
    expect(oak.constructor).toBe(Node);
    expect(oak.instance).toBe("scenes/tree.scene.json");
    expect(serializeScene(root).root.children[0].instance).toBe("scenes/tree.scene.json");
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it("loadSceneBundle collects nested prefabs", async () => {
    const forest: SceneJSON = {
      version: 1,
      root: { type: "Node3D", name: "Forest", props: {}, children: [{ type: "Node3D", name: "T", instance: "scenes/tree.scene.json", props: {}, children: [] }] },
    };
    const world: SceneJSON = {
      version: 1,
      root: { type: "Node3D", name: "World", props: {}, children: [{ type: "Node3D", name: "F", instance: "scenes/forest.scene.json", props: {}, children: [] }] },
    };
    const files: Record<string, SceneJSON> = {
      "scenes/world.scene.json": world,
      "scenes/forest.scene.json": forest,
      "scenes/tree.scene.json": tree,
    };
    expect(collectInstancePaths(world)).toEqual(["scenes/forest.scene.json"]);
    const bundle = await loadSceneBundle("scenes/world.scene.json", async (p) => files[p] ?? null);
    expect(Object.keys(bundle.scenes).sort()).toEqual(["scenes/forest.scene.json", "scenes/tree.scene.json"]);
    const root = deserializeScene(bundle.scene, { scenes: bundle.scenes });
    expect(root.getNode("F/T/Trunk")).not.toBeNull();
  });

  it('direct and indirect cycles throw "instances itself"', async () => {
    const self: SceneJSON = {
      version: 1,
      root: { type: "Node", name: "A", props: {}, children: [{ type: "Node", name: "x", instance: "a.scene.json", props: {}, children: [] }] },
    };
    await expect(loadSceneBundle("a.scene.json", async () => self)).rejects.toThrow("instances itself");

    const a: SceneJSON = { version: 1, root: { type: "Node", name: "A", props: {}, children: [{ type: "Node", name: "b", instance: "b.scene.json", props: {}, children: [] }] } };
    const b: SceneJSON = { version: 1, root: { type: "Node", name: "B", props: {}, children: [{ type: "Node", name: "a", instance: "a.scene.json", props: {}, children: [] }] } };
    const files: Record<string, SceneJSON> = { "a.scene.json": a, "b.scene.json": b };
    await expect(loadSceneBundle("a.scene.json", async (p) => files[p])).rejects.toThrow("instances itself");
    // deserialize also refuses to recurse forever
    expect(() => deserializeScene(a, { scenes: files })).toThrow("instances itself");
  });
});
