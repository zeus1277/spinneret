import { describe, it, expect, vi } from "vitest";
import { loadPlugins, definePlugin, Node2D, Node, createNode, getNodeType, listNodeTypes, CanvasModulate, PointLight2D, collectLighting } from "../src/index";

class Widget extends Node2D {
  static override readonly typeName: string = "Widget";
  size = 3;
}

describe("plugins", () => {
  it("a plugin's main module registers its node types and runs start()", async () => {
    let started = 0;
    const modules: Record<string, unknown> = {
      "plugins/widgets/main.ts": definePlugin({ nodes: [Widget], start: () => void started++ }),
    };
    const r = await loadPlugins([{ id: "widgets", name: "Widgets", version: "1.0.0", main: "main.ts" }], async (p) => modules[p]);
    expect(r.loaded).toEqual(["widgets"]);
    expect(listNodeTypes()).toContain("Widget");
    expect((createNode("Widget") as Widget).size).toBe(3);
    expect(started).toBe(1);
  });

  it("node types written as scripts (Silk or TypeScript) get the plugin's type name", async () => {
    class Script extends Node2D {
      hp = 5;
    }
    const r = await loadPlugins(
      [{ id: "mobs", name: "Mobs", version: "0.1.0", nodes: { Slime: { file: "slime.silk" } } }],
      async (p) => (p === "plugins/mobs/slime.silk" ? { default: Script } : null),
    );
    expect(r.loaded).toEqual(["mobs"]);
    const slime = createNode("Slime") as Node2D & { hp: number };
    expect(slime.typeName).toBe("Slime");
    expect(slime.hp).toBe(5);
    expect(getNodeType("Slime")!.props).toBe(Node2D.props);
  });

  it("a plugin that fails to load is reported by name; the others still load", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await loadPlugins(
      [
        { id: "broken", name: "Broken", version: "1", main: "main.ts" },
        { id: "fine", name: "Fine", version: "1", nodes: { FineNode: { file: "n.ts" } } },
      ],
      async (p) => {
        if (p.startsWith("plugins/broken")) throw new Error("syntax!");
        return { default: class extends Node {} };
      },
    );
    expect(r.loaded).toEqual(["fine"]);
    expect(r.failed[0].id).toBe("broken");
    expect(String(err.mock.calls[0][0])).toContain('Plugin "Broken"');
    err.mockRestore();
  });

  it("two plugins with the same node type: the later wins, with a warning naming both", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    class A extends Node {}
    class B extends Node {}
    await loadPlugins(
      [
        { id: "a", name: "A", version: "1", nodes: { Twin: { file: "t.ts" } } },
        { id: "b", name: "B", version: "1", nodes: { Twin: { file: "t.ts" } } },
      ],
      async (p) => ({ default: p.includes("/a/") ? A : B }),
    );
    expect(createNode("Twin")).toBeInstanceOf(B);
    expect(String(warn.mock.calls[0][0])).toMatch(/Twin.*"A".*"B"|Twin.*A.*B/);
    warn.mockRestore();
  });
});

describe("CanvasModulate.enabled", () => {
  it("a turned-off CanvasModulate doesn't tint the world", () => {
    const root = new Node2D();
    const dark = new CanvasModulate();
    dark.color = "#000000";
    dark.enabled = false;
    root.addChild(dark);
    root.addChild(new PointLight2D());
    expect(collectLighting(root)?.ambient ?? [1, 1, 1]).toEqual([1, 1, 1]);
    dark.enabled = true;
    expect(collectLighting(root)!.ambient).toEqual([0, 0, 0]);
  });
});
