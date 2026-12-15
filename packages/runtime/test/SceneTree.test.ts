import { describe, it, expect, vi } from "vitest";
import { Node, Node3D, MeshInstance3D, SceneTree, attachScripts, type ScriptModule } from "../src/index";

class Recorder extends Node {
  static log: string[] = [];
  deltas: number[] = [];
  physics: number[] = [];
  _ready() {
    Recorder.log.push(this.name);
  }
  _process(d: number) {
    this.deltas.push(d);
  }
  _physicsProcess(d: number) {
    this.physics.push(d);
  }
}

function rec(name: string) {
  const r = new Recorder();
  r.name = name;
  return r;
}

describe("SceneTree", () => {
  it("_ready order is children-first", () => {
    Recorder.log = [];
    const root = rec("root");
    const a = rec("A");
    const b = rec("B");
    root.addChild(a);
    a.addChild(b);
    new SceneTree(root, { mode: "play" }).start();
    expect(Recorder.log).toEqual(["B", "A", "root"]);
  });

  it("tick(0.1) calls _process with 0.1", () => {
    const root = rec("root");
    const tree = new SceneTree(root, { mode: "play" });
    tree.start();
    tree.tick(0.1);
    expect(root.deltas).toEqual([0.1]);
  });

  it("tick(1/30) calls _physicsProcess twice with 1/60", () => {
    const root = rec("root");
    const tree = new SceneTree(root, { mode: "play" });
    tree.start();
    tree.tick(1 / 30);
    expect(root.physics.length).toBe(2);
    expect(root.physics[0]).toBeCloseTo(1 / 60);
  });

  it("edit mode calls no hooks", () => {
    Recorder.log = [];
    const root = rec("root");
    const tree = new SceneTree(root, { mode: "edit" });
    tree.start();
    tree.tick(0.1);
    expect(Recorder.log).toEqual([]);
    expect(root.deltas).toEqual([]);
    expect(root.physics).toEqual([]);
  });

  it("throwing _process logs path to errors, other nodes keep ticking, that node is skipped next tick", () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    let calls = 0;
    class Bad extends Node {
      _process() {
        calls++;
        throw new Error("boom");
      }
    }
    const root = rec("root");
    const bad = new Bad();
    bad.name = "Bad";
    root.addChild(bad);
    const tree = new SceneTree(root, { mode: "play" });
    tree.start();
    tree.tick(0.1);
    tree.tick(0.1);
    expect(tree.errors).toHaveLength(1);
    expect(tree.errors[0].path).toBe("/root/Bad");
    expect(calls).toBe(1);
    expect(root.deltas).toEqual([0.1, 0.1]);
    err.mockRestore();
  });
});

describe("attachScripts", () => {
  it("replaces node with script class instance keeping props and children", async () => {
    class Spin extends MeshInstance3D {
      speed = 1;
      _process(d: number) {
        this.rotation.y += this.speed * d;
      }
    }
    const root = new Node();
    root.name = "root";
    const cube = new MeshInstance3D();
    cube.name = "Cube";
    cube.script = "scripts/Spin.ts";
    cube.color = "#00ff00";
    cube.position.set(1, 0, 0);
    const child = new Node();
    child.name = "Kid";
    cube.addChild(child);
    root.addChild(cube);

    const load = async (p: string): Promise<ScriptModule> => {
      expect(p).toBe("scripts/Spin.ts");
      return { default: Spin };
    };
    const out = await attachScripts(root, load);
    const spun = out.getNode("Cube") as Spin;
    expect(spun).toBeInstanceOf(Spin);
    expect(spun.color).toBe("#00ff00");
    expect(spun.position.x).toBe(1);
    expect(spun.script).toBe("scripts/Spin.ts");
    expect(spun.getNode("Kid")).toBe(child);
    expect(root.children).toEqual([spun]);

    const tree = new SceneTree(out, { mode: "play" });
    tree.start();
    tree.tick(0.5);
    expect(spun.rotation.y).toBeCloseTo(0.5);
  });

  it("attachScripts warns on type mismatch and keeps matching props", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    class Mover extends Node3D {
      _process() {}
    }
    const root = new Node();
    root.name = "root";
    const cube = new MeshInstance3D();
    cube.name = "Cube";
    cube.script = "scripts/Mover.ts";
    cube.position.set(2, 0, 0);
    root.addChild(cube);
    const out = await attachScripts(root, async () => ({ default: Mover }));
    const moved = out.getNode("Cube") as Node3D;
    expect(moved).toBeInstanceOf(Mover);
    expect(moved.position.x).toBe(2);
    expect(String(warn.mock.calls[0][0])).toBe(
      'Script "scripts/Mover.ts" extends Node3D but node "Cube" is a MeshInstance3D — some of its settings won\'t carry over.',
    );
    warn.mockRestore();
  });

  it("matching script types don't warn", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    class Spin extends MeshInstance3D {}
    const cube = new MeshInstance3D();
    cube.script = "s.ts";
    await attachScripts(cube, async () => ({ default: Spin }));
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
