import type { Node } from "../Node";
import { PhysicsWorld, type RayHit3D } from "./PhysicsWorld";

/** Asking the running game's 3D physics: what's along a line (what the player is looking at, line of sight). */
export const Physics3D = {
  /** The first solid thing from `from` to `to`: { node, position, normal, distance }, or null. */
  raycast(from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }, opts?: { exclude?: Node }): RayHit3D | null {
    return PhysicsWorld.current?.raycast(from, to, opts) ?? null;
  },
};
