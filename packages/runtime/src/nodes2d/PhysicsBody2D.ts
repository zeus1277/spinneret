import type { PropDef } from "../Node";
import { Node } from "../Node";
import { Node2D } from "./Node2D";
import { Signal } from "../Signal";

/** How a 2D body talks to the physics world while the game runs. */
export type Body2DHandle = {
  getLinearVelocity(): { x: number; y: number };
  setLinearVelocity(x: number, y: number): void;
  applyImpulse(x: number, y: number): void;
  teleport(x: number, y: number, rotation: number): void;
  /** Character bodies only: move by (dx, dy) pixels, sliding along walls. */
  moveAndCollide?(dx: number, dy: number, dropping: boolean): { floor: boolean; wall: boolean; ceiling: boolean };
};

/** Inspector entries for collision layers (shown as a grid of 16 checkboxes). */
export const LAYER_PROPS: PropDef[] = [
  { name: "collisionLayer", kind: "layers" },
  { name: "collisionMask", kind: "layers" },
];

export abstract class PhysicsBody2D extends Node2D {
  physicsHandle: Body2DHandle | null = null;
  /** Which layers this body is on (bit flags: 1 = layer 1, 2 = layer 2, 4 = layer 3 …). */
  collisionLayer = 1;
  /** Which layers it collides with. Two things touch when each one's mask includes the other's layer. */
  collisionMask = 1;
}

/** Solid ground, walls and platforms that never move. */
export class StaticBody2D extends PhysicsBody2D {
  static override readonly typeName: string = "StaticBody2D";
  static override props: PropDef[] = [...Node2D.props, ...LAYER_PROPS];
}

/** Moved by physics: falls, bounces, gets pushed. */
export class RigidBody2D extends PhysicsBody2D {
  static override readonly typeName: string = "RigidBody2D";
  static override props: PropDef[] = [
    ...Node2D.props,
    { name: "mass", kind: "number" },
    { name: "gravityScale", kind: "number" },
    { name: "lockRotation", kind: "boolean" },
    ...LAYER_PROPS,
  ];
  mass = 1;
  gravityScale = 1;
  /** Keep it upright (no spinning). */
  lockRotation = false;
  private pending: [number, number][] = [];
  private _vel = { x: 0, y: 0 };

  /** Pixels per second. */
  get linearVelocity(): { x: number; y: number } {
    return this.physicsHandle ? this.physicsHandle.getLinearVelocity() : { ...this._vel };
  }
  set linearVelocity(v: { x: number; y: number }) {
    this._vel = { x: v.x, y: v.y };
    this.physicsHandle?.setLinearVelocity(v.x, v.y);
  }
  /** Instant push, e.g. `this.applyImpulse([0, -300])` to jump. */
  applyImpulse(i: [number, number] | { x: number; y: number }): void {
    const [x, y] = Array.isArray(i) ? i : [i.x, i.y];
    if (this.physicsHandle) this.physicsHandle.applyImpulse(x, y);
    else this.pending.push([x, y]);
  }
  /** Jump straight to a position (in the parent's space) and stop moving. */
  teleport(position: [number, number], rotationDegrees = 0): void {
    this.position.set(position[0], position[1]);
    this.rotationDegrees = rotationDegrees;
    this._vel = { x: 0, y: 0 };
    this.pending = [];
    if (this.physicsHandle) {
      const g = this.globalPosition;
      this.physicsHandle.teleport(g.x, g.y, this.rotation);
    }
  }
  /** @internal */
  takePending(): [number, number][] {
    const p = this.pending;
    this.pending = [];
    return p;
  }
}

/**
 * A body you move yourself from a script, like Godot's CharacterBody2D:
 * set `velocity`, then call `moveAndSlide()` in `_physicsProcess`.
 */
export class CharacterBody2D extends PhysicsBody2D {
  static override readonly typeName: string = "CharacterBody2D";
  static override props: PropDef[] = [...Node2D.props, ...LAYER_PROPS];

  /** Pixels per second. Change it, then call moveAndSlide(). */
  velocity = { x: 0, y: 0 };
  private onFloor = false;
  private onWall = false;
  private onCeiling = false;
  private dropLeft = 0;

  /** Fall through one-way platforms for a moment (e.g. when Down + Jump is pressed). */
  dropThrough(seconds = 0.25): void {
    this.dropLeft = seconds;
  }

  /** Move by velocity for one physics step, sliding along floors and walls. */
  moveAndSlide(delta = 1 / 60): void {
    const h = this.physicsHandle;
    if (!h?.moveAndCollide) {
      this.position.x += this.velocity.x * delta;
      this.position.y += this.velocity.y * delta;
      return;
    }
    // A script set the position since the last move (a respawn): bring the physics body along first.
    const g = this.globalPosition;
    if (this.synced && h.teleport && (Math.abs(g.x - this.synced.x) > 1e-3 || Math.abs(g.y - this.synced.y) > 1e-3)) h.teleport(g.x, g.y, this.rotation);
    this.dropLeft = Math.max(0, this.dropLeft - delta);
    const hit = h.moveAndCollide(this.velocity.x * delta, this.velocity.y * delta, this.dropLeft > 0);
    this.onFloor = hit.floor;
    this.onWall = hit.wall;
    this.onCeiling = hit.ceiling;
    if (hit.floor && this.velocity.y > 0) this.velocity.y = 0;
    if (hit.ceiling && this.velocity.y < 0) this.velocity.y = 0;
    if (hit.wall) this.velocity.x = 0;
    const after = this.globalPosition;
    this.synced = { x: after.x, y: after.y };
  }
  /** Where the physics body was after the last move. */
  private synced: { x: number; y: number } | null = null;

  isOnFloor(): boolean {
    return this.onFloor;
  }
  isOnWall(): boolean {
    return this.onWall;
  }
  isOnCeiling(): boolean {
    return this.onCeiling;
  }
}

/** An invisible zone that notices bodies going in and out: coins, checkpoints, danger zones. */
export class Area2D extends Node2D {
  static override readonly typeName: string = "Area2D";
  static override props: PropDef[] = [...Node2D.props, ...LAYER_PROPS];
  readonly bodyEntered = new Signal<[Node]>();
  readonly bodyExited = new Signal<[Node]>();
  readonly areaEntered = new Signal<[Area2D]>();
  readonly areaExited = new Signal<[Area2D]>();
  collisionLayer = 1;
  collisionMask = 1;
  /** @internal kept up to date by physics */
  readonly overlapBodies = new Set<Node>();
  /** @internal kept up to date by physics */
  readonly overlapAreas = new Set<Area2D>();

  /** Bodies inside this area right now. */
  getOverlappingBodies(): Node[] {
    return [...this.overlapBodies];
  }
  /** Other areas overlapping this one right now. */
  getOverlappingAreas(): Area2D[] {
    return [...this.overlapAreas];
  }
}
