import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { installFakeDocument, type FakeElement } from "./fakeDom";
import { Input, TouchButton, VirtualJoystick, setTouchscreenOverride } from "../src/index";

const ptr = (type: string, extra: Record<string, number> = {}) => Object.assign(new Event(type), { pointerId: 1, clientX: 0, clientY: 0, ...extra });

let undo: () => void;
beforeEach(() => {
  undo = installFakeDocument();
  Input.reset();
  Input.setActions({ jump: ["Space"], move_left: ["KeyA"], move_right: ["KeyD"], move_forward: ["KeyW"], move_back: ["KeyS"] });
});
afterEach(() => {
  undo();
  setTouchscreenOverride(null);
});

describe("Input.pressAction (virtual input for on-screen controls)", () => {
  it("presses and releases an action with a strength, like a key", () => {
    Input.pressAction("move_right", 0.5);
    expect(Input.isActionPressed("move_right")).toBe(true);
    expect(Input.getAxis("move_left", "move_right")).toBeCloseTo(0.5);
    Input.releaseAction("move_right");
    expect(Input.isActionPressed("move_right")).toBe(false);
    Input.pressAction("jump");
    expect(Input.isActionJustPressed("jump")).toBe(true);
  });
});

describe("TouchButton", () => {
  it("holds its action while a finger is on it; lifting, sliding off or a cancel releases", () => {
    const b = new TouchButton();
    expect(b.action).toBe("jump");
    const el = b.element as unknown as FakeElement;
    el.dispatchEvent(ptr("pointerdown"));
    expect(Input.isActionPressed("jump")).toBe(true);
    el.dispatchEvent(ptr("pointerup"));
    expect(Input.isActionPressed("jump")).toBe(false);
    el.dispatchEvent(ptr("pointerdown"));
    el.dispatchEvent(ptr("pointercancel"));
    expect(Input.isActionPressed("jump")).toBe(false);
    el.dispatchEvent(ptr("pointerdown"));
    el.dispatchEvent(ptr("pointerleave"));
    expect(Input.isActionPressed("jump")).toBe(false);
  });

  it("showOn 'touch' hides it on computers; 'always' shows it", () => {
    setTouchscreenOverride(false);
    const b = new TouchButton();
    b.attachTree();
    expect((b.element as unknown as FakeElement).style.display).toBe("none");
    b.showOn = "always";
    expect((b.element as unknown as FakeElement).style.display).toBe("flex");
    setTouchscreenOverride(true);
    b.showOn = "touch";
    // Shown as a flex box, so its label stays centred.
    expect((b.element as unknown as FakeElement).style.display).toBe("flex");
  });
});

describe("VirtualJoystick", () => {
  const rect = { left: 0, top: 0, width: 96, height: 96 };
  it("dragging presses the move actions by how far the stick is pushed", () => {
    const j = new VirtualJoystick();
    const el = j.element as unknown as FakeElement & { getBoundingClientRect(): typeof rect };
    el.getBoundingClientRect = () => rect;
    el.dispatchEvent(ptr("pointerdown", { clientX: 48, clientY: 48 }));
    el.dispatchEvent(ptr("pointermove", { clientX: 48 + 48, clientY: 48 })); // full right
    expect(Input.getAxis("move_left", "move_right")).toBeCloseTo(1);
    expect(Input.isActionPressed("move_back")).toBe(false);
    el.dispatchEvent(ptr("pointermove", { clientX: 48 - 24, clientY: 48 + 24 })); // half left, half down
    expect(Input.getAxis("move_left", "move_right")).toBeLessThan(-0.3);
    expect(Input.isActionPressed("move_back")).toBe(true);
    expect(Input.isActionPressed("move_right")).toBe(false);
    el.dispatchEvent(ptr("pointermove", { clientX: 48 + 5, clientY: 48 })); // inside the deadzone
    expect(Input.getAxis("move_left", "move_right")).toBe(0);
    el.dispatchEvent(ptr("pointermove", { clientX: 200, clientY: 48 }));
    el.dispatchEvent(ptr("pointerup"));
    expect(Input.getAxis("move_left", "move_right")).toBe(0);
    expect(j.vector).toEqual({ x: 0, y: 0 });
  });
});
