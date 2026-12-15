import type { PropDef } from "../Node";
import { Node3D } from "./Node3D";

export type ShapeKind = "box" | "sphere" | "capsule";
/**
 * box: size = full width/height/depth.
 * sphere: diameter = size[0].
 * capsule: diameter = size[0], total height = size[1].
 */
export type Shape = { kind: ShapeKind; size: [number, number, number] };

/** Gives its parent StaticBody3D / RigidBody3D a solid shape to collide with. */
export class CollisionShape3D extends Node3D {
  static override readonly typeName: string = "CollisionShape3D";
  static override props: PropDef[] = [
    ...Node3D.props,
    { name: "shape", kind: "shape", options: ["box", "sphere", "capsule"] },
  ];

  private _shape: Shape = { kind: "box", size: [1, 1, 1] };

  get shape(): Shape {
    return { kind: this._shape.kind, size: [...this._shape.size] as Shape["size"] };
  }
  set shape(s: Shape) {
    this._shape = { kind: s.kind, size: [...s.size] as Shape["size"] };
  }
}
