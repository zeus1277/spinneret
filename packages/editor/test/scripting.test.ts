import { describe, it, expect } from "vitest";
import { scriptTemplate, toClassName } from "../src/scripting/templates";
import { createTabs } from "../src/state/tabs";

describe("script templates", () => {
  it("scriptTemplate produces a class extending the base", () => {
    const src = scriptTemplate("Player", "MeshInstance3D");
    expect(src).toContain('import { MeshInstance3D } from "@engine/runtime";');
    expect(src).toContain("export default class Player extends MeshInstance3D {");
    expect(src).toContain("_ready()");
    expect(src).toContain("_process(delta: number)");
  });

  it("class names are sanitized", () => {
    expect(toClassName("my cube")).toBe("MyCube");
    expect(toClassName("2fast")).toBe("_2fast");
    expect(toClassName("enemy-boss_v2")).toBe("EnemyBossV2");
    expect(toClassName("!!!")).toBe("Script");
  });
});

describe("editor tabs", () => {
  it("tabs open/activate/close, closing active falls back to 3d", () => {
    const tabs = createTabs();
    expect(tabs.getState().active).toBe("3d");
    tabs.open("scripts/A.ts");
    tabs.open("scripts/B.ts");
    expect(tabs.getState().tabs).toEqual(["scripts/A.ts", "scripts/B.ts"]);
    expect(tabs.getState().active).toBe("scripts/B.ts");
    tabs.close("scripts/B.ts");
    expect(tabs.getState().active).toBe("scripts/A.ts");
    tabs.close("scripts/A.ts");
    expect(tabs.getState().active).toBe("3d");
  });

  it("opening an open tab just activates it", () => {
    const tabs = createTabs();
    tabs.open("scripts/A.ts");
    tabs.activate("3d");
    tabs.open("scripts/A.ts");
    expect(tabs.getState().tabs).toEqual(["scripts/A.ts"]);
    expect(tabs.getState().active).toBe("scripts/A.ts");
  });

  it("dirty tracking", () => {
    const tabs = createTabs();
    tabs.open("scripts/A.ts");
    let calls = 0;
    tabs.subscribe(() => calls++);
    tabs.setDirty("scripts/A.ts", true);
    expect(tabs.getState().dirty.has("scripts/A.ts")).toBe(true);
    tabs.setDirty("scripts/A.ts", false);
    expect(tabs.getState().dirty.size).toBe(0);
    expect(calls).toBe(2);
    tabs.setDirty("scripts/A.ts", true);
    tabs.close("scripts/A.ts");
    expect(tabs.getState().dirty.size).toBe(0);
  });
});

describe("physics shapes in the editor", () => {
  it("setProp on shape updates CollisionShape3D and is undoable", async () => {
    const { Node3D, CollisionShape3D } = await import("@engine/runtime");
    const { createEditorStore } = await import("../src/state/editorStore");
    const store = createEditorStore(new Node3D());
    const s = store.addNode("CollisionShape3D") as InstanceType<typeof CollisionShape3D>;
    expect(s).toBeInstanceOf(CollisionShape3D);
    store.setProp(s, "shape", { kind: "sphere", size: [2, 2, 2] });
    expect(s.shape).toEqual({ kind: "sphere", size: [2, 2, 2] });
    store.undo();
    expect(s.shape).toEqual({ kind: "box", size: [1, 1, 1] });
  });
});
