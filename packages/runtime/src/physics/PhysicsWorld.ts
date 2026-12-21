import * as THREE from "three";
import type RAPIER_NS from "@dimforge/rapier3d-compat";
import { Node } from "../Node";
import { Node3D } from "../nodes/Node3D";
import { CharacterBody3D, PhysicsBody3D, RigidBody3D, StaticBody3D } from "../nodes/PhysicsBody3D";
import { CollisionShape3D } from "../nodes/CollisionShape3D";

type Rapier = typeof RAPIER_NS;

/** What a body node uses to talk to its physics body while the game runs. */
export type PhysicsBodyHandle = {
  getLinearVelocity(): THREE.Vector3;
  setLinearVelocity(v: THREE.Vector3): void;
  applyImpulse(v: THREE.Vector3): void;
  /** Jump straight to a world position/rotation and stop moving. */
  teleport(position: THREE.Vector3, rotation: THREE.Quaternion): void;
};

/** True if anything in the tree needs physics (so games without it never load Rapier). */
export function sceneHasPhysics(root: Node): boolean {
  if (root instanceof PhysicsBody3D) return true;
  return root.children.some(sceneHasPhysics);
}

const tmpPos = new THREE.Vector3();
const tmpQuat = new THREE.Quaternion();
const tmpScale = new THREE.Vector3();
const tmpMat = new THREE.Matrix4();
const tmpInv = new THREE.Matrix4();

/** Shapes that belong to `body`: CollisionShape3D descendants not inside another body. */
function shapesOf(body: PhysicsBody3D): CollisionShape3D[] {
  const out: CollisionShape3D[] = [];
  const visit = (n: Node) => {
    for (const c of n.children) {
      if (c instanceof PhysicsBody3D) continue;
      if (c instanceof CollisionShape3D) out.push(c);
      visit(c);
    }
  };
  visit(body);
  return out;
}

/** The physics simulation for one running scene, built on Rapier. */
export type RayHit3D = { node: Node; position: { x: number; y: number; z: number }; normal: { x: number; y: number; z: number }; distance: number };

export class PhysicsWorld {
  /** The world of the game that's running (for Physics3D.raycast). */
  static current: PhysicsWorld | null = null;
  private bodies: { node: PhysicsBody3D; body: RAPIER_NS.RigidBody }[] = [];
  /** Which node each collider belongs to (for raycasts). */
  private owners = new Map<number, Node>();
  private controller: RAPIER_NS.KinematicCharacterController | null = null;

  private constructor(
    private R: Rapier,
    readonly world: RAPIER_NS.World,
  ) {}

  static async create(gravity: [number, number, number] = [0, -9.81, 0]): Promise<PhysicsWorld> {
    const R = (await import("@dimforge/rapier3d-compat")).default;
    await R.init();
    const w = new PhysicsWorld(R, new R.World({ x: gravity[0], y: gravity[1], z: gravity[2] }));
    PhysicsWorld.current = w;
    return w;
  }

  /**
   * A solid triangle mesh (terrain) belonging to a node, placed where the node is. Returns a handle to remove it
   * (when the terrain changes, remove the old one and add a new one).
   */
  addMeshCollider(node: Node3D, vertices: Float32Array, indices: Uint32Array): { remove(): void } {
    const R = this.R;
    node.object3d.updateWorldMatrix(true, false);
    node.object3d.matrixWorld.decompose(tmpPos, tmpQuat, tmpScale);
    const body = this.world.createRigidBody(
      R.RigidBodyDesc.fixed().setTranslation(tmpPos.x, tmpPos.y, tmpPos.z).setRotation({ x: tmpQuat.x, y: tmpQuat.y, z: tmpQuat.z, w: tmpQuat.w }),
    );
    let collider: RAPIER_NS.Collider | null = null;
    if (indices.length >= 3) {
      collider = this.world.createCollider(R.ColliderDesc.trimesh(vertices, indices), body);
      this.owners.set(collider.handle, node);
    }
    let removed = false;
    return {
      remove: () => {
        if (removed) return;
        removed = true;
        if (collider) this.owners.delete(collider.handle);
        this.world.removeRigidBody(body);
      },
    };
  }

  /** The first solid thing on the line from `from` to `to`, or null. `exclude` skips a node's own body. */
  raycast(from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }, opts: { exclude?: Node } = {}): RayHit3D | null {
    const R = this.R;
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-9) return null;
    this.world.updateSceneQueries?.();
    const ray = new R.Ray(from, { x: dx / len, y: dy / len, z: dz / len });
    const skip = opts.exclude ? this.bodies.find((b) => b.node === opts.exclude)?.body : undefined;
    const hit = this.world.castRayAndGetNormal(ray, len, true, undefined, undefined, undefined, skip);
    if (!hit) return null;
    const node = this.owners.get(hit.collider.handle);
    if (!node) return null;
    const p = ray.pointAt(hit.timeOfImpact ?? (hit as unknown as { toi: number }).toi);
    return { node, position: { x: p.x, y: p.y, z: p.z }, normal: { x: hit.normal.x, y: hit.normal.y, z: hit.normal.z }, distance: hit.timeOfImpact ?? (hit as unknown as { toi: number }).toi };
  }

  /** Create physics bodies for every StaticBody3D / RigidBody3D in the tree. */
  private root: Node | null = null;

  addTree(root: Node): void {
    this.root ??= root;
    this.discover(root);
  }

  private known = new Set<Node>();

  /** Give bodies to physics nodes added since the last step. */
  private discover(from: Node): void {
    let fresh = false;
    const visit = (n: Node) => {
      if (n instanceof PhysicsBody3D && !this.known.has(n)) {
        if (!fresh) {
          // World matrices of new nodes may not be computed yet.
          from instanceof Node3D ? from.object3d.updateWorldMatrix(true, true) : from.children.forEach((c) => c instanceof Node3D && c.object3d.updateWorldMatrix(true, true));
          fresh = true;
        }
        this.known.add(n);
        this.addBody(n);
      }
      for (const c of n.children) visit(c);
    };
    visit(from);
  }

  private addBody(node: PhysicsBody3D): void {
    const R = this.R;
    node.object3d.updateWorldMatrix(true, false);
    node.object3d.matrixWorld.decompose(tmpPos, tmpQuat, tmpScale);
    const desc =
      node instanceof RigidBody3D
        ? R.RigidBodyDesc.dynamic().setGravityScale(node.gravityScale)
        : node instanceof CharacterBody3D
          ? R.RigidBodyDesc.kinematicPositionBased()
          : R.RigidBodyDesc.fixed();
    desc.setTranslation(tmpPos.x, tmpPos.y, tmpPos.z).setRotation({ x: tmpQuat.x, y: tmpQuat.y, z: tmpQuat.z, w: tmpQuat.w });
    const body = this.world.createRigidBody(desc);

    const shapes = shapesOf(node);
    if (shapes.length === 0) {
      console.warn(`Physics body "${node.name}" has no CollisionShape3D child, so nothing can hit it.`);
    }
    tmpInv.copy(node.object3d.matrixWorld).invert();
    for (const s of shapes) {
      s.object3d.updateWorldMatrix(true, false);
      // Shape placement relative to its body, and its overall scale.
      tmpMat.multiplyMatrices(tmpInv, s.object3d.matrixWorld).decompose(tmpPos, tmpQuat, tmpScale);
      const world = new THREE.Vector3();
      s.object3d.getWorldScale(world);
      const { kind, size } = s.shape;
      const sx = Math.abs(size[0] * world.x);
      const sy = Math.abs(size[1] * world.y);
      const sz = Math.abs(size[2] * world.z);
      let cdesc: RAPIER_NS.ColliderDesc;
      if (kind === "sphere") cdesc = R.ColliderDesc.ball(sx / 2);
      else if (kind === "capsule") cdesc = R.ColliderDesc.capsule(Math.max(0, (sy - sx) / 2), sx / 2);
      else cdesc = R.ColliderDesc.cuboid(sx / 2, sy / 2, sz / 2);
      cdesc.setTranslation(tmpPos.x, tmpPos.y, tmpPos.z).setRotation({ x: tmpQuat.x, y: tmpQuat.y, z: tmpQuat.z, w: tmpQuat.w });
      if (node instanceof RigidBody3D) cdesc.setMass(Math.max(node.mass, 0.0001) / shapes.length);
      const collider = this.world.createCollider(cdesc, body);
      this.owners.set(collider.handle, node);
    }

    node.physicsHandle = {
      getLinearVelocity: () => {
        const v = body.linvel();
        return new THREE.Vector3(v.x, v.y, v.z);
      },
      setLinearVelocity: (v) => body.setLinvel({ x: v.x, y: v.y, z: v.z }, true),
      applyImpulse: (v) => body.applyImpulse({ x: v.x, y: v.y, z: v.z }, true),
      teleport: (p, q) => {
        body.setTranslation({ x: p.x, y: p.y, z: p.z }, true);
        body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
        body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      },
    };
    if (node instanceof CharacterBody3D) {
      this.controller ??= this.makeController();
      const controller = this.controller;
      const last = new THREE.Vector3(tmpPos.x, tmpPos.y, tmpPos.z);
      node.mover = {
        move: (desired) => {
          // A script set the position since the last move (a respawn): bring the body along.
          node.object3d.updateWorldMatrix(true, false);
          const at = new THREE.Vector3().setFromMatrixPosition(node.object3d.matrixWorld);
          if (at.distanceToSquared(last) > 1e-8) body.setTranslation({ x: at.x, y: at.y, z: at.z }, true);
          const collider = body.collider(0);
          if (!collider) {
            node.position.add(desired);
            return { grounded: false, moved: desired.clone(), normals: [] };
          }
          controller.computeColliderMovement(collider, { x: desired.x, y: desired.y, z: desired.z });
          const m = controller.computedMovement();
          const t = body.translation();
          const next = { x: t.x + m.x, y: t.y + m.y, z: t.z + m.z };
          body.setTranslation(next, true);
          body.setNextKinematicTranslation(next);
          // Back to the node, in its parent's space.
          const world = new THREE.Vector3(next.x, next.y, next.z);
          last.copy(world);
          if (node.object3d.parent) {
            node.object3d.parent.updateWorldMatrix(true, false);
            node.object3d.parent.worldToLocal(world);
          }
          node.object3d.position.copy(world);
          const normals: THREE.Vector3[] = [];
          for (let i = 0; i < controller.numComputedCollisions(); i++) {
            const c = controller.computedCollision(i);
            const nn = c?.normal1;
            if (!nn) continue;
            // Point it out of the obstacle, back towards the character.
            const n = new THREE.Vector3(nn.x, nn.y, nn.z);
            if (n.dot(desired) > 0) n.negate();
            normals.push(n);
          }
          return { grounded: controller.computedGrounded(), moved: new THREE.Vector3(m.x, m.y, m.z), normals };
        },
      };
      this.bodies.push({ node, body });
    } else if (node instanceof RigidBody3D) {
      const v = node.linearVelocity;
      if (v.lengthSq() > 0) body.setLinvel({ x: v.x, y: v.y, z: v.z }, true);
      for (const imp of node.takePendingImpulses()) body.applyImpulse({ x: imp.x, y: imp.y, z: imp.z }, true);
      this.bodies.push({ node, body });
    } else if (node instanceof StaticBody3D) {
      this.bodies.push({ node, body });
    }
  }

  private makeController(): RAPIER_NS.KinematicCharacterController {
    const c = this.world.createCharacterController(0.02);
    c.setUp({ x: 0, y: 1, z: 0 });
    c.setMaxSlopeClimbAngle((50 * Math.PI) / 180);
    c.setMinSlopeSlideAngle((60 * Math.PI) / 180);
    c.enableAutostep(0.55, 0.2, true); // walks up small steps (half a block)
    c.enableSnapToGround(0.3);
    c.setApplyImpulsesToDynamicBodies(true);
    return c;
  }

  /** Advance the simulation and move rigid body nodes to where physics put them. */
  step(dt: number): void {
    const root = this.root;
    if (root) {
      this.bodies = this.bodies.filter(({ node, body }) => {
        if (node.isInside(root)) return true;
        for (let i = 0; i < body.numColliders(); i++) this.owners.delete(body.collider(i).handle);
        this.world.removeRigidBody(body);
        this.known.delete(node);
        node.physicsHandle = null;
        if (node instanceof CharacterBody3D) node.mover = null;
        return false;
      });
      this.discover(root);
    }
    // Static bodies follow their nodes if a script or animation moved them.
    for (const { node, body } of this.bodies) {
      if (!(node instanceof StaticBody3D)) continue;
      node.object3d.updateWorldMatrix(true, false);
      node.object3d.matrixWorld.decompose(tmpPos, tmpQuat, tmpScale);
      const t = body.translation();
      if (Math.abs(t.x - tmpPos.x) + Math.abs(t.y - tmpPos.y) + Math.abs(t.z - tmpPos.z) > 1e-6) {
        body.setTranslation({ x: tmpPos.x, y: tmpPos.y, z: tmpPos.z }, true);
        body.setRotation({ x: tmpQuat.x, y: tmpQuat.y, z: tmpQuat.z, w: tmpQuat.w }, true);
      }
    }
    this.world.timestep = dt;
    this.world.step();
    for (const { node, body } of this.bodies) {
      if (!(node instanceof RigidBody3D)) continue;
      const t = body.translation();
      const r = body.rotation();
      const obj = node.object3d;
      obj.getWorldScale(tmpScale);
      tmpMat.compose(tmpPos.set(t.x, t.y, t.z), tmpQuat.set(r.x, r.y, r.z, r.w), tmpScale);
      if (obj.parent) {
        obj.parent.updateWorldMatrix(true, false);
        tmpMat.premultiply(tmpInv.copy(obj.parent.matrixWorld).invert());
      }
      tmpMat.decompose(obj.position, tmpQuat, tmpScale);
      obj.quaternion.copy(tmpQuat);
    }
  }

  dispose(): void {
    if (PhysicsWorld.current === this) PhysicsWorld.current = null;
    for (const { node } of this.bodies) {
      node.physicsHandle = null;
      if (node instanceof CharacterBody3D) node.mover = null;
    }
    this.bodies = [];
    this.known.clear();
    this.world.free();
  }
}
