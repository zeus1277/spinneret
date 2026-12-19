import type { PropDef } from "../Node";
import { Node2D } from "./Node2D";

export type Shape2DKind = "rect" | "circle" | "capsule";
/** rect: width × height. circle: diameter = size[0]. capsule: diameter = size[0], total height = size[1]. */
export type Shape2D = { kind: Shape2DKind; size: [number, number] };

/** Gives its parent body or Area2D a shape to collide with. */
export class CollisionShape2D extends Node2D {
  static override readonly typeName: string = "CollisionShape2D";
  static override props: PropDef[] = [
    ...Node2D.props,
    { name: "shape", kind: "shape2d", options: ["rect", "circle", "capsule"] },
    { name: "oneWay", kind: "boolean" },
  ];

  /** Only blocks things coming from above: jump up through it, land on top (one-way platforms). */
  oneWay = false;

  private _shape: Shape2D = { kind: "rect", size: [16, 16] };
  get shape(): Shape2D {
    return { kind: this._shape.kind, size: [...this._shape.size] as [number, number] };
  }
  set shape(s: Shape2D) {
    this._shape = { kind: s.kind, size: [Math.abs(Number(s.size[0]) || 1), Math.abs(Number(s.size[1]) || 1)] };
  }
}
