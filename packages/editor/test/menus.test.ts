import { describe, it, expect, vi } from "vitest";
import { buildMenus, type MenuContext } from "../src/menus";

function ctx(over: Partial<MenuContext> = {}): MenuContext {
  const f = () => vi.fn();
  return {
    hasProject: true, canUndo: true, canRedo: false, hasSelection: true, plugins: [{ id: "block-world", name: "Block World", enabled: true }],
    save: f(), newScene: f(), backToProjects: f(), exportGame: f(), undo: f(), redo: f(), duplicate: f(), deleteNode: f(), addNode: f(),
    levelScript: f(), playScene: f(), play: f(), setMainScene: f(), openSettings: f(), openPlugins: f(), togglePlugin: f(),
    showBottom: f(), showView: f(), openHelp: f(),
    ...over,
  };
}
const item = (menus: ReturnType<typeof buildMenus>, menu: string, label: string) =>
  menus.find((m) => m.label === menu)!.items.find((i) => i !== "-" && i.label.startsWith(label)) as Exclude<ReturnType<typeof buildMenus>[0]["items"][0], "-">;

describe("menu bar", () => {
  it("Help has Check for updates only in the desktop app", () => {
    const c = ctx({ checkForUpdates: vi.fn() });
    item(buildMenus(c), "Help", "Check for updates").run();
    expect(c.checkForUpdates).toHaveBeenCalled();
    expect(item(buildMenus(ctx()), "Help", "Check for updates")).toBeUndefined();
  });

  it("has the eight menus in order", () => {
    expect(buildMenus(ctx()).map((m) => m.label)).toEqual(["File", "Edit", "Scene", "Project", "Plugins", "Debug", "View", "Help"]);
  });

  it("items run their action, show shortcuts, and are greyed out when they can't be used", () => {
    const c = ctx({ canRedo: false });
    const m = buildMenus(c);
    item(m, "Edit", "Undo").run();
    expect(c.undo).toHaveBeenCalled();
    expect(item(m, "Edit", "Undo").shortcut).toBe("Ctrl+Z");
    expect(item(m, "Edit", "Redo").disabled).toBe(true);
    expect(item(m, "File", "Save").shortcut).toBe("Ctrl+S");
    expect(item(m, "Debug", "Play game").shortcut).toBe("F5");
    item(m, "Project", "Input Map").run();
    expect(c.openSettings).toHaveBeenCalledWith("input");
  });

  it("without a project, scene things are greyed out but Help works", () => {
    const m = buildMenus(ctx({ hasProject: false }));
    expect(item(m, "File", "Save").disabled).toBe(true);
    expect(item(m, "Scene", "Level script").disabled).toBe(true);
    expect(item(m, "Help", "Help").disabled).toBeFalsy();
  });

  it("the Plugins menu lists the project's plugins with ticks to turn them on and off", () => {
    const c = ctx();
    const p = item(buildMenus(c), "Plugins", "Block World");
    expect(p.checked).toBe(true);
    p.run();
    expect(c.togglePlugin).toHaveBeenCalledWith("block-world", false);
  });
});
