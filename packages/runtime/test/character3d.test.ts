import { describe, it, expect } from "vitest";
import { Node3D, StaticBody3D, CollisionShape3D, CharacterBody3D, PhysicsWorld, Physics3D, SceneTree, type Node } from "../src/index";

function floor() {
  const body = new StaticBody3D();
  const shape = new CollisionShape3D();
  shape.shape = { kind: "box", size: [40, 1, 40] };
  shape.position.y = -0.5;
  body.addChild(shape);
  return body;
}

class Walker extends CharacterBody3D {
  _physicsProcess(delta: number) {
    this.velocity.y -= 20 * delta;
    this.moveAndSlide(delta);
  }
}

function walker(y = 3) {
  const w = new Walker();
  w.position.set(0, y, 0);
  const shape = new CollisionShape3D();
  shape.shape = { kind: "capsule", size: [0.6, 1.8, 0.6] };
  w.addChild(shape);
  return w;
}

async function world(root: Node) {
  const physics = await PhysicsWorld.create();
  physics.addTree(root);
  const tree = new SceneTree(root, { mode: "play", physics });
  tree.start();
  return { physics, tree, run: (s: number) => { for (let t = 0; t < s; t += 1 / 60) tree.tick(1 / 60); } };
}

describe("CharacterBody3D", () => {
  it("falls, lands on the floor and knows it's on the floor", async () => {
    const root = new Node3D();
    root.addChild(floor());
    const w = walker();
    root.addChild(w);
    const { run } = await world(root);
    expect(w.isOnFloor()).toBe(false);
    run(1.5);
    expect(w.isOnFloor()).toBe(true);
    expect(w.position.y).toBeGreaterThan(0.8);
    expect(w.position.y).toBeLessThan(1.1);
    expect(Math.abs(w.velocity.y)).toBeLessThan(1); // landing stops the fall
  });

  it("walks along the floor, and a script can move it (a respawn)", async () => {
    const root = new Node3D();
    root.addChild(floor());
    const w = walker();
    root.addChild(w);
    const { run } = await world(root);
    run(1);
    w.velocity.x = 3;
    run(1);
    expect(w.position.x).toBeGreaterThan(2.5);
    w.position.set(-5, 4, 2);
    w.velocity.set(0, 0, 0);
    run(1.5);
    expect(w.position.x).toBeCloseTo(-5, 0);
    expect(w.position.z).toBeCloseTo(2, 0);
    expect(w.isOnFloor()).toBe(true);
  });
});

describe("walls", () => {
  it("stops at a wall but keeps sliding along it", async () => {
    const root = new Node3D();
    root.addChild(floor());
    const wall = new StaticBody3D();
    const ws = new CollisionShape3D();
    ws.shape = { kind: "box", size: [1, 4, 40] };
    wall.position.set(3, 2, 0);
    wall.addChild(ws);
    root.addChild(wall);
    const w = walker();
    root.addChild(w);
    const { run } = await world(root);
    run(1);
    w.velocity.set(4, 0, 2);
    run(1.5);
    expect(w.position.x).toBeLessThan(2.3); // the wall's face is at 2.5
    expect(w.position.x).toBeGreaterThan(1.8);
    expect(w.position.z).toBeGreaterThan(2.5); // still sliding along it
  });
});

describe("mesh colliders (terrain) and raycasts", () => {
  it("a triangle mesh is solid, can be removed, and rays hit it", async () => {
    const root = new Node3D();
    const w = walker(3);
    root.addChild(w);
    const ground = new Node3D();
    root.addChild(ground);
    const { physics, run } = await world(root);
    // a 20×20 square at y = 0, two triangles
    const handle = physics.addMeshCollider(ground, new Float32Array([-10, 0, -10, 10, 0, -10, 10, 0, 10, -10, 0, 10]), new Uint32Array([0, 2, 1, 0, 3, 2]));
    run(1.5);
    expect(w.isOnFloor()).toBe(true);
    const hit = Physics3D.raycast({ x: 2, y: 5, z: 2 }, { x: 2, y: -5, z: 2 });
    expect(hit?.node).toBe(ground);
    expect(hit!.position.y).toBeCloseTo(0, 3);
    expect(hit!.normal.y).toBeCloseTo(1, 3);
    expect(Physics3D.raycast({ x: 50, y: 5, z: 2 }, { x: 50, y: -5, z: 2 })).toBeNull();
    handle.remove();
    run(1);
    expect(w.position.y).toBeLessThan(0); // nothing under it now
  });
});
