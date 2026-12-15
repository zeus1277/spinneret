import { describe, it, expect } from "vitest";
import {
  addAction,
  removeAction,
  renameAction,
  addBinding,
  removeBinding,
  bindingLabel,
} from "../src/state/inputMap";

const base = { jump: ["Space"], move_left: ["KeyA"] };

describe("input map helpers", () => {
  it("addAction adds an empty action and keeps others", () => {
    expect(addAction(base, "shoot")).toEqual({ ...base, shoot: [] });
    expect(base).toEqual({ jump: ["Space"], move_left: ["KeyA"] });
  });

  it("addAction picks a free name if taken or empty", () => {
    expect(Object.keys(addAction(base, "jump"))).toContain("jump_2");
    expect(Object.keys(addAction(base, "  "))).toContain("new_action");
  });

  it("removeAction removes it", () => {
    expect(removeAction(base, "jump")).toEqual({ move_left: ["KeyA"] });
  });

  it("renameAction keeps order and bindings, refuses clashes", () => {
    const r = renameAction(base, "jump", "hop");
    expect(Object.keys(r)).toEqual(["hop", "move_left"]);
    expect(r.hop).toEqual(["Space"]);
    expect(renameAction(base, "jump", "move_left")).toBe(base);
  });

  it("addBinding has no duplicates", () => {
    const once = addBinding(base, "jump", "Gamepad:A");
    expect(once.jump).toEqual(["Space", "Gamepad:A"]);
    expect(addBinding(once, "jump", "Gamepad:A").jump).toEqual(["Space", "Gamepad:A"]);
  });

  it("removeBinding removes one binding", () => {
    expect(removeBinding(base, "jump", "Space").jump).toEqual([]);
  });

  it("bindingLabel is readable", () => {
    expect(bindingLabel("KeyW")).toBe("W");
    expect(bindingLabel("Digit1")).toBe("1");
    expect(bindingLabel("ArrowLeft")).toBe("←");
    expect(bindingLabel("Space")).toBe("Space");
    expect(bindingLabel("Gamepad:A")).toBe("🎮 A");
    expect(bindingLabel("Gamepad:LeftStickLeft")).toBe("🎮 Left Stick ←");
    expect(bindingLabel("Mouse:Left")).toBe("🖱 Left");
  });
});
