import * as THREE from "three";
import { Camera3D, CollisionShape3D, DirectionalLight3D, OmniLight3D, type Node, type Shape } from "@engine/runtime";

const SHAPE_COLOR = "#4fe3d4";

function shapeGeometry(s: Shape): THREE.BufferGeometry {
  const [x, y, z] = s.size;
  if (s.kind === "sphere") return new THREE.SphereGeometry(x / 2, 16, 10);
  if (s.kind === "capsule") return new THREE.CapsuleGeometry(x / 2, Math.max(0, y - x), 6, 12);
  return new THREE.BoxGeometry(x, y, z);
}

const shapeKey = (s: Shape) => `${s.kind}:${s.size.join(",")}`;

/**
 * Small clickable markers for nodes you can't otherwise see in the viewport
 * (cameras, lights). Editor-only: they never appear in Play or exported games.
 */
export class EditorIcons {
  readonly group = new THREE.Group();
  private icons = new Map<Node, THREE.Object3D>();
  private shapeKeys = new Map<Node, string>();

  private make(node: Node): THREE.Object3D | null {
    let obj: THREE.Object3D;
    if (node instanceof CollisionShape3D) {
      obj = new THREE.Mesh(
        shapeGeometry(node.shape),
        new THREE.MeshBasicMaterial({ color: SHAPE_COLOR, wireframe: true, transparent: true, opacity: 0.6 }),
      );
    } else if (node instanceof Camera3D) {
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(0.18, 0.3, 4, 1, true).rotateX(Math.PI / 2).rotateZ(Math.PI / 4),
        new THREE.MeshBasicMaterial({ color: "#9cc4ff", wireframe: true }),
      );
      cone.position.z = -0.15;
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.16, 0.16),
        new THREE.MeshBasicMaterial({ color: "#9cc4ff", wireframe: true }),
      );
      body.position.z = 0.08;
      obj = new THREE.Group().add(cone, body);
    } else if (node instanceof DirectionalLight3D || node instanceof OmniLight3D) {
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8), new THREE.MeshBasicMaterial({ color: "#ffd65c" }));
      obj = new THREE.Group().add(bulb);
      if (node instanceof DirectionalLight3D) {
        const ray = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -0.8)]),
          new THREE.LineBasicMaterial({ color: "#ffd65c" }),
        );
        obj.add(ray);
      }
    } else {
      return null;
    }
    obj.traverse((o) => (o.userData.node = node));
    return obj;
  }

  /** Add/move/remove icons to match the current scene. Call every frame. */
  update(root: Node) {
    const seen = new Set<Node>();
    const visit = (n: Node) => {
      if (n instanceof Camera3D || n instanceof DirectionalLight3D || n instanceof OmniLight3D || n instanceof CollisionShape3D) {
        seen.add(n);
        let icon = this.icons.get(n);
        // Rebuild a shape outline when its size or kind changes.
        if (icon && n instanceof CollisionShape3D && this.shapeKeys.get(n) !== shapeKey(n.shape)) {
          this.group.remove(icon);
          icon = undefined;
        }
        if (n instanceof CollisionShape3D) this.shapeKeys.set(n, shapeKey(n.shape));
        if (!icon) {
          icon = this.make(n)!;
          this.icons.set(n, icon);
          this.group.add(icon);
        }
        n.object3d.updateWorldMatrix(true, false);
        // Shapes follow the node's scale (physics uses it too); icons keep a fixed size.
        n.object3d.matrixWorld.decompose(icon.position, icon.quaternion, n instanceof CollisionShape3D ? icon.scale : new THREE.Vector3());
      }
      for (const c of n.children) visit(c);
    };
    visit(root);
    for (const [node, icon] of this.icons) {
      if (!seen.has(node)) {
        this.group.remove(icon);
        this.icons.delete(node);
        this.shapeKeys.delete(node);
      }
    }
  }
}
