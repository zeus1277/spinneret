import { describe, it, expect } from "vitest";
import { listNodeTypes } from "@engine/runtime";
import { compile } from "@engine/silk";
import { silkTemplate, silkDiagnostics, silkCompletions, isScriptFile } from "../src/scripting/silk";

describe("Silk in the editor", () => {
  it("New Script makes a Silk script that compiles, for every node type", () => {
    for (const t of listNodeTypes()) {
      const src = silkTemplate(t);
      expect(src.startsWith(`extends ${t}\n`), t).toBe(true);
      expect(compile(src, { file: "scripts/x.silk" }).errors, t).toEqual([]);
    }
    expect(silkTemplate("CharacterBody2D")).toMatch(/move_and_slide/);
  });

  it("errors become editor markers at the right place", () => {
    const m = silkDiagnostics("extends Node2D\nevery frame:\n    positon.x += 1\n", "scripts/a.silk");
    expect(m).toEqual([expect.objectContaining({ line: 3, col: 5, message: expect.stringMatching(/position/) })]);
    expect(silkDiagnostics(silkTemplate("Node2D"), "scripts/a.silk")).toEqual([]);
  });

  it("completions offer the hooks, built-ins, engine names and the node's own members in Silk spelling", () => {
    const labels = silkCompletions("extends CharacterBody2D\n").map((c) => c.label);
    for (const l of ["on start", "every frame", "every physics frame", "every 1 seconds", "when", "def", "var", "int", "const", "print", "just_pressed", "Input", "move_and_slide", "is_on_floor", "velocity"]) expect(labels).toContain(l);
    expect(labels).not.toContain("moveAndSlide");
  });

  it("knows which files are scripts", () => {
    expect(isScriptFile("scripts/a.silk")).toBe(true);
    expect(isScriptFile("scripts/a.ts")).toBe(true);
    expect(isScriptFile("scripts/a.shader")).toBe(false);
  });
});

import { levelTemplate } from "../src/scripting/silk";
describe("level script template", () => {
  it("compiles for 2D and 3D scenes", async () => {
    const { compile } = await import("@engine/silk");
    for (const t of ["Node2D", "Node3D", "Node"]) expect(compile(levelTemplate(t), { file: "level.silk" }).errors).toEqual([]);
  });
});
