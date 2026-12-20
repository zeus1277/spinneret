import { describe, it, expect } from "vitest";
import { parseShader } from "@engine/runtime";
import { SHADER_TEMPLATES } from "../src/scripting/shaderTemplates";

describe("shader templates", () => {
  it("every template reads cleanly and has settings with defaults", () => {
    for (const t of SHADER_TEMPLATES) {
      const p = parseShader(t.code);
      expect(p.error, t.key).toBeNull();
      expect(p.code, t.key).not.toMatch(/uniform[^;]*=/); // defaults stripped for GLSL
    }
    expect(SHADER_TEMPLATES.map((t) => t.key)).toEqual(expect.arrayContaining(["flash", "outline", "dissolve", "wave", "grayscale", "vignette", "crt", "screen-grayscale"]));
  });
});
