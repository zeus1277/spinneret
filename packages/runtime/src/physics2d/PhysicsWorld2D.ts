import * as THREE from "three";
import type RAPIER_NS from "@dimforge/rapier2d-compat";
import { Node } from "../Node";
import { Node2D } from "../nodes2d/Node2D";
import { Area2D, CharacterBody2D, PhysicsBody2D, RigidBody2D, StaticBody2D } from "../nodes2d/PhysicsBody2D";
import { CollisionShape2D } from "../nodes2d/CollisionShape2D";
import { TileMapLayer } from "../tiles/TileMapLayer";
import { mergeRects } from "../tiles/mergeRects";

type Rapier = typeof RAPIER_NS;

/** Rapier is happiest with meter-sized things; the engine works in pixels. */
export const PIXELS_PER_METER = 50;
const P = PIXELS_PER_METER;

export type QueryOptions = {
  /** Only hit things on these layers (bit flags). Default: all. */
  mask?: number;
  /** Nodes to ignore (e.g. yourself). */
  exclude?: Node[];
  /** Also hit Area2Ds. */
  includeAreas?: boolean;
};
export type RayHit = { node: Node2D; point: { x: number; y: number }; normal: { x: number; y: number }; distance: number };

/** Rapier collision groups: high 16 bits = the layers it's on, low 16 = the layers it collides with. */
function groupsFor(n: Node): number {
  const o = n as unknown as { collisionLayer?: number; collisionMask?: number };
  const layer = (o.collisionLayer ?? 1) & 0xffff;
  const mask = (o.collisionMask ?? 1) & 0xffff;
  return ((layer << 16) | mask) >>> 0;
}
function queryGroups(mask?: number): number {
  return ((0xffff << 16) | ((mask ?? 0xffff) & 0xffff)) >>> 0;
}

export function sceneHas2DPhysics(root: Node): boolean {
  if (root instanceof PhysicsBody2D || root instanceof Area2D || root instanceof TileMapLayer) return true;
  return root.children.some(sceneHas2DPhysics);
}

const m = new THREE.Matrix4();
const pos = new THREE.Vector3();
const quat = new THREE.Quaternion();
const scl = new THREE.Vector3();

/** World position, rotation and scale of a 2D node. */
function worldTransform(n: Node2D) {
  n.object3d.updateWorldMatrix(true, false);
  n.object3d.matrixWorld.decompose(pos, quat, scl);
  const e = n.object3d.matrixWorld.elements;
  return { x: pos.x, y: pos.y, rot: Math.atan2(e[1], e[0]), sx: scl.x, sy: scl.y };
}

function shapesOf(body: Node2D): CollisionShape2D[] {
  const out: CollisionShape2D[] = [];
  const visit = (n: Node) => {
    for (const c of n.children) {
      if (c instanceof PhysicsBody2D || c instanceof Area2D) continue;
      if (c instanceof CollisionShape2D) out.push(c);
      visit(c);
    }
  };
  visit(body);
  return out;
}

type Entry = { node: Node2D; body: RAPIER_NS.RigidBody };

/** The 2D physics simulation for one running scene. */
export class PhysicsWorld2D {
  private entries: Entry[] = [];
  /** Tilemaps and the version of their cells their collision body was built from. */
  private tilemaps: { node: TileMapLayer; body: RAPIER_NS.RigidBody | null; version: number }[] = [];
  private colliderOwner = new Map<number, Node2D>();
  /** Layer/mask each body was built with, to notice when a script changes them. */
  private groupsOf = new Map<Node, number>();
  private events: RAPIER_NS.EventQueue;
  private controller: RAPIER_NS.KinematicCharacterController;

  /** The world the running game uses (for Physics2D queries). */
  static current: PhysicsWorld2D | null = null;

  private constructor(
    private R: Rapier,
    readonly world: RAPIER_NS.World,
  ) {
    this.events = new R.EventQueue(true);
    PhysicsWorld2D.current = this;
    this.controller = world.createCharacterController(0.01);
    // y points down in 2D, so "up" is -y.
    this.controller.setUp({ x: 0, y: -1 });
    this.controller.setSlideEnabled(true);
    this.controller.enableSnapToGround(0.1);
    this.controller.setMaxSlopeClimbAngle((50 * Math.PI) / 180);
  }

  static async create(gravity: [number, number] = [0, 980]): Promise<PhysicsWorld2D> {
    const R = (await import("@dimforge/rapier2d-compat")).default;
    await R.init();
    return new PhysicsWorld2D(R, new R.World({ x: gravity[0] / P, y: gravity[1] / P }));
  }

  private root: Node | null = null;

  /** Nodes that have a body in the simulation right now. */
  private known = new Set<Node>();

  addTree(root: Node): void {
    this.root ??= root;
    this.discover(root);
  }

  /** Give bodies to physics nodes that don't have one yet (added to the scene since the last step). */
  private discover(from: Node): void {
    const visit = (n: Node) => {
      if (!this.known.has(n)) {
        if (n instanceof PhysicsBody2D || n instanceof Area2D) {
          this.known.add(n);
          this.addBody(n);
        } else if (n instanceof TileMapLayer) {
          this.known.add(n);
          this.tilemaps.push({ node: n, body: this.buildTiles(n), version: n.version });
        }
      }
      for (const c of n.children) visit(c);
    };
    visit(from);
  }

  private addBody(node: PhysicsBody2D | Area2D): void {
    const R = this.R;
    const t = worldTransform(node);
    let desc: RAPIER_NS.RigidBodyDesc;
    if (node instanceof RigidBody2D) {
      desc = R.RigidBodyDesc.dynamic().setGravityScale(node.gravityScale);
      if (node.lockRotation) desc.lockRotations();
    } else if (node instanceof CharacterBody2D || node instanceof Area2D) {
      desc = R.RigidBodyDesc.kinematicPositionBased();
    } else {
      desc = R.RigidBodyDesc.fixed();
    }
    desc.setTranslation(t.x / P, t.y / P).setRotation(t.rot);
    const body = this.world.createRigidBody(desc);

    const shapes = shapesOf(node);
    if (shapes.length === 0) console.warn(`"${node.name}" has no CollisionShape2D child, so nothing can touch it.`);
    const colliders: RAPIER_NS.Collider[] = [];
    for (const s of shapes) {
      const st = worldTransform(s);
      const { kind, size } = s.shape;
      const w = Math.abs(size[0] * st.sx) / P;
      const h = Math.abs(size[1] * st.sy) / P;
      let cd: RAPIER_NS.ColliderDesc;
      if (kind === "circle") cd = R.ColliderDesc.ball(w / 2);
      else if (kind === "capsule") cd = R.ColliderDesc.capsule(Math.max(0, (h - w) / 2), w / 2);
      else cd = R.ColliderDesc.cuboid(w / 2, h / 2);
      // Shape placement relative to its body.
      const dx = st.x - t.x;
      const dy = st.y - t.y;
      const c = Math.cos(-t.rot);
      const sn = Math.sin(-t.rot);
      cd.setTranslation((dx * c - dy * sn) / P, (dx * sn + dy * c) / P).setRotation(st.rot - t.rot);
      if (node instanceof RigidBody2D) cd.setMass(Math.max(node.mass, 0.0001) / shapes.length);
      if (node instanceof Area2D) {
        cd.setSensor(true);
        cd.setActiveEvents(R.ActiveEvents.COLLISION_EVENTS);
        cd.setActiveCollisionTypes(R.ActiveCollisionTypes.ALL);
      }
      cd.setCollisionGroups(groupsFor(node));
      const col = this.world.createCollider(cd, body);
      this.colliderOwner.set(col.handle, node);
      colliders.push(col);
    }

    if (node instanceof Area2D) {
      this.entries.push({ node, body });
      return;
    }
    const controller = this.controller;
    node.physicsHandle = {
      getLinearVelocity: () => {
        const v = body.linvel();
        return { x: v.x * P, y: v.y * P };
      },
      setLinearVelocity: (x, y) => body.setLinvel({ x: x / P, y: y / P }, true),
      applyImpulse: (x, y) => body.applyImpulse({ x: x / P, y: y / P }, true),
      teleport: (x, y, rot) => {
        body.setTranslation({ x: x / P, y: y / P }, true);
        body.setRotation(rot, true);
        body.setLinvel({ x: 0, y: 0 }, true);
        body.setAngvel(0, true);
      },
    };
    if (node instanceof CharacterBody2D && colliders[0]) {
      const col = colliders[0];
      node.physicsHandle.moveAndCollide = (dx, dy) => {
        // Characters walk through Area2D zones (sensors) instead of bumping into them.
        controller.computeColliderMovement(col, { x: dx / P, y: dy / P }, this.R.QueryFilterFlags.EXCLUDE_SENSORS, col.collisionGroups());
        const mv = controller.computedMovement();
        const cur = body.translation();
        const next = { x: cur.x + mv.x, y: cur.y + mv.y };
        body.setNextKinematicTranslation(next);
        // Pick up tiles placed this frame before moving.
        this.syncTilemaps();
        // Also move the collider now so the next query in the same frame sees it.
        body.setTranslation(next, true);
        let wall = false;
        let ceiling = false;
        let floor = controller.computedGrounded();
        for (let i = 0; i < controller.numComputedCollisions(); i++) {
          const hit = controller.computedCollision(i);
          if (!hit) continue;
          const n = hit.normal1;
          if (Math.abs(n.x) > 0.7) wall = true;
          if (n.y > 0.7) ceiling = true;
          if (n.y < -0.7) floor = true;
        }
        this.writeBack(node, body);
        return { floor, wall, ceiling };
      };
    }
    if (node instanceof RigidBody2D) {
      const v = node.linearVelocity;
      if (v.x || v.y) body.setLinvel({ x: v.x / P, y: v.y / P }, true);
      for (const [x, y] of node.takePending()) body.applyImpulse({ x: x / P, y: y / P }, true);
    }
    this.entries.push({ node, body });
  }

  /** One fixed body for a tilemap's solid tiles, merged into as few boxes as possible. */
  private buildTiles(map: TileMapLayer): RAPIER_NS.RigidBody | null {
    const solid = map.getUsedCells().filter(([x, y]) => map.isSolid(x, y));
    if (!solid.length) return null;
    const R = this.R;
    const t = worldTransform(map);
    const body = this.world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(t.x / P, t.y / P).setRotation(t.rot));
    const [tw, th] = map.tileSize;
    const sx = Math.abs(t.sx);
    const sy = Math.abs(t.sy);
    for (const r of mergeRects(solid)) {
      const w = r.w * tw * sx;
      const h = r.h * th * sy;
      const cd = R.ColliderDesc.cuboid(w / 2 / P, h / 2 / P).setTranslation((r.x * tw * sx + w / 2) / P, (r.y * th * sy + h / 2) / P);
      cd.setCollisionGroups(groupsFor(map));
      const col = this.world.createCollider(cd, body);
      this.colliderOwner.set(col.handle, map);
    }
    return body;
  }

  /** Rebuild tile collisions for tilemaps whose cells changed (or whose tileset just loaded). */
  private syncTilemaps(): void {
    const root = this.root;
    for (const tm of this.tilemaps) {
      const gone = root && !tm.node.isInside(root);
      if (!gone && tm.node.version === tm.version) continue;
      if (tm.body) {
        for (let i = 0; i < tm.body.numColliders(); i++) this.colliderOwner.delete(tm.body.collider(i).handle);
        this.world.removeRigidBody(tm.body);
      }
      if (gone) this.known.delete(tm.node);
      tm.body = gone ? null : this.buildTiles(tm.node);
      tm.version = tm.node.version;
    }
    if (root) this.tilemaps = this.tilemaps.filter((tm) => tm.node.isInside(root));
  }

  /** Put a node where its physics body is. */
  private writeBack(node: Node2D, body: RAPIER_NS.RigidBody) {
    const t = body.translation();
    const obj = node.object3d;
    const world = new THREE.Matrix4().compose(
      pos.set(t.x * P, t.y * P, 0),
      quat.setFromAxisAngle(new THREE.Vector3(0, 0, 1), body.rotation()),
      scl.set(1, 1, 1),
    );
    if (obj.parent) {
      obj.parent.updateWorldMatrix(true, false);
      world.premultiply(m.copy(obj.parent.matrixWorld).invert());
    }
    world.decompose(pos, quat, scl);
    obj.position.x = pos.x;
    obj.position.y = pos.y;
    obj.rotation.z = new THREE.Euler().setFromQuaternion(quat).z || 0;
  }

  /** Bodies whose nodes left the scene (e.g. queueFree) are removed from the simulation. */
  private dropRemoved(): void {
    const root = this.root;
    if (!root) return;
    for (const { node } of this.entries)
      if (node instanceof Area2D) {
        for (const b of node.overlapBodies) if (!b.isInside(root)) node.overlapBodies.delete(b);
        for (const a of node.overlapAreas) if (!a.isInside(root)) node.overlapAreas.delete(a);
      }
    this.entries = this.entries.filter(({ node, body }) => {
      if (node.isInside(root)) return true;
      for (let i = 0; i < body.numColliders(); i++) this.colliderOwner.delete(body.collider(i).handle);
      this.world.removeRigidBody(body);
      this.known.delete(node);
      if (node instanceof PhysicsBody2D) node.physicsHandle = null;
      return false;
    });
  }

  step(dt: number): void {
    this.dropRemoved();
    if (this.root) this.discover(this.root);
    this.syncTilemaps();
    // Areas and static bodies follow their nodes (scripts and AnimationPlayers may move them).
    for (const { node, body } of this.entries) {
      const g = groupsFor(node);
      if (this.groupsOf.get(node) !== g) {
        this.groupsOf.set(node, g);
        for (let i = 0; i < body.numColliders(); i++) body.collider(i).setCollisionGroups(g);
      }
      if (node instanceof Area2D) {
        const t = worldTransform(node);
        body.setNextKinematicTranslation({ x: t.x / P, y: t.y / P });
      } else if (node instanceof StaticBody2D) {
        const t = worldTransform(node);
        const now = body.translation();
        if (Math.abs(now.x - t.x / P) > 1e-6 || Math.abs(now.y - t.y / P) > 1e-6 || Math.abs(body.rotation() - t.rot) > 1e-6) {
          body.setTranslation({ x: t.x / P, y: t.y / P }, true);
          body.setRotation(t.rot, true);
        }
      }
    }
    this.world.timestep = dt;
    this.world.step(this.events);
    for (const { node, body } of this.entries) {
      if (node instanceof RigidBody2D) this.writeBack(node, body);
    }
    this.events.drainCollisionEvents((h1, h2, started) => {
      const a = this.colliderOwner.get(h1);
      const b = this.colliderOwner.get(h2);
      if (!a || !b || a === b) return;
      for (const [area, other] of [
        [a, b],
        [b, a],
      ] as const) {
        if (!(area instanceof Area2D)) continue;
        if (other instanceof Area2D) {
          if (started === area.overlapAreas.has(other)) continue;
          if (started) area.overlapAreas.add(other);
          else area.overlapAreas.delete(other);
          (started ? area.areaEntered : area.areaExited).emit(other);
        } else {
          if (started === area.overlapBodies.has(other)) continue;
          if (started) area.overlapBodies.add(other);
          else area.overlapBodies.delete(other);
          (started ? area.bodyEntered : area.bodyExited).emit(other);
        }
      }
    });
  }

  /** The first collider along a line (pixels). */
  raycast(from: { x: number; y: number }, to: { x: number; y: number }, opts: QueryOptions = {}): RayHit | null {
    const dx = to.x - from.x, dy = to.y - from.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-9) return null;
    const ray = new this.R.Ray({ x: from.x / P, y: from.y / P }, { x: dx / len, y: dy / len });
    const exclude = new Set(opts.exclude ?? []);
    const hit = this.world.castRayAndGetNormal(
      ray,
      len / P,
      true,
      opts.includeAreas ? undefined : this.R.QueryFilterFlags.EXCLUDE_SENSORS,
      queryGroups(opts.mask),
      undefined,
      undefined,
      (c: RAPIER_NS.Collider) => !exclude.has(this.colliderOwner.get(c.handle) as Node),
    );
    if (!hit) return null;
    const node = this.colliderOwner.get(hit.collider.handle);
    if (!node) return null;
    const t = hit.timeOfImpact;
    return { node, point: { x: from.x + (dx / len) * t * P, y: from.y + (dy / len) * t * P }, normal: { x: hit.normal.x, y: hit.normal.y }, distance: t * P };
  }

  /** Every collider containing a point (pixels). */
  pointQuery(p: { x: number; y: number }, opts: QueryOptions = {}): Node2D[] {
    const out: Node2D[] = [];
    const exclude = new Set(opts.exclude ?? []);
    this.world.intersectionsWithPoint(
      { x: p.x / P, y: p.y / P },
      (c) => {
        const n = this.colliderOwner.get(c.handle);
        if (n && !exclude.has(n) && !out.includes(n)) out.push(n);
        return true;
      },
      opts.includeAreas ? undefined : this.R.QueryFilterFlags.EXCLUDE_SENSORS,
      queryGroups(opts.mask),
    );
    return out;
  }

  dispose(): void {
    if (PhysicsWorld2D.current === this) PhysicsWorld2D.current = null;
    for (const { node } of this.entries) if (node instanceof PhysicsBody2D) node.physicsHandle = null;
    this.entries = [];
    this.known.clear();
    this.world.free();
  }
}
