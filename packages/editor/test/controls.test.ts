import { describe, it, expect } from "vitest";
import { findHandlers, addHandler, defsIn, bindingUsedBy } from "../src/state/controls";
import { compile } from "@engine/silk";

const player = `extends CharacterBody2D

speed = 100

on press jump:
    velocity.y = -300

every frame:
    if just_pressed("dash"):
        dash()
    x = axis("move_left", "move_right")

def dash():
    pass
`;
const ts = `export default class Enemy extends CharacterBody2D {
  _process() {
    if (Input.isActionJustPressed("jump")) this.hop();
  }
}`;

describe("controls", () => {
  it("finds where each action is used, with the line", () => {
    const files = { "scripts/player.silk": player, "scripts/enemy.ts": ts };
    expect(findHandlers(files, "jump")).toEqual([
      { path: "scripts/player.silk", line: 5, text: "on press jump:" },
      { path: "scripts/enemy.ts", line: 3, text: 'if (Input.isActionJustPressed("jump")) this.hop();' },
    ]);
    expect(findHandlers(files, "dash").map((h) => h.line)).toEqual([9]);
    expect(findHandlers(files, "move_left").map((h) => h.line)).toEqual([11]);
    expect(findHandlers(files, "move")).toEqual([]); // whole names only
  });

  it("lists a script's functions", () => {
    expect(defsIn(player)).toEqual(["dash"]);
  });

  it("adds a handler that calls an existing function", () => {
    const r = addHandler(player, "attack", "press", "dash");
    expect(r.text.endsWith("\non press attack:\n    dash()\n")).toBe(true);
    expect(r.line).toBe(r.text.split("\n").length - 2);
    expect(compile(r.text, { file: "p.silk", lenient: true }).errors).toEqual([]);
  });

  it("adds a handler with a new function to fill in", () => {
    const r = addHandler(player, "interact", "release", "open_door");
    expect(r.text).toContain("on release interact:\n    open_door()\n");
    expect(r.text).toContain("def open_door():\n    pass  # what happens");
    expect(compile(r.text, { file: "p.silk", lenient: true }).errors).toEqual([]);
  });

  it("an action name with spaces is quoted", () => {
    expect(addHandler("extends Node\n", "move left", "hold", "walk").text).toContain('on hold "move left":');
  });

  it("says which other actions already use a key", () => {
    const input = { jump: ["Space", "KeyW"], up: ["KeyW", "ArrowUp"], fire: ["Mouse:Left"] };
    expect(bindingUsedBy(input, "KeyW", "jump")).toEqual(["up"]);
    expect(bindingUsedBy(input, "KeyQ", "jump")).toEqual([]);
  });
});
