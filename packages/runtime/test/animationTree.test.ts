import { describe, it, expect, vi } from "vitest";
import { AnimationTree, Node, Node2D, SceneTree, Signal, serializeScene, deserializeScene, type StateMachine } from "../src/index";

class FakeTarget extends Node {
  played: string[] = [];
  playing = false;
  readonly animationFinished = new Signal<[string]>();
  play(name?: string) {
    this.played.push(name ?? "");
    this.playing = true;
  }
  stop() {
    this.playing = false;
  }
  animationNames() {
    return ["idle", "run", "jump", "hurt"];
  }
  isPlaying() {
    return this.playing;
  }
  finish(name: string) {
    this.playing = false;
    this.animationFinished.emit(name);
  }
}

const MACHINE: StateMachine = {
  start: "idle",
  states: [
    { name: "idle", animation: "idle", x: 0, y: 0 },
    { name: "run", animation: "run", x: 200, y: 0 },
    { name: "jump", animation: "jump", x: 100, y: 120 },
    { name: "hurt", animation: "hurt", x: 100, y: -120 },
  ],
  transitions: [
    { from: "idle", to: "run", condition: "moving" },
    { from: "run", to: "idle", condition: "!moving" },
    { from: "idle", to: "jump", condition: "jumping && !hurt" },
    { from: "jump", to: "idle", atEnd: true },
    { from: "*", to: "hurt", condition: "hurt" },
    { from: "hurt", to: "idle", condition: "!hurt" },
    { from: "run", to: "jump" }, // no condition and not atEnd → ignored
  ],
};

function setup(targetPath = "../Sprite") {
  const root = new Node2D();
  const target = new FakeTarget();
  target.name = "Sprite";
  const at = new AnimationTree();
  at.name = "AnimationTree";
  at.target = targetPath;
  at.machine = structuredClone(MACHINE);
  root.addChild(target);
  root.addChild(at);
  const tree = new SceneTree(root, { mode: "play" });
  tree.start();
  return { root, target, at, tree };
}

describe("AnimationTree", () => {
  it("starts in the start state and plays its animation", () => {
    const { target, at } = setup();
    expect(at.currentState).toBe("idle");
    expect(target.played).toEqual(["idle"]);
  });

  it("follows conditions (with ! for false)", () => {
    const { target, at, tree } = setup();
    at.set("moving", true);
    tree.tick(1 / 60);
    expect(at.currentState).toBe("run");
    at.set("moving", false);
    tree.tick(1 / 60);
    expect(at.currentState).toBe("idle");
    expect(target.played).toEqual(["idle", "run", "idle"]);
  });

  it("combines terms with &&", () => {
    const { at, tree } = setup();
    at.set("jumping", true);
    at.set("hurt", false);
    tree.tick(1 / 60);
    expect(at.currentState).toBe("jump");
  });

  it("'any state' transitions work from anywhere", () => {
    const { at, tree } = setup();
    at.set("moving", true);
    tree.tick(1 / 60);
    at.set("hurt", true);
    tree.tick(1 / 60);
    expect(at.currentState).toBe("hurt");
  });

  it("'at end' waits for the animation to finish, once", () => {
    const { target, at, tree } = setup();
    const changed = vi.fn();
    at.stateChanged.connect(changed);
    at.travel("jump");
    tree.tick(1 / 60);
    expect(at.currentState).toBe("jump");
    target.finish("jump");
    tree.tick(1 / 60);
    expect(at.currentState).toBe("idle");
    tree.tick(1 / 60);
    expect(changed.mock.calls).toEqual([
      ["idle", "jump"],
      ["jump", "idle"],
    ]);
  });

  it("only one transition per frame; unconditional non-atEnd ones are ignored", () => {
    const { at, tree } = setup();
    at.set("moving", true);
    tree.tick(1 / 60);
    tree.tick(1 / 60);
    expect(at.currentState).toBe("run");
  });

  it("lists the parameters its conditions use", () => {
    const { at } = setup();
    expect(at.parameterNames().sort()).toEqual(["hurt", "jumping", "moving"]);
  });

  it("a missing target warns once and doesn't crash", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { at, tree } = setup("../Nope");
    at.set("moving", true);
    expect(() => {
      tree.tick(1 / 60);
      tree.tick(1 / 60);
    }).not.toThrow();
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it("saves its state machine", () => {
    const { root } = setup();
    const copy = deserializeScene(serializeScene(root));
    const at = copy.children.find((c) => c instanceof AnimationTree) as AnimationTree;
    expect(at.machine).toEqual(MACHINE);
    expect(at.target).toBe("../Sprite");
  });
});
