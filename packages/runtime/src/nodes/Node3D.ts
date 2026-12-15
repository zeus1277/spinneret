import * as THREE from "three";
import { Node, type PropDef } from "../Node";

/** A node with a position, rotation and scale in 3D space. Wraps a three.js Object3D. */
export class Node3D extends Node {
  static override readonly typeName: string = "Node3D";
  static override props: PropDef[] = [
    { name: "position", kind: "vector3" },
    { name: "rotation", kind: "vector3" },
    { name: "scale", kind: "vector3" },
  ];

  readonly object3d: THREE.Object3D;

  constructor(object3d: THREE.Object3D = new THREE.Object3D()) {
    super();
    this.object3d = object3d;
    this.object3d.userData.node = this;
  }

  get position(): THREE.Vector3 {
    return this.object3d.position;
  }
  get rotation(): THREE.Euler {
    return this.object3d.rotation;
  }
  get scale(): THREE.Vector3 {
    return this.object3d.scale;
  }

  /** Hook this node's object under the nearest Node3D ancestor's object. */
  override attachTree(): void {
    let p = this.parent;
    while (p && !(p instanceof Node3D)) p = p.parent;
    if (p) p.object3d.add(this.object3d);
    else this.object3d.removeFromParent();
  }

  override detachTree(): void {
    this.object3d.removeFromParent();
  }
}
