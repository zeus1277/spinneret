import type { PropDef } from "../Node";
import { Node } from "../Node";
import { Node2D } from "./Node2D";
import type { Shape2D } from "./CollisionShape2D";

/** Darkens (or tints) the whole 2D world. Lights brighten it back up. Use one per scene. */
export class CanvasModulate extends Node {
  static override readonly typeName: string = "CanvasModulate";
  static override props: PropDef[] = [...Node.props, { name: "color", kind: "color" }, { name: "enabled", kind: "boolean" }];
  /** The colour of unlit places: #000000 = pitch black, #ffffff = no change. */
  color = "#40405a";
  /** Turned off, it doesn't tint anything (switch tints, e.g. going underground). */
  enabled = true;
}

/** A round light: torches, lamps, glowing pickups. Walls (LightOccluder2D, tilemaps with castShadows) block it. */
export class PointLight2D extends Node2D {
  static override readonly typeName: string = "PointLight2D";
  static override props: PropDef[] = [
    ...Node2D.props,
    { name: "color", kind: "color" },
    { name: "energy", kind: "number" },
    { name: "range", kind: "number" },
    { name: "falloff", kind: "number" },
    { name: "shadows", kind: "boolean" },
    { name: "enabled", kind: "boolean" },
  ];
  color = "#ffffff";
  /** Brightness: 1 = normal, 2 = twice as bright. */
  energy = 1;
  /** How far the light reaches, in pixels. */
  range = 128;
  /** How quickly it fades towards the edge: 1 = smooth, 3 = a tight bright centre. */
  falloff = 1;
  /** Blocked by occluders. */
  shadows = true;
  enabled = true;
}

/** Blocks light and casts shadows. Give it the same kind of shape as a CollisionShape2D. */
export class LightOccluder2D extends Node2D {
  static override readonly typeName: string = "LightOccluder2D";
  static override props: PropDef[] = [...Node2D.props, { name: "shape", kind: "shape2d", options: ["rect", "circle", "capsule"] }];
  shape: Shape2D = { kind: "rect", size: [16, 16] };
}
