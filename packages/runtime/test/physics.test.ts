import { describe, it, expect, vi } from "vitest";
import * as THREE from "three";
import {
  Node,
  Node3D,
  MeshInstance3D,
  StaticBody3D,
  RigidBody3D,
  CollisionShape3D,
  PhysicsWorld,
  SceneTree,
  sceneHasPhysics,
} from "../src/index";

function floor() {
  const body = new StaticBody3D();
  body.name = "Floor";
  const shape = new CollisionShape3D();
  shape.shape = { kind: "box", size: [20, 1, 20] };
  shape.position.y = -0.5;
  body.addChild(shape);
  return body;
}

function crate(y: number) {
  const body = new RigidBody3D();
  body.name = "Crate";
  body.position.y = y;
  const shape = new CollisionShape3D();
  shape.shape = { kind: "box", size: [1, 1, 1] };
  body.addChild(shape);
  return body;
}

async function run(root: Node, seconds: number) {
  const physics = await PhysicsWorld.create();
  physics.addTree(root);
  const tree = new SceneTree(root, { mode: "play", physics });
  tree.start();
  for (let t = 0; t < seconds; t += 1 / 60) tree.tick(1 / 60);
  return physics;
}

describe("physics", () => {
  it("rigid box falls and rests on static floor (y≈0.5 after 3 s)", async () => {
    const root = new Node3D();
    const c = crate(3);
    root.addChild(floor());
    root.addChild(c);
    await run(root, 3);
    expect(c.position.y).toBeGreaterThan(0.45);
    expect(c.position.y).toBeLessThan(0.55);
  });

  it("gravityScale 0 floats", async () => {
    const root = new Node3D();
    const c = crate(3);
    c.gravityScale = 0;
    root.addChild(c);
    await run(root, 1);
    expect(c.position.y).toBeCloseTo(3, 3);
  });

  it("applyImpulse moves body", async () => {
    const root = new Node3D();
    const c = crate(0);
    c.gravityScale = 0;
    root.addChild(c);
    const physics = await PhysicsWorld.create();
    physics.addTree(root);
    c.applyImpulse([2, 0, 0]);
    const tree = new SceneTree(root, { mode: "play", physics });
    for (let i = 0; i < 60; i++) tree.tick(1 / 60);
    expect(c.position.x).toBeGreaterThan(1);
    expect(c.linearVelocity.x).toBeGreaterThan(1);
  });

  it("nested rigid body starts at its world position", async () => {
    const root = new Node3D();
    const holder = new Node3D();
    holder.position.set(5, 0, 0);
    holder.rotation.y = Math.PI / 2;
    const c = crate(3);
    c.gravityScale = 0;
    root.addChild(holder);
    holder.addChild(c);
    await run(root, 0.5);
    const world = new THREE.Vector3();
    c.object3d.getWorldPosition(world);
    expect(world.x).toBeCloseTo(5, 3);
    expect(world.y).toBeCloseTo(3, 3);
    expect(c.position.x).toBeCloseTo(0, 3);
  });

  it("body without shape warns once and doesn't crash", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const root = new Node3D();
    const b = new RigidBody3D();
    b.name = "Empty";
    root.addChild(b);
    await run(root, 0.2);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain('"Empty"');
    warn.mockRestore();
  });

  it("sceneHasPhysics false for plain scene", () => {
    const root = new Node3D();
    root.addChild(new MeshInstance3D());
    expect(sceneHasPhysics(root)).toBe(false);
    root.addChild(floor());
    expect(sceneHasPhysics(root)).toBe(true);
  });

  it("physics doesn't run in edit mode", async () => {
    const root = new Node3D();
    const c = crate(3);
    root.addChild(c);
    const physics = await PhysicsWorld.create();
    physics.addTree(root);
    const tree = new SceneTree(root, { mode: "edit", physics });
    for (let i = 0; i < 60; i++) tree.tick(1 / 60);
    expect(c.position.y).toBe(3);
  });

  it("sphere and capsule shapes collide too", async () => {
    const root = new Node3D();
    root.addChild(floor());
    const ball = crate(2);
    (ball.children[0] as CollisionShape3D).shape = { kind: "sphere", size: [1, 1, 1] };
    const pill = crate(4);
    pill.position.x = 3;
    (pill.children[0] as CollisionShape3D).shape = { kind: "capsule", size: [1, 2, 1] };
    root.addChild(ball);
    root.addChild(pill);
    await run(root, 3);
    expect(ball.position.y).toBeCloseTo(0.5, 1);
    expect(pill.position.y).toBeGreaterThan(0.4);
  });

  it("teleport moves a rigid body and stops it", async () => {
    const root = new Node3D();
    const c = crate(3);
    root.addChild(c);
    const physics = await PhysicsWorld.create();
    physics.addTree(root);
    const tree = new SceneTree(root, { mode: "play", physics });
    for (let i = 0; i < 30; i++) tree.tick(1 / 60);
    c.teleport([1, 5, 2]);
    expect(c.linearVelocity.length()).toBe(0);
    tree.tick(1 / 60);
    expect(c.position.x).toBeCloseTo(1, 2);
    expect(c.position.y).toBeGreaterThan(4.9);
    expect(c.position.z).toBeCloseTo(2, 2);
  });
});

describe("3D physics with bodies added while running", () => {
  it("a static floor added after start catches a falling box", async () => {
    const { PhysicsWorld, SceneTree, Node3D, StaticBody3D, RigidBody3D, CollisionShape3D } = await import("../src/index");
    const root = new Node3D();
    const box = new RigidBody3D();
    box.position.set(0, 3, 0);
    const bs = new CollisionShape3D();
    box.addChild(bs);
    root.addChild(box);
    const physics = await PhysicsWorld.create();
    physics.addTree(root);
    const tree = new SceneTree(root, { mode: "play", physics });
    tree.start();
    const fl = new StaticBody3D();
    const fs = new CollisionShape3D();
    fs.shape = { kind: "box", size: [20, 1, 20] } as never;
    fl.addChild(fs);
    root.addChild(fl);
    for (let i = 0; i < 180; i++) tree.tick(1 / 60);
    expect(box.position.y).toBeGreaterThan(0.5);
    expect(box.position.y).toBeLessThan(1.2);
  });
});
