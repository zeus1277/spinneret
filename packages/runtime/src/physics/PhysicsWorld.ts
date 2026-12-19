import * as THREE from "three";
import type RAPIER_NS from "@dimforge/rapier3d-compat";
import { Node } from "../Node";
import { Node3D } from "../nodes/Node3D";
import { PhysicsBody3D, RigidBody3D, StaticBody3D } from "../nodes/PhysicsBody3D";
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
export class PhysicsWorld {
  private bodies: { node: PhysicsBody3D; body: RAPIER_NS.RigidBody }[] = [];

  private constructor(
    private R: Rapier,
    readonly world: RAPIER_NS.World,
  ) {}

  static async create(gravity: [number, number, number] = [0, -9.81, 0]): Promise<PhysicsWorld> {
    const R = (await import("@dimforge/rapier3d-compat")).default;
    await R.init();
    return new PhysicsWorld(R, new R.World({ x: gravity[0], y: gravity[1], z: gravity[2] }));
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
    const desc = node instanceof RigidBody3D ? R.RigidBodyDesc.dynamic().setGravityScale(node.gravityScale) : R.RigidBodyDesc.fixed();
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
      this.world.createCollider(cdesc, body);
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
    if (node instanceof RigidBody3D) {
      const v = node.linearVelocity;
      if (v.lengthSq() > 0) body.setLinvel({ x: v.x, y: v.y, z: v.z }, true);
      for (const imp of node.takePendingImpulses()) body.applyImpulse({ x: imp.x, y: imp.y, z: imp.z }, true);
      this.bodies.push({ node, body });
    } else if (node instanceof StaticBody3D) {
      this.bodies.push({ node, body });
    }
  }

  /** Advance the simulation and move rigid body nodes to where physics put them. */
  step(dt: number): void {
    const root = this.root;
    if (root) {
      this.bodies = this.bodies.filter(({ node, body }) => {
        if (node.isInside(root)) return true;
        this.world.removeRigidBody(body);
        this.known.delete(node);
        node.physicsHandle = null;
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
    for (const { node } of this.bodies) node.physicsHandle = null;
    this.bodies = [];
    this.known.clear();
    this.world.free();
  }
}
