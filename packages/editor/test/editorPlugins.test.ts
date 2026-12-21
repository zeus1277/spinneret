/** Editor plugins: plugins that add file editors and menu items to the Spinneret editor itself. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { defineEditorPlugin, editorFor, pluginMenuItems, clearEditorPlugins, registerEditorPlugin, loadEditorPlugins, editorIconFor } from "../src/plugins/editorApi";
import { buildMenus, type MenuContext } from "../src/menus";

const Dummy = () => null;
beforeEach(() => clearEditorPlugins());

describe("editor plugins", () => {
  it("a plugin's file editor opens its files; other files aren't its", () => {
    const plugin = defineEditorPlugin({
      fileEditors: [{ extension: ".loom", name: "Loom model", icon: "🧶", component: Dummy }],
      menuItems: [{ label: "Loom → New model…", run: vi.fn() }],
    });
    registerEditorPlugin("loom", plugin);
    expect(editorFor("models/rock.loom")?.name).toBe("Loom model");
    expect(editorFor("models/rock.loom")?.plugin).toBe("loom");
    expect(editorFor("MODELS/ROCK.LOOM")?.name).toBe("Loom model");
    expect(editorFor("scripts/a.silk")).toBeNull();
    expect(editorIconFor("a.loom")).toBe("🧶");
    expect(pluginMenuItems().map((m) => m.label)).toEqual(["Loom → New model…"]);
  });

  it("defineEditorPlugin checks what it's given", () => {
    expect(() => defineEditorPlugin({ fileEditors: [{ extension: "loom", name: "x", component: Dummy }] })).toThrow(/start with a dot/);
    expect(() => defineEditorPlugin({ fileEditors: [{ extension: ".loom", name: "x" } as never] })).toThrow(/component/);
  });

  it("loads the editor module of each plugin that's on and has one; a broken one is reported, not fatal", async () => {
    const good = defineEditorPlugin({ fileEditors: [{ extension: ".loom", name: "Loom", component: Dummy }] });
    const load = vi.fn(async (path: string) => {
      if (path === "plugins/loom/editor.tsx") return { default: good };
      if (path === "plugins/bad/editor.tsx") throw new Error("syntax error");
      return { default: { not: "a plugin" } };
    });
    const r = await loadEditorPlugins(
      [
        { id: "loom", name: "Loom", version: "1", editor: "editor.tsx", enabled: true },
        { id: "off", name: "Off", version: "1", editor: "editor.tsx", enabled: false },
        { id: "nodes-only", name: "Nodes", version: "1", main: "main.ts", enabled: true },
        { id: "bad", name: "Bad", version: "1", editor: "editor.tsx", enabled: true },
        { id: "odd", name: "Odd", version: "1", editor: "editor.tsx", enabled: true },
      ],
      load,
    );
    expect(load.mock.calls.map((c) => c[0])).toEqual(["plugins/loom/editor.tsx", "plugins/bad/editor.tsx", "plugins/odd/editor.tsx"]);
    expect(r.loaded).toEqual(["loom"]);
    expect(r.failed.map((f) => f.id)).toEqual(["bad", "odd"]);
    expect(r.failed[1].error).toMatch(/defineEditorPlugin/);
    expect(editorFor("a.loom")?.plugin).toBe("loom");
  });

  it("loading again replaces what was there (turning a plugin off removes its editor)", async () => {
    const p = defineEditorPlugin({ fileEditors: [{ extension: ".loom", name: "Loom", component: Dummy }], menuItems: [{ label: "New model", run: () => {} }] });
    await loadEditorPlugins([{ id: "loom", name: "Loom", version: "1", editor: "editor.tsx", enabled: true }], async () => ({ default: p }));
    await loadEditorPlugins([{ id: "loom", name: "Loom", version: "1", editor: "editor.tsx", enabled: false }], async () => ({ default: p }));
    expect(editorFor("a.loom")).toBeNull();
    expect(pluginMenuItems()).toEqual([]);
  });

  it("plugin menu items show in the Plugins menu and get the editor's tools", () => {
    const run = vi.fn();
    registerEditorPlugin("loom", defineEditorPlugin({ menuItems: [{ label: "Loom → New model…", run }] }));
    const f = () => vi.fn();
    const ctx: MenuContext = {
      hasProject: true, canUndo: false, canRedo: false, hasSelection: false, plugins: [{ id: "loom", name: "Loom", enabled: true }],
      save: f(), newScene: f(), backToProjects: f(), exportGame: f(), undo: f(), redo: f(), duplicate: f(), deleteNode: f(), addNode: f(),
      levelScript: f(), playScene: f(), play: f(), setMainScene: f(), openSettings: f(), openPlugins: f(), togglePlugin: f(),
      showBottom: f(), showView: f(), openHelp: f(),
      pluginItems: pluginMenuItems(),
      runPluginItem: f(),
    };
    const menu = buildMenus(ctx).find((m) => m.label === "Plugins")!;
    const it = menu.items.find((i) => i !== "-" && i.label === "Loom → New model…");
    expect(it).toBeTruthy();
    (it as { run(): void }).run();
    expect(ctx.runPluginItem).toHaveBeenCalledWith(pluginMenuItems()[0]);
  });
});
