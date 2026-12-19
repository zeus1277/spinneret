import type { Node } from "../Node";
import type { Node2D } from "../nodes2d/Node2D";
import { PhysicsWorld2D, type QueryOptions, type RayHit } from "./PhysicsWorld2D";

/**
 * Ask the 2D physics world questions from a script (positions in pixels, world space):
 * `Physics2D.raycast(from, to)` → the first thing along the line, or null.
 */
export const Physics2D = {
  raycast(from: { x: number; y: number }, to: { x: number; y: number }, opts?: QueryOptions): RayHit | null {
    return PhysicsWorld2D.current?.raycast(from, to, opts) ?? null;
  },
  /** Everything solid at a point (add includeAreas for areas too). */
  pointQuery(p: { x: number; y: number }, opts?: QueryOptions): Node2D[] {
    return PhysicsWorld2D.current?.pointQuery(p, opts) ?? [];
  },
};
export type { QueryOptions, RayHit, Node };
