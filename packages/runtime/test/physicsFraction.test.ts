import { describe, it, expect } from "vitest";
import { Camera3D, CharacterBody3D, Game, Node, SceneTree, PHYSICS_STEP, createGameRuntime } from "../src/index";

describe("physicsFraction", () => {
  const tree = () => {
    const t = new SceneTree(new Node(), { mode: "play" });
    t.start();
    return t;
  };

  it("says how far this frame is between two physics steps", () => {
    const t = tree();
    expect(t.physicsFraction).toBe(0);
    t.tick(PHYSICS_STEP);
    expect(t.physicsFraction).toBeCloseTo(0, 5);
    t.tick(PHYSICS_STEP / 2);
    expect(t.physicsFraction).toBeCloseTo(0.5, 5);
    t.tick(PHYSICS_STEP / 2);
    expect(t.physicsFraction).toBeCloseTo(0, 5);
  });

  it("stays between 0 and 1, even after a long freeze", () => {
    const t = tree();
    for (const d of [5, 1 / 144, 1 / 144, 0.2, 1 / 240, 1 / 30]) {
      t.tick(d);
      expect(t.physicsFraction).toBeGreaterThanOrEqual(0);
      expect(t.physicsFraction).toBeLessThanOrEqual(1);
    }
  });

  it("holds still while the game is paused, so the picture doesn't jump", () => {
    const t = tree();
    t.tick(PHYSICS_STEP * 1.5);
    t.paused = true;
    t.tick(PHYSICS_STEP / 3);
    expect(t.physicsFraction).toBeCloseTo(0.5, 5);
  });

  it("is on Game for scripts", async () => {
    const rt = await createGameRuntime({ fetchJSON: async () => ({}) as never, loadScript: async () => ({}) as never, ensurePhysics: async () => {} });
    rt.tree.tick(PHYSICS_STEP * 1.25);
    expect(Game.physicsFraction).toBeCloseTo(0.25, 5);
  });

  it("moves a camera evenly at 144 frames a second (the Help recipe)", async () => {
    class Player extends CharacterBody3D {
      before = this.position.clone();
      _physicsProcess(delta: number) {
        this.before.copy(this.position);
        this.velocity.set(12, 0, 0);
        this.moveAndSlide(delta);
      }
      _process() {
        const cam = this.getNode<Camera3D>("Camera3D")!;
        const behind = this.before.clone().sub(this.position).multiplyScalar(1 - Game.physicsFraction);
        behind.applyQuaternion(this.object3d.quaternion.clone().invert());
        cam.position.set(behind.x, behind.y + 0.7, behind.z);
      }
    }
    const rt = await createGameRuntime({ fetchJSON: async () => ({}) as never, loadScript: async () => ({}) as never, ensurePhysics: async () => {} });
    const p = new Player();
    p.rotation.y = 1; // looking somewhere else than it's going
    const cam = new Camera3D();
    cam.name = "Camera3D";
    p.addChild(cam);
    rt.root.addChild(p);
    let last = 0;
    for (let i = 0; i < 200; i++) {
      rt.tree.tick(1 / 144);
      p.object3d.updateMatrixWorld(true);
      const x = cam.object3d.matrixWorld.elements[12];
      if (i > 5) expect(x - last).toBeCloseTo(12 / 144, 4);
      last = x;
    }
  });
});
