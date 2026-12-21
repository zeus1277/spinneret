import { describe, it, expect, vi, afterEach } from "vitest";
import { Node, Node2D, SceneTree, createGameRuntime, Game, type SceneJSON, type ScriptModule } from "../src/index";

/** Records hook calls so tests can check order and counts. */
const calls: string[] = [];
afterEach(() => {
  calls.length = 0;
});

class Tracked extends Node2D {
  override _ready() {
    calls.push(`ready ${this.name}`);
  }
}

describe("nodes added while the game runs", () => {
  it("get _ready once, children before parents, on the next tick", () => {
    const root = new Node2D();
    const tree = new SceneTree(root, { mode: "play" });
    tree.start();
    const parent = new Tracked();
    parent.name = "Parent";
    const child = new Tracked();
    child.name = "Child";
    parent.addChild(child);
    root.addChild(parent);
    expect(calls).toEqual([]);
    tree.tick(1 / 60);
    expect(calls).toEqual(["ready Child", "ready Parent"]);
    tree.tick(1 / 60);
    // Moving it elsewhere doesn't ready it again.
    root.removeChild(parent);
    root.addChild(parent);
    tree.tick(1 / 60);
    expect(calls).toEqual(["ready Child", "ready Parent"]);
  });
});

describe("absolute node paths", () => {
  it("/root/Name starts at the top of the tree", () => {
    const top = new Node();
    top.name = "root";
    const global = new Node();
    global.name = "Global";
    const scene = new Node2D();
    scene.name = "Level";
    const deep = new Node2D();
    scene.addChild(deep);
    top.addChild(global);
    top.addChild(scene);
    expect(deep.getNode("/root/Global")).toBe(global);
    expect(deep.getNode("/root/Level")).toBe(scene);
    expect(deep.getNode("/nope/Global")).toBeNull();
  });
});

// ---------- a fake project ----------
const scene = (name: string, children: SceneJSON["root"]["children"] = [], script?: string): SceneJSON => ({
  version: 1,
  root: { type: "Node2D", name, props: {}, children, ...(script ? { script } : {}) },
});

const FILES: Record<string, SceneJSON> = {
  "scenes/a.scene.json": scene("A", [], "scripts/A.ts"),
  "scenes/b.scene.json": scene("B", [{ type: "Node2D", name: "Thing", props: {}, children: [] }]),
  "scenes/hud.scene.json": scene("Hud"),
  "scenes/bullet.scene.json": scene("Bullet", [], "scripts/Bullet.ts"),
};

let switchFromProcess = false;
class A extends Node2D {
  override _ready() {
    calls.push("ready A");
  }
  override _process() {
    if (switchFromProcess) {
      switchFromProcess = false;
      void Game.changeScene("scenes/b.scene.json");
    }
  }
}
class Bullet extends Node2D {
  speed = 5;
}
class Global extends Node {
  coins = 0;
  override _ready() {
    calls.push("ready Global");
  }
}
class Broken extends Node {
  override _ready() {
    throw new Error("boom");
  }
}

const SCRIPTS: Record<string, ScriptModule> = {
  "scripts/A.ts": { default: A },
  "scripts/Bullet.ts": { default: Bullet },
  "scripts/Global.ts": { default: Global },
  "scripts/Broken.ts": { default: Broken },
  "scripts/Settings.silk": { default: Global }, // a Silk script compiles to the same kind of module
  "scripts/Tools.js": { default: Global },
};

async function runtime(main: string, autoload = [{ name: "Global", path: "scripts/Global.ts" }, { name: "Hud", path: "scenes/hud.scene.json" }]) {
  const ensurePhysics = vi.fn(async () => {});
  const rt = await createGameRuntime({
    fetchJSON: async (p) => structuredClone(FILES[p]) ?? null,
    loadScript: async (p) => SCRIPTS[p],
    autoload,
    ensurePhysics,
  });
  await rt.changeScene(main);
  rt.tree.start();
  return { rt, ensurePhysics };
}

describe("game runtime", () => {
  it("puts autoloads first under /root, then the scene", async () => {
    const { rt } = await runtime("scenes/a.scene.json");
    expect(rt.root.name).toBe("root");
    expect(rt.root.children.map((c) => c.name)).toEqual(["Global", "Hud", "A"]);
    expect(rt.currentScene?.name).toBe("A");
    expect(Game.autoload<Global>("Global")).toBeInstanceOf(Global);
    expect(rt.currentScene!.getNode("/root/Global")).toBe(Game.autoload("Global"));
    expect(calls).toEqual(["ready Global", "ready A"]);
  });

  it("an autoload can be a Silk or JavaScript script, not only TypeScript", async () => {
    const { rt } = await runtime("scenes/a.scene.json", [{ name: "Settings", path: "scripts/Settings.silk" }, { name: "Tools", path: "scripts/Tools.js" }]);
    expect(rt.root.children.map((c) => c.name)).toEqual(["Settings", "Tools", "A"]);
    expect(Game.autoload("Settings")).toBeInstanceOf(Global);
    expect(Game.autoload("Settings")!.script).toBe("scripts/Settings.silk");
  });

  it("changeScene from a running script swaps after the frame and keeps autoloads", async () => {
    const { rt } = await runtime("scenes/a.scene.json");
    const global = Game.autoload<Global>("Global")!;
    global.coins = 3;
    switchFromProcess = true;
    rt.tree.tick(1 / 60);
    await new Promise((r) => setTimeout(r, 0));
    rt.tree.tick(1 / 60);
    expect(rt.root.children.map((c) => c.name)).toEqual(["Global", "Hud", "B"]);
    expect(Game.currentScene?.getNode("Thing")).toBeTruthy();
    expect(Game.autoload<Global>("Global")).toBe(global);
    expect(global.coins).toBe(3);
    expect(calls.filter((c) => c === "ready Global")).toHaveLength(1);
  });

  it("reloadScene gives a fresh copy", async () => {
    const { rt } = await runtime("scenes/b.scene.json");
    const before = rt.currentScene;
    await Game.reloadScene();
    expect(rt.currentScene).not.toBe(before);
    expect(rt.currentScene?.name).toBe("B");
    expect(rt.root.children).toHaveLength(3);
  });

  it("instantiate builds a scene with its scripts, ready to add", async () => {
    const { rt, ensurePhysics } = await runtime("scenes/b.scene.json");
    const b = await Game.instantiate("scenes/bullet.scene.json");
    expect(b).toBeInstanceOf(Bullet);
    expect(ensurePhysics).toHaveBeenCalledWith(b);
    rt.currentScene!.addChild(b);
    rt.tree.tick(1 / 60);
    expect(b.isInside(rt.root)).toBe(true);
  });

  it("an autoload that throws is reported and the game still runs", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const { rt } = await runtime("scenes/a.scene.json", [{ name: "Broken", path: "scripts/Broken.ts" }]);
    expect(rt.tree.errors.map((e) => e.path)).toEqual(["/root/Broken"]);
    expect(calls).toContain("ready A");
    err.mockRestore();
  });

  it("a missing scene is a clear error", async () => {
    const { rt } = await runtime("scenes/b.scene.json");
    await expect(rt.changeScene("scenes/missing.scene.json")).rejects.toThrow(/missing\.scene\.json/);
    expect(rt.currentScene?.name).toBe("B");
  });
});

describe("changeScene with a fade", () => {
  it("fades to a colour, swaps the scene, fades back, then tidies up", async () => {
    const { rt } = await runtime("scenes/a.scene.json");
    const done = Game.changeScene("scenes/b.scene.json", { fade: 0.4, color: "#ffffff" });
    const overlay = () => rt.root.children.find((c) => c.name === "__SceneFade") as unknown as { opacity: number; color: string } | undefined;
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
    for (let i = 0; i < 6; i++) rt.tree.tick(1 / 60);
    expect(overlay()?.color).toBe("#ffffff");
    expect(overlay()!.opacity).toBeGreaterThan(0);
    expect(overlay()!.opacity).toBeLessThan(1);
    expect(rt.currentScenePath).toBe("scenes/a.scene.json"); // still fading out
    for (let i = 0; i < 60; i++) {
      rt.tree.tick(1 / 60);
      await new Promise((r) => setTimeout(r, 0));
    }
    await done;
    expect(rt.currentScenePath).toBe("scenes/b.scene.json");
    expect(overlay()).toBeUndefined();
  });

  it("without a fade it swaps straight away, as before", async () => {
    const { rt } = await runtime("scenes/a.scene.json");
    await Game.changeScene("scenes/b.scene.json");
    expect(rt.currentScenePath).toBe("scenes/b.scene.json");
  });
});
