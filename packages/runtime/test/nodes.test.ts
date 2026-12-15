import { describe, it, expect } from "vitest";
import * as THREE from "three";
import {
  Node,
  Node3D,
  MeshInstance3D,
  Camera3D,
  createNode,
  listNodeTypes,
  getNodeType,
} from "../src/index";

describe("3D nodes", () => {
  it("Node3D child's object3d parent is the parent's object3d", () => {
    const a = new Node3D();
    const b = new Node3D();
    a.addChild(b);
    expect(b.object3d.parent).toBe(a.object3d);
    a.removeChild(b);
    expect(b.object3d.parent).toBeNull();
  });

  it("Node3D under a plain Node attaches to the nearest Node3D ancestor", () => {
    const top = new Node3D();
    const group = new Node();
    const leaf = new Node3D();
    top.addChild(group);
    group.addChild(leaf);
    expect(leaf.object3d.parent).toBe(top.object3d);
  });

  it("position/rotation/scale are the object3d's own", () => {
    const n = new Node3D();
    n.position.set(1, 2, 3);
    expect(n.object3d.position.toArray()).toEqual([1, 2, 3]);
    expect(n.rotation).toBe(n.object3d.rotation);
    expect(n.scale).toBe(n.object3d.scale);
  });

  it("setting mesh.kind rebuilds geometry", () => {
    const m = new MeshInstance3D();
    expect(m.meshObject.geometry).toBeInstanceOf(THREE.BoxGeometry);
    m.mesh = { kind: "sphere", size: 1 };
    expect(m.meshObject.geometry).toBeInstanceOf(THREE.SphereGeometry);
  });

  it("color sets the material color and defaults to #cccccc", () => {
    const m = new MeshInstance3D();
    expect(m.color).toBe("#cccccc");
    m.color = "#ff0000";
    expect((m.meshObject.material as THREE.MeshStandardMaterial).color.getHexString()).toBe("ff0000");
  });

  it("Camera3D defaults: fov 75, current false", () => {
    const c = new Camera3D();
    expect(c.fov).toBe(75);
    expect(c.current).toBe(false);
  });
});

describe("node type registry", () => {
  it('createNode("MeshInstance3D") returns a MeshInstance3D', () => {
    expect(createNode("MeshInstance3D")).toBeInstanceOf(MeshInstance3D);
  });

  it('createNode("Nope") returns a Node', () => {
    const n = createNode("Nope");
    expect(n.constructor).toBe(Node);
  });

  it("lists built-in types", () => {
    expect(listNodeTypes()).toEqual(
      expect.arrayContaining(["Node", "Node3D", "MeshInstance3D", "Camera3D", "DirectionalLight3D", "OmniLight3D"]),
    );
  });

  it("every registered type exposes props", () => {
    for (const t of listNodeTypes()) {
      expect(Array.isArray(getNodeType(t)!.props)).toBe(true);
    }
    const names = MeshInstance3D.props.map((p) => p.name);
    expect(names).toEqual(expect.arrayContaining(["position", "rotation", "scale", "mesh", "color"]));
  });
});
