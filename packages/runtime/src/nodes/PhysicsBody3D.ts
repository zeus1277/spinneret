import * as THREE from "three";
import type { PropDef } from "../Node";
import { Node3D } from "./Node3D";
import { CollisionShape3D } from "./CollisionShape3D";
import type { PhysicsBodyHandle } from "../physics/PhysicsWorld";

/** Base for nodes that take part in physics. Add CollisionShape3D children to give them a shape. */
export abstract class PhysicsBody3D extends Node3D {
  /** Set by PhysicsWorld while the game runs. */
  physicsHandle: PhysicsBodyHandle | null = null;
}

/** A solid thing that never moves: floors, walls, terrain. */
export class StaticBody3D extends PhysicsBody3D {
  static override readonly typeName: string = "StaticBody3D";
  static override props: PropDef[] = [...Node3D.props];
}

/** A thing physics moves for you: it falls, bounces and gets pushed. */
export class RigidBody3D extends PhysicsBody3D {
  static override readonly typeName: string = "RigidBody3D";
  static override props: PropDef[] = [
    ...Node3D.props,
    { name: "mass", kind: "number" },
    { name: "gravityScale", kind: "number" },
  ];

  mass = 1;
  gravityScale = 1;
  private pendingImpulses: THREE.Vector3[] = [];
  private _velocity = new THREE.Vector3();

  /** Current speed and direction in meters per second. */
  get linearVelocity(): THREE.Vector3 {
    const v = this.physicsHandle?.getLinearVelocity();
    return v ? this._velocity.copy(v) : this._velocity;
  }
  set linearVelocity(v: THREE.Vector3) {
    this._velocity.copy(v);
    this.physicsHandle?.setLinearVelocity(v);
  }

  /** Give the body an instant push, e.g. a jump: body.applyImpulse([0, 5, 0]). */
  applyImpulse(impulse: THREE.Vector3 | [number, number, number]): void {
    const v = Array.isArray(impulse) ? new THREE.Vector3(...impulse) : impulse.clone();
    if (this.physicsHandle) this.physicsHandle.applyImpulse(v);
    else this.pendingImpulses.push(v);
  }

  /** Move instantly to a position (in the parent's space, like the Inspector) and stop moving. */
  teleport(position: THREE.Vector3 | [number, number, number], rotationDegrees?: [number, number, number]): void {
    const p = Array.isArray(position) ? new THREE.Vector3(...position) : position;
    this.position.copy(p);
    if (rotationDegrees) this.rotation.set(...(rotationDegrees.map((d) => (d * Math.PI) / 180) as [number, number, number]));
    this._velocity.set(0, 0, 0);
    this.pendingImpulses = [];
    if (!this.physicsHandle) return;
    this.object3d.updateWorldMatrix(true, false);
    const worldPos = new THREE.Vector3();
    const worldQuat = new THREE.Quaternion();
    this.object3d.matrixWorld.decompose(worldPos, worldQuat, new THREE.Vector3());
    this.physicsHandle.teleport(worldPos, worldQuat);
  }

  /** @internal Impulses applied before the physics world existed. */
  takePendingImpulses(): THREE.Vector3[] {
    const out = this.pendingImpulses;
    this.pendingImpulses = [];
    return out;
  }
}

/** What a CharacterBody3D needs from physics (set by PhysicsWorld). */
export type CharacterMover = {
  /** `floor` is the way the floor under the character faces (straight up when there's none). */
  move(desired: THREE.Vector3): { grounded: boolean; moved: THREE.Vector3; normals: THREE.Vector3[]; floor: THREE.Vector3 };
  /** Is there room for its shape to be this tall, with the feet where they are? */
  hasRoom(height: number): boolean;
  /** Its CollisionShape3D changed size: make the solid shape match. */
  reshape(): void;
};

/**
 * A body you move from a script: players and creatures. Set `velocity` and call `moveAndSlide(delta)` each physics
 * frame. It slides along walls, walks up small steps and slopes, and stays on the ground going down them. Add
 * gravity yourself (`velocity.y -= 20 * delta`), like in Godot. To jump it somewhere (a respawn), set `position`.
 */
export class CharacterBody3D extends PhysicsBody3D {
  static override readonly typeName: string = "CharacterBody3D";
  static override props: PropDef[] = [...Node3D.props];
  /** Metres per second. */
  readonly velocity = new THREE.Vector3();
  /** Set by PhysicsWorld while the game runs. */
  mover: CharacterMover | null = null;
  private onFloor = false;
  private hitCeiling = false;
  private readonly floorNormal = new THREE.Vector3(0, 1, 0);

  moveAndSlide(delta: number): void {
    const desired = this.velocity.clone().multiplyScalar(delta);
    if (!this.mover) {
      this.position.add(desired); // no physics in this scene: just move
      this.onFloor = false;
      this.floorNormal.set(0, 1, 0);
      return;
    }
    const r = this.mover.move(desired);
    this.onFloor = r.grounded;
    if (r.grounded) this.floorNormal.copy(r.floor);
    else this.floorNormal.set(0, 1, 0);
    this.hitCeiling = desired.y > 1e-6 && r.moved.y < desired.y * 0.5;
    if ((this.onFloor && this.velocity.y < 0) || this.hitCeiling) this.velocity.y = 0;
    // Bumping into a wall stops the part of the speed that goes into it (sliding along it keeps going).
    for (const n of r.normals) {
      if (Math.abs(n.y) > 0.7) continue; // floors and ceilings are handled above
      const into = this.velocity.x * n.x + this.velocity.z * n.z;
      if (into < 0) {
        this.velocity.x -= n.x * into;
        this.velocity.z -= n.z * into;
      }
    }
  }
  /** Standing on something (after the last moveAndSlide). */
  isOnFloor(): boolean {
    return this.onFloor;
  }
  /** Bumped its head (after the last moveAndSlide). */
  isOnCeiling(): boolean {
    return this.hitCeiling;
  }
  /** The way the floor under it faces: (0, 1, 0) on flat ground and in the air, leaning downhill on a slope. */
  getFloorNormal(): THREE.Vector3 {
    return this.floorNormal.clone();
  }
  /**
   * Make it shorter or taller (crouching), in metres, with the feet staying put: its CollisionShape3D (a capsule or
   * box) changes size, and the node itself doesn't move. Returns false, changing nothing, when there's no room to be
   * that tall. A capsule can't be shorter than it is wide.
   */
  setHeight(height: number): boolean {
    if (!Number.isFinite(height) || height <= 0) return false;
    const node = this.children.find((c): c is CollisionShape3D => c instanceof CollisionShape3D);
    if (!node || node.shape.kind === "sphere") {
      console.warn(`"${this.name}" needs a capsule or box CollisionShape3D child for setHeight.`);
      return false;
    }
    const shape = node.shape;
    const scale = Math.abs(node.object3d.getWorldScale(new THREE.Vector3()).y) || 1;
    const tall = shape.kind === "capsule" ? Math.max(height / scale, shape.size[0]) : height / scale;
    const grow = tall - shape.size[1];
    if (Math.abs(grow) < 1e-6) return true;
    if (grow > 0 && this.mover && !this.mover.hasRoom(tall * scale)) return false;
    shape.size[1] = tall;
    node.shape = shape;
    node.position.y += (grow * node.scale.y) / 2;
    this.mover?.reshape();
    return true;
  }
}
