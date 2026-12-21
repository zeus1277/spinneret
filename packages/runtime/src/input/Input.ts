import { DEFAULT_INPUT_MAP, GAMEPAD_BUTTONS, type InputMap } from "./defaults";
import { SaveData } from "../SaveData";

const DEADZONE = 0.2;
const MOUSE_BUTTONS = ["Mouse:Left", "Mouse:Middle", "Mouse:Right"];

/** Strength (0..1) of every binding that's currently held, e.g. "KeyW" → 1, "Gamepad:LeftStickLeft" → 0.5. */
const held = new Map<string, number>();
let actions: InputMap = { ...DEFAULT_INPUT_MAP };
let lastFramePressed = new Set<string>();
/** Actions that went down (or up) during this frame, so a quick tap between frames still counts. */
let tappedDown = new Set<string>();
let tappedUp = new Set<string>();
/** The same bookkeeping per physics step, so _physicsProcess sees each press exactly once. */
let inPhysics = false;
let lastPhysicsPressed = new Set<string>();
let physTappedDown = new Set<string>();
let physTappedUp = new Set<string>();
const warned = new Set<string>();
let interacted = false;
let firstInteraction: (() => void)[] = [];

const mousePosition = { x: 0, y: 0 };
const mouseDelta = { x: 0, y: 0 };
/** Mouse look: lock the pointer to the game on the next click. */
let wantCapture = false;
/** Waiting for "press the new key" in a controls menu. */
let capturing: ((binding: string | null) => void) | null = null;
/** Forces isTouchscreen() (the editor shows touch controls; tests). null = detect. */
let touchOverride: boolean | null = null;
export function setTouchscreenOverride(v: boolean | null): void {
  touchOverride = v;
}
/** Turns page coordinates into world coordinates (set by the player from the 2D camera). */
let pointerMapper: ((x: number, y: number) => { x: number; y: number }) | null = null;

/** Hand a pressed input to a waiting captureNextInput() instead of the game. Returns true if it was taken. */
function captured(binding: string): boolean {
  if (!capturing) return false;
  const done = capturing;
  capturing = null;
  done(binding === "Escape" ? null : binding);
  return true;
}

const ARROWS: Record<string, string> = { Left: "←", Right: "→", Up: "↑", Down: "↓" };

function known(action: string): boolean {
  if (action in actions) return true;
  if (!warned.has(action)) {
    warned.add(action);
    console.warn(`Input action "${action}" isn't defined. Add it in Project Settings → Input Map.`);
  }
  return false;
}

function strength(action: string): number {
  let s = 0;
  for (const b of actions[action] ?? []) s = Math.max(s, held.get(b) ?? 0);
  s = Math.max(s, held.get(`Action:${action}`) ?? 0); // on-screen controls
  return s;
}

function actionsFor(binding: string): string[] {
  return Object.keys(actions).filter((a) => actions[a].includes(binding));
}

function press(binding: string, value = 1) {
  const was = held.get(binding) ?? 0;
  held.set(binding, value);
  if (was === 0 && value > 0)
    for (const a of actionsFor(binding)) {
      tappedDown.add(a);
      physTappedDown.add(a);
    }
}

function release(binding: string) {
  if (!held.has(binding)) return;
  held.delete(binding);
  for (const a of actionsFor(binding))
    if (strength(a) === 0) {
      tappedUp.add(a);
      physTappedUp.add(a);
    }
}

function interact() {
  if (interacted) return;
  interacted = true;
  const fns = firstInteraction;
  firstInteraction = [];
  for (const fn of fns) fn();
}

const stickValue = (v: number) => (Math.abs(v) <= DEADZONE ? 0 : (Math.abs(v) - DEADZONE) / (1 - DEADZONE));

/**
 * Keyboard, mouse and gamepad input, by action name — like Godot's Input singleton.
 * In a script: `if (Input.isActionJustPressed("jump")) ...`
 */
export const Input = {
  /** Replace the action map (from project.json). */
  setActions(map: InputMap) {
    actions = { ...map };
    warned.clear();
  },

  getActions(): InputMap {
    return actions;
  },

  /** How far the mouse moved since the last frame, in pixels (works while the pointer is locked). */
  getMouseMotion(): { x: number; y: number } {
    return { x: mouseDelta.x, y: mouseDelta.y };
  },
  /**
   * Mouse look: hide the pointer and keep it in the game (first-person cameras). Browsers allow this on a click,
   * so it starts on the player's next click; Escape lets go. `captureMouse(false)` frees it.
   */
  captureMouse(on = true): void {
    wantCapture = !!on;
    if (!on && typeof document !== "undefined" && document.pointerLockElement) document.exitPointerLock?.();
  },
  isMouseCaptureWanted(): boolean {
    return wantCapture;
  },
  /** The pointer is locked to the game right now. */
  isMouseCaptured(): boolean {
    return typeof document !== "undefined" && !!document.pointerLockElement;
  },

  /** Start listening to a window or element. Returns a function that stops listening. */
  attach(target: EventTarget): () => void {
    const on = (type: string, fn: (e: Event) => void) => {
      target.addEventListener(type, fn);
      return () => target.removeEventListener(type, fn);
    };
    const offs = [
      on("keydown", (e) => {
        interact();
        if (captured((e as KeyboardEvent).code)) return;
        press((e as KeyboardEvent).code);
      }),
      on("keyup", (e) => release((e as KeyboardEvent).code)),
      on("mousedown", (e) => {
        interact();
        // Browsers only lock the pointer from a click.
        if (wantCapture && !(typeof document !== "undefined" && document.pointerLockElement)) {
          // Lock the thing that was clicked (the game's canvas); a window can't be locked.
          const el = (e.target ?? target) as EventTarget & { requestPointerLock?: () => unknown };
          try {
            void el.requestPointerLock?.();
          } catch {
            /* not allowed here */
          }
        }
        const b = MOUSE_BUTTONS[(e as MouseEvent).button] ?? `Mouse:${(e as MouseEvent).button}`;
        if (captured(b)) return;
        press(b);
      }),
      on("mouseup", (e) => release(MOUSE_BUTTONS[(e as MouseEvent).button] ?? `Mouse:${(e as MouseEvent).button}`)),
      on("touchstart", interact),
      on("mousemove", (e) => {
        const m = e as MouseEvent;
        mousePosition.x = m.clientX;
        mousePosition.y = m.clientY;
        mouseDelta.x += m.movementX ?? 0;
        mouseDelta.y += m.movementY ?? 0;
      }),
      // Switching tabs/windows would otherwise leave keys stuck down.
      on("blur", () => {
        for (const b of [...held.keys()]) release(b);
      }),
    ];
    return () => offs.forEach((off) => off());
  },

  /** Read gamepads. Called by the engine each frame. */
  poll(gamepads?: (Gamepad | null)[]) {
    const pads = gamepads ?? (typeof navigator !== "undefined" && navigator.getGamepads ? [...navigator.getGamepads()] : []);
    const now = new Map<string, number>();
    for (const pad of pads) {
      if (!pad || !pad.connected) continue;
      pad.buttons.forEach((b, i) => {
        const name = GAMEPAD_BUTTONS[i];
        if (name && (b.pressed || b.value > 0.5)) now.set(`Gamepad:${name}`, Math.max(now.get(`Gamepad:${name}`) ?? 0, b.value || 1));
      });
      const [lx = 0, ly = 0] = pad.axes;
      const put = (name: string, v: number) => v > 0 && now.set(`Gamepad:${name}`, Math.max(now.get(`Gamepad:${name}`) ?? 0, v));
      put("LeftStickLeft", stickValue(Math.min(lx, 0)));
      put("LeftStickRight", stickValue(Math.max(lx, 0)));
      put("LeftStickUp", stickValue(Math.min(ly, 0)));
      put("LeftStickDown", stickValue(Math.max(ly, 0)));
    }
    if (now.size) interact();
    if (capturing) for (const b of now.keys()) if (!held.has(b) && captured(b)) return;
    for (const b of [...held.keys()]) if (b.startsWith("Gamepad:") && !now.has(b)) release(b);
    for (const [b, v] of now) press(b, v);
  },

  /** Press an action from code, e.g. an on-screen button. Stays pressed until releaseAction. */
  pressAction(action: string, strength = 1) {
    const v = Math.min(1, Math.max(0, Number(strength) || 0));
    if (v > 0) press(`Action:${action}`, v);
    else release(`Action:${action}`);
  },

  /** Let go of an action pressed with pressAction. */
  releaseAction(action: string) {
    release(`Action:${action}`);
  },

  /** True on phones and tablets (anything with a touch screen). */
  isTouchscreen(): boolean {
    if (touchOverride !== null) return touchOverride;
    const g = globalThis as { matchMedia?: (q: string) => { matches: boolean }; navigator?: { maxTouchPoints?: number } };
    return !!g.matchMedia?.("(pointer: coarse)").matches || (g.navigator?.maxTouchPoints ?? 0) > 0;
  },

  /** The keys/buttons bound to an action. */
  getBindings(action: string): string[] {
    return [...(actions[action] ?? [])];
  },

  /** Change which keys/buttons trigger an action (e.g. from an in-game controls menu). */
  setBindings(action: string, bindings: string[]) {
    for (const b of actions[action] ?? []) release(b);
    actions = { ...actions, [action]: [...bindings] };
  },

  /** Wait for the player's next key, mouse button or gamepad button. Escape gives null. */
  captureNextInput(): Promise<string | null> {
    capturing?.(null);
    return new Promise((resolve) => (capturing = resolve));
  },

  /** Save the current controls (SaveData), so loadBindings() can bring them back next time. */
  saveBindings() {
    SaveData.set("__input_bindings", actions);
  },

  /** Bring back controls saved with saveBindings(). Actions the game no longer has are ignored. */
  loadBindings() {
    const saved = SaveData.get<InputMap | null>("__input_bindings", null);
    if (!saved) return;
    const next = { ...actions };
    for (const [a, b] of Object.entries(saved)) if (a in next && Array.isArray(b)) next[a] = b.map(String);
    actions = next;
  },

  /** A short name for a binding to show players: "KeyA" → "A", "ArrowLeft" → "←", "Gamepad:A" → "🎮 A". */
  bindingLabel(binding: string): string {
    if (binding.startsWith("Gamepad:")) {
      const b = binding.slice(8);
      const stick = b.match(/^(Left|Right)Stick(Left|Right|Up|Down)$/);
      if (stick) return `🎮 ${stick[1]} Stick ${ARROWS[stick[2]]}`;
      return `🎮 ${ARROWS[b] ? `D-pad ${ARROWS[b]}` : b}`;
    }
    if (binding.startsWith("Mouse:")) return `🖱 ${binding.slice(6)}`;
    if (binding.startsWith("Key")) return binding.slice(3);
    if (binding.startsWith("Digit")) return binding.slice(5);
    if (binding.startsWith("Arrow")) return ARROWS[binding.slice(5)] ?? binding;
    return binding;
  },

  /** Where the mouse is in the 2D world (camera, zoom and screen scaling taken into account). */
  get mouseWorldPosition(): { x: number; y: number } {
    return pointerMapper ? pointerMapper(mousePosition.x, mousePosition.y) : { x: mousePosition.x, y: mousePosition.y };
  },

  /** The player sets this so mouseWorldPosition knows about the camera. */
  setPointerMapper(fn: ((x: number, y: number) => { x: number; y: number }) | null) {
    pointerMapper = fn;
  },

  /** Called by the engine after each frame: "just pressed" only lasts one frame. */
  endFrame() {
    lastFramePressed = new Set(Object.keys(actions).filter((a) => strength(a) > 0));
    tappedDown = new Set();
    tappedUp = new Set();
    mouseDelta.x = 0;
    mouseDelta.y = 0;
  },

  /** Called by the engine around each physics step. */
  beginPhysics() {
    inPhysics = true;
  },
  endPhysics() {
    inPhysics = false;
    lastPhysicsPressed = new Set(Object.keys(actions).filter((a) => strength(a) > 0));
    physTappedDown = new Set();
    physTappedUp = new Set();
  },

  /** Forget everything (tests, scene restarts). */
  reset() {
    held.clear();
    lastFramePressed = new Set();
    tappedDown = new Set();
    tappedUp = new Set();
    lastPhysicsPressed = new Set();
    physTappedDown = new Set();
    physTappedUp = new Set();
    inPhysics = false;
    warned.clear();
    interacted = false;
    firstInteraction = [];
    mousePosition.x = mousePosition.y = mouseDelta.x = mouseDelta.y = 0;
    wantCapture = false;
  },

  /** Run once the player first presses something (browsers only allow sound after that). */
  onFirstInteraction(fn: () => void) {
    if (interacted) fn();
    else firstInteraction.push(fn);
  },

  isActionPressed(action: string): boolean {
    return known(action) && strength(action) > 0;
  },
  isActionJustPressed(action: string): boolean {
    if (!known(action)) return false;
    if (inPhysics) return (strength(action) > 0 && !lastPhysicsPressed.has(action)) || physTappedDown.has(action);
    return (strength(action) > 0 && !lastFramePressed.has(action)) || tappedDown.has(action);
  },
  isActionJustReleased(action: string): boolean {
    if (!known(action)) return false;
    if (inPhysics) return strength(action) === 0 && (lastPhysicsPressed.has(action) || physTappedUp.has(action));
    return strength(action) === 0 && (lastFramePressed.has(action) || tappedUp.has(action));
  },
  /** 0..1 — analog sticks give partial values. */
  getActionStrength(action: string): number {
    return known(action) ? strength(action) : 0;
  },
  /** -1..1, e.g. Input.getAxis("move_left", "move_right"). */
  getAxis(negative: string, positive: string): number {
    if (!known(negative) || !known(positive)) return 0;
    return strength(positive) - strength(negative);
  },
  /** A direction no longer than 1, e.g. for walking: getVector("move_left","move_right","move_forward","move_back"). */
  getVector(left: string, right: string, up: string, down: string): { x: number; y: number } {
    const x = Input.getAxis(left, right);
    const y = Input.getAxis(up, down);
    const len = Math.hypot(x, y);
    return len > 1 ? { x: x / len, y: y / len } : { x, y };
  },
  isKeyPressed(code: string): boolean {
    return (held.get(code) ?? 0) > 0;
  },
  get mousePosition() {
    return { ...mousePosition };
  },
  get mouseDelta() {
    return { ...mouseDelta };
  },
};
