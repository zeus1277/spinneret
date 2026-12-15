/** Action name → list of bindings (key codes, "Mouse:Left", "Gamepad:A", ...). Stored in project.json. */
export type InputMap = Record<string, string[]>;

/** What a new project starts with, like Godot's built-in ui_* actions. */
export const DEFAULT_INPUT_MAP: InputMap = {
  ui_accept: ["Enter", "Space", "Gamepad:A"],
  move_left: ["KeyA", "ArrowLeft", "Gamepad:LeftStickLeft", "Gamepad:Left"],
  move_right: ["KeyD", "ArrowRight", "Gamepad:LeftStickRight", "Gamepad:Right"],
  move_forward: ["KeyW", "ArrowUp", "Gamepad:LeftStickUp", "Gamepad:Up"],
  move_back: ["KeyS", "ArrowDown", "Gamepad:LeftStickDown", "Gamepad:Down"],
  jump: ["Space", "Gamepad:A"],
};

/** Standard gamepad layout (Xbox names). */
export const GAMEPAD_BUTTONS = [
  "A", "B", "X", "Y", "LB", "RB", "LT", "RT", "Select", "Start", "LeftStick", "RightStick", "Up", "Down", "Left", "Right",
];
