import { describe, it, expect } from "vitest";
import {
  Node,
  Node2D,
  Sprite2D,
  StaticBody2D,
  RigidBody2D,
  CharacterBody2D,
  Area2D,
  CollisionShape2D,
  PhysicsWorld2D,
  SceneTree,
  sceneHas2DPhysics,
} from "../src/index";

function shape(kind: "rect" | "circle" | "capsule", w: number, h: number, y = 0) {
  const s = new CollisionShape2D();
  s.shape = { kind, size: [w, h] };
  s.position.y = y;
  return s;
}

/** A floor whose top edge is at y = 200. */
function floor(width = 2000) {
  const f = new StaticBody2D();
  f.name = "Floor";
  f.position.set(0, 200);
  f.addChild(shape("rect", width, 40, 20));
  return f;
}

function wall(x: number) {
  const w = new StaticBody2D();
  w.name = "Wall";
  w.position.set(x, 100);
  w.addChild(shape("rect", 20, 400));
  return w;
}

async function world(root: Node) {
  const physics2d = await PhysicsWorld2D.create();
  physics2d.addTree(root);
  const tree = new SceneTree(root, { mode: "play", physics2d });
  tree.start();
  return {
    tree,
    run(seconds: number) {
      for (let t = 0; t < seconds; t += 1 / 60) tree.tick(1 / 60);
    },
  };
}

describe("2D physics", () => {
  it("a script can move a CharacterBody2D by setting its position (a respawn), and it stays there", async () => {
    const root = new Node2D();
    class Walker extends CharacterBody2D {
      _physicsProcess(delta: number) {
        this.moveAndSlide(delta);
      }
    }
    const hero = new Walker();
    hero.addChild(shape("circle", 8, 8));
    root.addChild(hero);
    const w = await world(root);
    hero.velocity = { x: 30, y: 0 };
    w.run(0.2);
    hero.velocity = { x: 0, y: 0 };
    hero.position.set(500, 300); // respawn
    w.run(0.1);
    expect(hero.position.x).toBeCloseTo(500, 0);
    expect(hero.position.y).toBeCloseTo(300, 0);
    hero.velocity = { x: 60, y: 0 };
    w.run(0.5);
    expect(hero.position.x).toBeGreaterThan(520); // and moves on from there
  });

  it("rigid box falls and rests on the floor", async () => {
    const root = new Node2D();
    root.addChild(floor());
    const box = new RigidBody2D();
    box.position.set(0, 0);
    box.addChild(shape("rect", 20, 20));
    root.addChild(box);
    (await world(root)).run(3);
    expect(box.position.y).toBeGreaterThan(188);
    expect(box.position.y).toBeLessThan(191);
  });

  it("character falls, lands → isOnFloor and stops falling", async () => {
    const root = new Node2D();
    root.addChild(floor());
    const ch = new CharacterBody2D();
    ch.addChild(shape("rect", 16, 32));
    root.addChild(ch);
    const fallen: boolean[] = [];
    class Gravity extends Node {
      _physicsProcess(dt: number) {
        ch.velocity.y += 980 * dt;
        ch.moveAndSlide();
        fallen.push(ch.isOnFloor());
      }
    }
    root.addChild(new Gravity());
    (await world(root)).run(2);
    expect(ch.isOnFloor()).toBe(true);
    expect(ch.velocity.y).toBe(0);
    expect(ch.position.y).toBeGreaterThan(182);
    expect(ch.position.y).toBeLessThan(185);
    expect(fallen[0]).toBe(false);
  });

  it("walking into a wall stops sideways and reports isOnWall", async () => {
    const root = new Node2D();
    root.addChild(floor());
    root.addChild(wall(100));
    const ch = new CharacterBody2D();
    ch.position.set(0, 184);
    ch.addChild(shape("rect", 16, 32));
    root.addChild(ch);
    let hitWall = false;
    class Walk extends Node {
      _physicsProcess(dt: number) {
        ch.velocity.x = 200;
        ch.velocity.y += 980 * dt;
        ch.moveAndSlide();
        hitWall ||= ch.isOnWall();
      }
    }
    root.addChild(new Walk());
    (await world(root)).run(2);
    expect(ch.position.x).toBeLessThan(83);
    expect(ch.position.x).toBeGreaterThan(80);
    expect(hitWall).toBe(true);
  });

  it("jumping leaves the floor", async () => {
    const root = new Node2D();
    root.addChild(floor());
    const ch = new CharacterBody2D();
    ch.position.set(0, 184);
    ch.addChild(shape("rect", 16, 32));
    root.addChild(ch);
    let frame = 0;
    let lowest = Infinity;
    class Jump extends Node {
      _physicsProcess(dt: number) {
        ch.velocity.y += 980 * dt;
        if (frame++ === 10 && ch.isOnFloor()) ch.velocity.y = -400;
        ch.moveAndSlide();
        lowest = Math.min(lowest, ch.position.y);
      }
    }
    root.addChild(new Jump());
    (await world(root)).run(0.5);
    expect(lowest).toBeLessThan(140);
  });

  it("Area2D reports a body entering and leaving once each", async () => {
    const root = new Node2D();
    const area = new Area2D();
    area.position.set(100, 0);
    area.addChild(shape("circle", 20, 20));
    root.addChild(area);
    const ch = new CharacterBody2D();
    ch.addChild(shape("rect", 10, 10));
    root.addChild(ch);
    const events: string[] = [];
    area.bodyEntered.connect((b) => events.push(`in:${b.name}`));
    area.bodyExited.connect((b) => events.push(`out:${b.name}`));
    ch.name = "Hero";
    class Move extends Node {
      _physicsProcess() {
        ch.velocity.x = 300;
        ch.moveAndSlide();
      }
    }
    root.addChild(new Move());
    (await world(root)).run(1);
    expect(events).toEqual(["in:Hero", "out:Hero"]);
  });

  it("rigid body impulse and lockRotation", async () => {
    const root = new Node2D();
    const b = new RigidBody2D();
    b.gravityScale = 0;
    b.lockRotation = true;
    b.addChild(shape("circle", 10, 10));
    root.addChild(b);
    const w = await world(root);
    b.applyImpulse([200 * b.mass, 0]);
    w.run(0.5);
    expect(b.position.x).toBeGreaterThan(80);
    expect(b.linearVelocity.x).toBeGreaterThan(150);
    expect(b.rotation).toBe(0);
  });

  it("sceneHas2DPhysics only for scenes with 2D bodies", () => {
    const root = new Node2D();
    root.addChild(new Sprite2D());
    expect(sceneHas2DPhysics(root)).toBe(false);
    root.addChild(floor());
    expect(sceneHas2DPhysics(root)).toBe(true);
  });

  it("queueFree removes a node at the end of the frame and its physics body with it", async () => {
    const root = new Node2D();
    const area = new Area2D();
    area.name = "Coin";
    area.position.set(50, 0);
    area.addChild(shape("circle", 20, 20));
    root.addChild(area);
    const ch = new CharacterBody2D();
    ch.name = "Hero";
    ch.addChild(shape("rect", 10, 10));
    root.addChild(ch);
    let hits = 0;
    area.bodyEntered.connect(() => {
      hits++;
      area.queueFree();
      expect(area.parent).toBe(root); // still there until the frame ends
    });
    class Move extends Node {
      _physicsProcess() {
        ch.velocity.x = ch.position.x < 120 ? 300 : -300;
        ch.moveAndSlide();
      }
    }
    root.addChild(new Move());
    (await world(root)).run(2);
    expect(area.parent).toBeNull();
    expect(hits).toBe(1);
  });
});

describe("2D physics with nodes added and removed while running", () => {
  function box() {
    const b = new RigidBody2D();
    b.position.set(0, 0);
    b.addChild(shape("rect", 20, 20));
    return b;
  }

  it("a floor added after start is collided with", async () => {
    const root = new Node2D();
    const b = box();
    root.addChild(b);
    const { run } = await world(root);
    root.addChild(floor());
    run(2);
    expect(b.position.y).toBeGreaterThan(180);
    expect(b.position.y).toBeLessThan(195);
  });

  it("a removed floor stops colliding, and works again when re-added", async () => {
    const root = new Node2D();
    const f = floor();
    root.addChild(f);
    const b = box();
    root.addChild(b);
    const { run } = await world(root);
    run(1.5);
    expect(b.position.y).toBeLessThan(195);
    root.removeChild(f);
    run(0.5);
    expect(b.position.y).toBeGreaterThan(220);
    // Put it back below the box: it lands again.
    f.position.set(0, b.position.y + 60);
    root.addChild(f);
    const landing = b.position.y + 60;
    run(2);
    expect(b.position.y).toBeLessThan(landing);
  });
});

describe("moving static bodies", () => {
  it("a StaticBody2D moved by a script takes its collision with it", async () => {
    const root = new Node2D();
    const f = floor(100); // 100 px wide, under x = 0
    root.addChild(f);
    const b = new RigidBody2D();
    b.position.set(300, 0);
    b.addChild(shape("rect", 20, 20));
    root.addChild(b);
    const { run } = await world(root);
    run(0.1);
    f.position.x = 300; // slide the platform under the box
    run(1.5);
    expect(b.position.y).toBeLessThan(195);
    expect(b.position.y).toBeGreaterThan(180);
  });
});

describe("collision layers and masks", () => {
  it("a body whose layer isn't in the floor's mask falls through it", async () => {
    const root = new Node2D();
    const f = floor();
    root.addChild(f);
    const ghost = new RigidBody2D();
    ghost.collisionLayer = 0b10; // layer 2
    ghost.addChild(shape("rect", 20, 20));
    root.addChild(ghost);
    const { run } = await world(root);
    run(1.5);
    expect(ghost.position.y).toBeGreaterThan(260);
  });

  it("characters and areas respect masks too", async () => {
    const root = new Node2D();
    const f = floor();
    f.collisionLayer = 0b100; // layer 3
    root.addChild(f);
    const c = new CharacterBody2D();
    c.addChild(shape("rect", 10, 10));
    root.addChild(c);
    const zone = new Area2D();
    zone.collisionMask = 0b100; // only sees layer 3
    zone.position.set(0, 100);
    zone.addChild(shape("rect", 400, 400));
    root.addChild(zone);
    const seen: string[] = [];
    zone.bodyEntered.connect((b) => seen.push(b.name));
    const tree = new SceneTree(root, { mode: "play", physics2d: await (async () => {
      const p = await PhysicsWorld2D.create();
      p.addTree(root);
      return p;
    })() });
    tree.start();
    for (let i = 0; i < 90; i++) {
      c.velocity.y += 980 / 60;
      c.moveAndSlide(1 / 60);
      tree.tick(1 / 60);
    }
    expect(c.position.y).toBeGreaterThan(220); // fell through the layer-3 floor
    expect(seen).not.toContain(c.name); // the area ignores layer 1
  });
});

describe("area queries", () => {
  it("lists overlapping bodies and reports other areas", async () => {
    const root = new Node2D();
    const a = new Area2D();
    a.name = "A";
    a.addChild(shape("rect", 100, 100));
    const b = new Area2D();
    b.name = "B";
    b.position.set(20, 0);
    b.addChild(shape("rect", 100, 100));
    const box = new StaticBody2D();
    box.name = "Box";
    box.addChild(shape("rect", 10, 10));
    root.addChild(a);
    root.addChild(b);
    root.addChild(box);
    const areas: string[] = [];
    a.areaEntered.connect((other) => areas.push(other.name));
    const { run } = await world(root);
    run(0.1);
    expect(a.getOverlappingBodies().map((n) => n.name)).toEqual(["Box"]);
    expect(a.getOverlappingAreas().map((n) => n.name)).toEqual(["B"]);
    expect(areas).toEqual(["B"]);
    b.position.set(500, 0);
    run(0.1);
    expect(a.getOverlappingAreas()).toEqual([]);
  });
});

describe("raycasts", () => {
  it("Physics2D.raycast finds the first thing along a line", async () => {
    const { Physics2D, RayCast2D } = await import("../src/index");
    const root = new Node2D();
    const f = floor();
    root.addChild(f);
    const ray = new RayCast2D();
    ray.position.set(5, 100);
    ray.targetPosition = [0, 200];
    root.addChild(ray);
    const { run } = await world(root);
    run(0.05);
    const hit = Physics2D.raycast({ x: 5, y: 0 }, { x: 5, y: 400 });
    expect(hit?.node).toBe(f);
    expect(hit!.point.y).toBeCloseTo(200, 0);
    expect(hit!.normal.y).toBeCloseTo(-1);
    expect(Physics2D.raycast({ x: 5, y: 0 }, { x: 5, y: 400 }, { exclude: [f] })).toBeNull();
    expect(Physics2D.raycast({ x: 5, y: 0 }, { x: 5, y: 400 }, { mask: 0b10 })).toBeNull();
    expect(Physics2D.pointQuery({ x: 0, y: 210 })).toEqual([f]);
    expect(ray.isColliding()).toBe(true);
    expect(ray.getCollider()).toBe(f);
    expect(ray.getCollisionPoint()!.y).toBeCloseTo(200, 0);
  });
});

describe("one-way platforms", () => {
  /** A thin platform whose top is at y = 100, from x -50 to 50. */
  function platform() {
    const p = new StaticBody2D();
    p.name = "Platform";
    p.position.set(0, 104);
    const s = shape("rect", 100, 8);
    s.oneWay = true;
    p.addChild(s);
    return p;
  }
  async function setup() {
    const root = new Node2D();
    root.addChild(floor());
    const plat = platform();
    root.addChild(plat);
    const c = new CharacterBody2D();
    c.addChild(shape("rect", 10, 10));
    root.addChild(c);
    const { tree } = await world(root);
    const step = (vy?: number) => {
      if (vy !== undefined) c.velocity.y = vy;
      else c.velocity.y += 980 / 60;
      c.moveAndSlide(1 / 60);
      tree.tick(1 / 60);
    };
    return { c, plat, step, root, tree };
  }

  it("a character jumps up through it and lands on top", async () => {
    const { c, step } = await setup();
    c.position.set(0, 190); // standing on the floor below
    step(0);
    step(-600); // jump
    for (let i = 0; i < 20; i++) step();
    expect(c.position.y).toBeLessThan(100); // went above the platform
    for (let i = 0; i < 80; i++) step();
    expect(c.position.y).toBeGreaterThan(90);
    expect(c.position.y).toBeLessThan(100); // standing on top (centre 5 px above y=100)
    expect(c.isOnFloor()).toBe(true);
  });

  it("dropThrough lets the character fall through", async () => {
    const { c, step } = await setup();
    c.position.set(0, 80);
    for (let i = 0; i < 30; i++) step();
    expect(c.position.y).toBeLessThan(100);
    c.dropThrough();
    for (let i = 0; i < 60; i++) step();
    expect(c.position.y).toBeGreaterThan(180);
  });

  it("a rigid body lands on it from above", async () => {
    const root = new Node2D();
    root.addChild(floor());
    root.addChild(platform());
    const b = new RigidBody2D();
    b.position.set(0, 40);
    b.lockRotation = true;
    b.addChild(shape("rect", 10, 10));
    root.addChild(b);
    const { run } = await world(root);
    run(1.5);
    expect(b.position.y).toBeLessThan(100);
    expect(b.position.y).toBeGreaterThan(90);
  });
});

describe("riding moving platforms", () => {
  it("a character standing on a moving StaticBody2D goes with it", async () => {
    const root = new Node2D();
    const plat = new StaticBody2D();
    plat.position.set(0, 104);
    plat.addChild(shape("rect", 200, 8));
    root.addChild(plat);
    const c = new CharacterBody2D();
    c.position.set(0, 90);
    c.addChild(shape("rect", 10, 10));
    root.addChild(c);
    const { tree } = await world(root);
    const step = () => {
      c.velocity.y += 980 / 60;
      c.velocity.x = 0;
      c.moveAndSlide(1 / 60);
      tree.tick(1 / 60);
    };
    for (let i = 0; i < 30; i++) step();
    expect(c.isOnFloor()).toBe(true);
    for (let i = 0; i < 60; i++) {
      plat.position.x += 1; // 60 px over a second
      step();
    }
    expect(c.position.x).toBeGreaterThan(50);
    expect(c.isOnFloor()).toBe(true);
  });
});
