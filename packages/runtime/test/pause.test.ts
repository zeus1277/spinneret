import { describe, it, expect } from "vitest";
import { Node, Node2D, SceneTree, RigidBody2D, CollisionShape2D, PhysicsWorld2D, Game, createGameRuntime, serializeScene, deserializeScene } from "../src/index";

class Counter extends Node {
  ticks = 0;
  physics = 0;
  override _process() {
    this.ticks++;
  }
  override _physicsProcess() {
    this.physics++;
  }
}

function setup() {
  const root = new Node();
  const game = new Counter();
  const menu = new Counter();
  menu.processMode = "whenPaused";
  const music = new Counter();
  music.processMode = "always";
  const inherits = new Counter(); // child of menu → follows menu
  menu.addChild(inherits);
  root.addChild(game);
  root.addChild(menu);
  root.addChild(music);
  const tree = new SceneTree(root, { mode: "play" });
  tree.start();
  return { tree, game, menu, music, inherits };
}

describe("pause", () => {
  it("running normally: pausable and always run, whenPaused waits", () => {
    const { tree, game, menu, music } = setup();
    tree.tick(1 / 60);
    expect([game.ticks, menu.ticks, music.ticks]).toEqual([1, 0, 1]);
  });

  it("paused: the game stops, the pause menu and always-nodes run; children inherit", () => {
    const { tree, game, menu, music, inherits } = setup();
    tree.paused = true;
    tree.tick(1 / 60);
    expect([game.ticks, game.physics, menu.ticks, inherits.ticks, music.ticks]).toEqual([0, 0, 1, 1, 1]);
  });

  it("unpausing doesn't run a burst of catch-up physics steps", () => {
    const { tree, game } = setup();
    tree.paused = true;
    for (let i = 0; i < 120; i++) tree.tick(1 / 60);
    tree.paused = false;
    tree.tick(1 / 60);
    expect(game.physics).toBe(1);
  });

  it("physics doesn't move while paused", async () => {
    const root = new Node2D();
    const box = new RigidBody2D();
    const s = new CollisionShape2D();
    s.shape = { kind: "rect", size: [10, 10] };
    box.addChild(s);
    root.addChild(box);
    const physics2d = await PhysicsWorld2D.create();
    physics2d.addTree(root);
    const tree = new SceneTree(root, { mode: "play", physics2d });
    tree.start();
    tree.paused = true;
    for (let i = 0; i < 30; i++) tree.tick(1 / 60);
    expect(box.position.y).toBe(0);
    tree.paused = false;
    for (let i = 0; i < 30; i++) tree.tick(1 / 60);
    expect(box.position.y).toBeGreaterThan(5);
  });

  it("Game.paused controls the running game; processMode is saved", async () => {
    await createGameRuntime({ fetchJSON: async () => null, loadScript: async () => ({ default: Node }), ensurePhysics: async () => {} });
    Game.paused = true;
    expect(Game.paused).toBe(true);
    Game.paused = false;
    const n = new Node();
    n.processMode = "always";
    expect((deserializeScene(serializeScene(n)) as Node).processMode).toBe("always");
  });
});
