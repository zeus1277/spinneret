import type { PropDef } from "../Node";
import { Node2D } from "./Node2D";
import { Physics2D } from "../physics2d/Physics2D";
import type { RayHit } from "../physics2d/PhysicsWorld2D";

/** A line that reports what it hits: ledge checks, line of sight, lasers. Checks fresh every time you ask. */
export class RayCast2D extends Node2D {
  static override readonly typeName: string = "RayCast2D";
  static override props: PropDef[] = [
    ...Node2D.props,
    { name: "targetPosition", kind: "vector2" },
    { name: "collisionMask", kind: "layers" },
    { name: "enabled", kind: "boolean" },
    { name: "excludeParent", kind: "boolean" },
    { name: "hitAreas", kind: "boolean" },
  ];

  /** Where the line ends, relative to this node (pixels). */
  targetPosition: number[] = [0, 50];
  collisionMask = 0xffff;
  enabled = true;
  /** Don't hit the body this ray is attached to. */
  excludeParent = true;
  /** Also hit Area2Ds. */
  hitAreas = false;

  private cast(): RayHit | null {
    if (!this.enabled) return null;
    const o = this.object3d;
    o.updateWorldMatrix(true, false);
    const e = o.matrixWorld.elements;
    const [tx, ty] = this.targetPosition;
    const from = { x: e[12], y: e[13] };
    const to = { x: e[0] * tx + e[4] * ty + e[12], y: e[1] * tx + e[5] * ty + e[13] };
    return Physics2D.raycast(from, to, { mask: this.collisionMask, exclude: this.excludeParent && this.parent ? [this.parent] : [], includeAreas: this.hitAreas });
  }

  isColliding(): boolean {
    return !!this.cast();
  }
  /** What it hits, or null. */
  getCollider(): Node2D | null {
    return this.cast()?.node ?? null;
  }
  getCollisionPoint(): { x: number; y: number } | null {
    return this.cast()?.point ?? null;
  }
  getCollisionNormal(): { x: number; y: number } | null {
    return this.cast()?.normal ?? null;
  }
}
