import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { Input, DEFAULT_INPUT_MAP, Node, SceneTree } from "../src/index";

const key = (type: "keydown" | "keyup", code: string) => Object.assign(new Event(type), { code });
const mouse = (type: string, extra: Record<string, number>) => Object.assign(new Event(type), extra);

let target: EventTarget;
let detach: () => void;

beforeEach(() => {
  Input.reset();
  Input.setActions({
    jump: ["Space", "Gamepad:A"],
    move_left: ["KeyA", "ArrowLeft", "Gamepad:LeftStickLeft"],
    move_right: ["KeyD", "ArrowRight", "Gamepad:LeftStickRight"],
    move_forward: ["KeyW", "Gamepad:LeftStickUp"],
    move_back: ["KeyS", "Gamepad:LeftStickDown"],
    shoot: ["Mouse:Left"],
  });
  target = new EventTarget();
  detach = Input.attach(target);
});
afterEach(() => detach());

describe("Input", () => {
  it("pressing a bound key makes the action pressed", () => {
    target.dispatchEvent(key("keydown", "Space"));
    expect(Input.isActionPressed("jump")).toBe(true);
    expect(Input.isKeyPressed("Space")).toBe(true);
    target.dispatchEvent(key("keyup", "Space"));
    expect(Input.isActionPressed("jump")).toBe(false);
  });

  it("just-pressed lasts exactly one frame", () => {
    target.dispatchEvent(key("keydown", "Space"));
    expect(Input.isActionJustPressed("jump")).toBe(true);
    expect(Input.isActionJustPressed("jump")).toBe(true); // same frame, asked twice
    Input.endFrame();
    expect(Input.isActionJustPressed("jump")).toBe(false);
    expect(Input.isActionPressed("jump")).toBe(true);
    target.dispatchEvent(key("keyup", "Space"));
    expect(Input.isActionJustReleased("jump")).toBe(true);
    Input.endFrame();
    expect(Input.isActionJustReleased("jump")).toBe(false);
  });

  it("key repeat does not re-trigger just-pressed", () => {
    target.dispatchEvent(key("keydown", "Space"));
    Input.endFrame();
    target.dispatchEvent(key("keydown", "Space"));
    expect(Input.isActionJustPressed("jump")).toBe(false);
  });

  it("blur releases everything", () => {
    target.dispatchEvent(key("keydown", "KeyD"));
    target.dispatchEvent(new Event("blur"));
    expect(Input.isActionPressed("move_right")).toBe(false);
    expect(Input.getAxis("move_left", "move_right")).toBe(0);
  });

  it("unknown action returns false and warns once", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(Input.isActionPressed("fly")).toBe(false);
    expect(Input.isActionJustPressed("fly")).toBe(false);
    expect(Input.getAxis("fly", "jump")).toBe(0);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it("getAxis and getVector combine keys", () => {
    target.dispatchEvent(key("keydown", "KeyD"));
    expect(Input.getAxis("move_left", "move_right")).toBe(1);
    target.dispatchEvent(key("keydown", "ArrowLeft"));
    expect(Input.getAxis("move_left", "move_right")).toBe(0);
    target.dispatchEvent(key("keyup", "ArrowLeft"));
    target.dispatchEvent(key("keydown", "KeyW"));
    const v = Input.getVector("move_left", "move_right", "move_forward", "move_back");
    expect(Math.hypot(v.x, v.y)).toBeCloseTo(1);
    expect(v.x).toBeGreaterThan(0);
    expect(v.y).toBeLessThan(0);
  });

  it("gamepad buttons and sticks map to actions (deadzone 0.2)", () => {
    const pad = (a: boolean, lx: number) =>
      ({
        connected: true,
        buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: i === 0 && a, value: i === 0 && a ? 1 : 0 })),
        axes: [lx, 0, 0, 0],
      }) as unknown as Gamepad;
    Input.poll([pad(true, 0.1)]);
    expect(Input.isActionJustPressed("jump")).toBe(true);
    expect(Input.getAxis("move_left", "move_right")).toBe(0);
    Input.endFrame();
    Input.poll([pad(false, -0.6)]);
    expect(Input.isActionJustReleased("jump")).toBe(true);
    expect(Input.getActionStrength("move_left")).toBeCloseTo(0.5);
    expect(Input.getAxis("move_left", "move_right")).toBeCloseTo(-0.5);
  });

  it("mouse buttons and position", () => {
    target.dispatchEvent(mouse("mousemove", { clientX: 10, clientY: 20, movementX: 3, movementY: -2 }));
    expect(Input.mousePosition).toEqual({ x: 10, y: 20 });
    expect(Input.mouseDelta).toEqual({ x: 3, y: -2 });
    target.dispatchEvent(mouse("mousedown", { button: 0 }));
    expect(Input.isActionJustPressed("shoot")).toBe(true);
    Input.endFrame();
    expect(Input.mouseDelta).toEqual({ x: 0, y: 0 });
  });

  it("SceneTree clears just-pressed after each tick in play mode", () => {
    let seen: boolean[] = [];
    class P extends Node {
      _process() {
        seen.push(Input.isActionJustPressed("jump"));
      }
    }
    const tree = new SceneTree(new P(), { mode: "play" });
    target.dispatchEvent(key("keydown", "Space"));
    tree.tick(1 / 60);
    tree.tick(1 / 60);
    expect(seen).toEqual([true, false]);
  });

  it("first interaction callbacks fire once", () => {
    const fn = vi.fn();
    Input.onFirstInteraction(fn);
    target.dispatchEvent(key("keydown", "KeyA"));
    target.dispatchEvent(key("keydown", "KeyB"));
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("has default actions", () => {
    expect(Object.keys(DEFAULT_INPUT_MAP)).toEqual(
      expect.arrayContaining(["ui_accept", "move_left", "move_right", "move_forward", "move_back", "jump"]),
    );
  });

  it("just-pressed in _physicsProcess fires once per press, whatever the frame rate", () => {
    const seen: boolean[] = [];
    class P extends Node {
      _physicsProcess() {
        seen.push(Input.isActionJustPressed("jump"));
      }
    }
    const tree = new SceneTree(new P(), { mode: "play" });
    // 240 Hz screen: frames with no physics step at all.
    target.dispatchEvent(key("keydown", "Space"));
    tree.tick(1 / 240);
    tree.tick(1 / 240);
    tree.tick(1 / 240);
    tree.tick(1 / 240);
    expect(seen.filter(Boolean)).toHaveLength(1);
    // 30 Hz: two physics steps in one frame — only the first sees the press.
    target.dispatchEvent(key("keyup", "Space"));
    tree.tick(1 / 30);
    seen.length = 0;
    target.dispatchEvent(key("keydown", "Space"));
    tree.tick(1 / 30);
    expect(seen).toEqual([true, false]);
  });
});
