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

function box(size: [number, number, number], at: [number, number, number], tiltDegrees = 0) {
  const body = new StaticBody3D();
  const shape = new CollisionShape3D();
  shape.shape = { kind: "box", size };
  body.position.set(...at);
  body.rotation.x = (tiltDegrees * Math.PI) / 180;
  body.addChild(shape);
  return body;
}

/** Height of the capsule's feet. */
function feet(w: Walker) {
  const s = w.children.find((c) => c instanceof CollisionShape3D) as CollisionShape3D;
  return w.position.y + s.position.y - s.shape.size[1] / 2;
}

describe("floor slope", () => {
  it("points straight up on flat ground and in the air", async () => {
    const root = new Node3D();
    root.addChild(floor());
    const w = walker();
    root.addChild(w);
    const { run } = await world(root);
    run(0.1);
    expect(w.getFloorNormal().toArray()).toEqual([0, 1, 0]);
    run(1.5);
    expect(w.getFloorNormal().y).toBeCloseTo(1, 3);
  });

  it("leans with a 20 degree ramp, standing on it and running down it", async () => {
    const root = new Node3D();
    root.addChild(box([10, 1, 40], [0, 0, 0], 20)); // turned about x: downhill is +z
    const w = walker(2);
    root.addChild(w);
    const { run } = await world(root);
    run(1);
    expect(w.isOnFloor()).toBe(true);
    expect(w.getFloorNormal().y).toBeCloseTo(Math.cos((20 * Math.PI) / 180), 2);
    expect(w.getFloorNormal().z).toBeCloseTo(Math.sin((20 * Math.PI) / 180), 2);
    w.velocity.z = 10;
    run(0.5);
    expect(w.isOnFloor()).toBe(true);
    expect(w.getFloorNormal().z).toBeCloseTo(Math.sin((20 * Math.PI) / 180), 2);
  });

  it("gives each caller its own copy", async () => {
    const w = walker();
    w.getFloorNormal().set(9, 9, 9);
    expect(w.getFloorNormal().toArray()).toEqual([0, 1, 0]);
  });
});

describe("crouching (setHeight)", () => {
  it("shrinks and grows with the feet staying put, and stays on the floor", async () => {
    const root = new Node3D();
    root.addChild(floor());
    const w = walker();
    root.addChild(w);
    const { run } = await world(root);
    run(1.5);
    const before = feet(w), y = w.position.y;
    expect(w.setHeight(1.1)).toBe(true);
    expect(feet(w)).toBeCloseTo(before, 5);
    run(0.5);
    expect(Math.abs(feet(w) - before)).toBeLessThan(0.03);
    expect(w.isOnFloor()).toBe(true);
    expect(w.setHeight(1.8)).toBe(true);
    run(0.5);
    expect(w.position.y).toBeCloseTo(y, 1);
    expect(Math.abs(feet(w) - before)).toBeLessThan(0.03);
  });

  it("fits under a low roof crouched, and can't stand up until it's out", async () => {
    const root = new Node3D();
    root.addChild(floor());
    root.addChild(box([6, 1, 4], [0, 1.8, 5])); // its underside is 1.3 m up, from z = 3 to 7
    const w = walker(1);
    root.addChild(w);
    const { run } = await world(root);
    run(1);
    w.velocity.z = 4;
    run(1);
    expect(w.position.z).toBeLessThan(3); // too tall to get in
    expect(w.setHeight(1.1)).toBe(true);
    w.velocity.z = 4;
    run(1);
    expect(w.position.z).toBeGreaterThan(3.5);
    w.velocity.z = 0;
    expect(w.setHeight(1.8)).toBe(false);
    expect((w.children[0] as CollisionShape3D).shape.size[1]).toBeCloseTo(1.1);
    w.velocity.z = 4;
    run(1.5);
    expect(w.position.z).toBeGreaterThan(7.5);
    expect(w.setHeight(1.8)).toBe(true);
  });

  it("can stand up on a ramp and next to a wall", async () => {
    const root = new Node3D();
    root.addChild(box([10, 1, 40], [0, 0, 0], 20));
    root.addChild(box([1, 20, 40], [1.5, 0, 0])); // its face is at x = 1
    const w = walker(2);
    root.addChild(w);
    const { run } = await world(root);
    run(1);
    w.velocity.x = 4;
    run(0.5); // pressed against the wall
    expect(w.setHeight(1.1)).toBe(true);
    run(0.3);
    expect(w.setHeight(1.8)).toBe(true);
  });

  it("works before the game starts, and refuses heights that make no sense", async () => {
    const root = new Node3D();
    root.addChild(floor());
    const w = walker();
    root.addChild(w);
    expect(w.setHeight(1.1)).toBe(true);
    for (const bad of [0, -1, NaN, Infinity]) expect(w.setHeight(bad)).toBe(false);
    const { run } = await world(root);
    run(1.5);
    expect(Math.abs(feet(w))).toBeLessThan(0.05); // physics uses the shorter capsule
  });
});

describe("staying on the floor", () => {
  it("lands on top of the floor from any height and stays there, tall or crouched", async () => {
    for (const from of [1, 1.2, 2, 3, 3.3, 8, 20])
      for (const height of [1.8, 1.1]) {
        const root = new Node3D();
        root.addChild(floor());
        const w = walker(from);
        root.addChild(w);
        const { run, physics } = await world(root);
        run(3);
        w.setHeight(height);
        run(3);
        expect(w.isOnFloor(), `dropped from ${from}, ${height} tall`).toBe(true);
        expect(feet(w)).toBeGreaterThan(0);
        expect(feet(w)).toBeLessThan(0.04);
        physics.dispose();
      }
  });

  it("runs level on flat ground: no bobbing", async () => {
    for (const speed of [5, 12]) {
      const root = new Node3D();
      root.addChild(box([400, 1, 400], [0, -0.5, 0]));
      const w = walker(1.2);
      root.addChild(w);
      const { run, physics } = await world(root);
      run(1);
      let low = 9, high = -9;
      for (let i = 0; i < 300; i++) {
        w.velocity.x = speed;
        run(1 / 60);
        low = Math.min(low, w.position.y);
        high = Math.max(high, w.position.y);
        expect(w.isOnFloor()).toBe(true);
      }
      expect(high - low).toBeLessThan(0.005);
      expect(w.position.x).toBeGreaterThan(speed * 4.9);
      physics.dispose();
    }
  });

  it("stays down running downhill and over the top of a ramp, but a jump leaves the ground", async () => {
    const root = new Node3D();
    root.addChild(box([10, 1, 40], [0, 0, 0], 20));
    const w = walker(8);
    w.position.z = -14;
    root.addChild(w);
    const { run } = await world(root);
    run(1.5);
    w.velocity.z = 12;
    for (let i = 0; i < 60; i++) {
      w.velocity.z = 12;
      run(1 / 60);
      expect(w.isOnFloor()).toBe(true);
    }
    const y = w.position.y;
    w.velocity.set(0, 7, 0);
    run(0.1);
    expect(w.isOnFloor()).toBe(false);
    expect(w.position.y).toBeGreaterThan(y + 0.4);
  });

  it("walking off a high edge falls instead of sticking", async () => {
    const root = new Node3D();
    root.addChild(floor());
    root.addChild(box([4, 3, 4], [0, 1.5, 0]));
    const w = walker(4.2);
    root.addChild(w);
    const { run } = await world(root);
    run(1);
    expect(feet(w)).toBeGreaterThan(2.9);
    w.velocity.x = 5;
    run(0.6);
    expect(w.isOnFloor()).toBe(false);
    run(1.5);
    expect(feet(w)).toBeGreaterThan(0);
    expect(feet(w)).toBeLessThan(0.04);
  });
});
