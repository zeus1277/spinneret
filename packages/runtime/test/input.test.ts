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

describe("rebinding (for in-game controls menus)", () => {
  it("setBindings / getBindings change an action", () => {
    Input.setBindings("jump", ["KeyK"]);
    expect(Input.getBindings("jump")).toEqual(["KeyK"]);
    target.dispatchEvent(key("keydown", "KeyK"));
    expect(Input.isActionPressed("jump")).toBe(true);
    target.dispatchEvent(key("keydown", "Space"));
    target.dispatchEvent(key("keyup", "KeyK"));
    expect(Input.isActionPressed("jump")).toBe(false);
  });

  it("captureNextInput waits for the next key or click (Escape cancels) without triggering actions", async () => {
    const p = Input.captureNextInput();
    target.dispatchEvent(key("keydown", "Space"));
    expect(await p).toBe("Space");
    expect(Input.isActionPressed("jump")).toBe(false);
    const q = Input.captureNextInput();
    target.dispatchEvent(mouse("mousedown", { button: 0 }));
    expect(await q).toBe("Mouse:Left");
    const r = Input.captureNextInput();
    target.dispatchEvent(key("keydown", "Escape"));
    expect(await r).toBeNull();
  });

  it("saveBindings / loadBindings keep the player's choices", async () => {
    const { SaveData } = await import("../src/index");
    const mem = new Map<string, string>();
    SaveData.setStorage({ getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v), removeItem: (k) => void mem.delete(k), key: () => null, length: 0 });
    Input.setBindings("jump", ["KeyJ"]);
    Input.saveBindings();
    Input.setBindings("jump", ["Space"]);
    Input.loadBindings();
    expect(Input.getBindings("jump")).toEqual(["KeyJ"]);
    SaveData.setStorage(null);
  });

  it("bindingLabel names keys nicely", () => {
    expect(Input.bindingLabel("KeyA")).toBe("A");
    expect(Input.bindingLabel("ArrowLeft")).toBe("←");
    expect(Input.bindingLabel("Gamepad:A")).toBe("🎮 A");
    expect(Input.bindingLabel("Mouse:Left")).toBe("🖱 Left");
  });
});

describe("mouse in the world", () => {
  it("mouseWorldPosition uses the game's screen-to-world mapping", () => {
    target.dispatchEvent(mouse("mousemove", { clientX: 100, clientY: 50 }));
    expect(Input.mouseWorldPosition).toEqual({ x: 100, y: 50 }); // no mapping: same as the page
    Input.setPointerMapper((x, y) => ({ x: x / 2 + 10, y: y / 2 + 20 }));
    expect(Input.mouseWorldPosition).toEqual({ x: 60, y: 45 });
    Input.setPointerMapper(null);
  });
});

describe("Viewport screen → world (2D)", () => {
  it("accounts for the canvas position, letterboxing and the camera", async () => {
    const { Viewport, Node2D, Camera2D } = await import("../src/index");
    const root = new Node2D();
    const cam = new Camera2D();
    cam.position.set(500, 300);
    cam.zoom = 2;
    cam.current = true;
    root.addChild(cam);
    // The canvas sits at (50, 20) on the page and is 640×360 css px, showing a 320×180 game.
    const canvas = { getBoundingClientRect: () => ({ left: 50, top: 20, width: 640, height: 360 }) } as unknown as HTMLCanvasElement;
    const vp = new Viewport(canvas, root, { createRenderer: () => ({ render() {}, setSize() {}, dispose() {} }), display: { width: 320, height: 180, stretch: "pixel" } });
    vp.resize(640, 360);
    vp.render();
    // Centre of the canvas = the camera's position.
    const c = vp.screenToWorld2D(50 + 320, 20 + 180);
    expect(c.x).toBeCloseTo(500);
    expect(c.y).toBeCloseTo(300);
    // Top-left corner: zoom 2 shows 160×90 world px around the camera.
    const tl = vp.screenToWorld2D(50, 20);
    expect(tl.x).toBeCloseTo(420);
    expect(tl.y).toBeCloseTo(255);
    // A node asks for the mouse in world and local coordinates.
    Input.setPointerMapper((x, y) => vp.screenToWorld2D(x, y));
    target.dispatchEvent(mouse("mousemove", { clientX: 50, clientY: 20 }));
    const n = new Node2D();
    n.position.set(400, 250);
    root.addChild(n);
    expect(n.getGlobalMousePosition()).toEqual({ x: expect.closeTo(420), y: expect.closeTo(255) });
    expect(n.getLocalMousePosition()).toEqual({ x: expect.closeTo(20), y: expect.closeTo(5) });
    Input.setPointerMapper(null);
  });
});

describe("mouse look", () => {
  it("getMouseMotion is how far the mouse moved this frame, then resets", () => {
    Input.reset();
    const target = new EventTarget();
    const off = Input.attach(target);
    const move = (x: number, y: number) => {
      const e = new Event("mousemove") as Event & { movementX: number; movementY: number; clientX: number; clientY: number };
      Object.assign(e, { movementX: x, movementY: y, clientX: 0, clientY: 0 });
      target.dispatchEvent(e);
    };
    move(3, -2);
    move(4, 1);
    expect(Input.getMouseMotion()).toEqual({ x: 7, y: -1 });
    Input.endFrame();
    expect(Input.getMouseMotion()).toEqual({ x: 0, y: 0 });
    off();
  });

  it("captureMouse locks the pointer on the next click (browsers need a click), and can be turned off", () => {
    Input.reset();
    let locked = 0;
    const target = Object.assign(new EventTarget(), { requestPointerLock: () => void locked++ });
    const off = Input.attach(target);
    Input.captureMouse(true);
    expect(Input.isMouseCaptureWanted()).toBe(true);
    const down = Object.assign(new Event("mousedown"), { button: 0 });
    target.dispatchEvent(down);
    expect(locked).toBe(1);
    Input.captureMouse(false);
    target.dispatchEvent(Object.assign(new Event("mousedown"), { button: 0 }));
    expect(locked).toBe(1);
    off();
  });
});
