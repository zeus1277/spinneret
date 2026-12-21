/**
 * Declaring values: no "let" needed. "health = 100" makes a value that can hold anything later;
 * "int health = 100" fixes it to whole numbers (change it with a conversion like int(...));
 * "const" can never be set again.
 */
import { describe, it, expect } from "vitest";
import { compile } from "../src/index.ts";

const errorsOf = (src: string) => compile(src, { file: "test.silk", lenient: true }).errors;
const first = (src: string) => errorsOf(src)[0]?.message ?? "";
const ok = (src: string) => expect(errorsOf(src)).toEqual([]);

function load(src: string) {
  const out = compile(src, { file: "test.silk", lenient: true });
  if (out.errors.length) throw new Error(out.errors.map((e) => `${e.line}: ${e.message}`).join("\n"));
  const body = out.code
    .replace(/^import \* as __e from "@engine\/runtime";$/m, "const __e = { Node: class {} };")
    .replace(/^\/\/# sourceMappingURL=.*$/m, "")
    .replace("export default class", "return class");
  return new Function(body)();
}

describe("declaring values", () => {
  it("a value at the top needs no keyword: health = 100", () => {
    const S = load("extends Node\nhealth = 100\nplayer_name = \"Zeus\"\n");
    const s = new S();
    expect([s.health, s.playerName]).toEqual([100, "Zeus"]);
  });

  it("a plain value can change to anything later", () => {
    ok("extends Node\nscore = 0\ndef win():\n    score = \"lots\"\n");
  });

  it("int, float, str and bool fix what a value holds", () => {
    const S = load("extends Node\nint health = 100\nfloat speed = 1\nstr title = \"hi\"\nbool alive = True\nint coins\n");
    const s = new S();
    expect([s.health, s.speed, s.title, s.alive, s.coins]).toEqual([100, 1, "hi", true, 0]);
  });

  it("an int can't take text, a decimal or a float value; a conversion makes it fit", () => {
    expect(first("extends Node\nint health = 100\ndef f():\n    health = \"full\"\n")).toMatch(/health.*int.*int\(/s);
    expect(first("extends Node\nint health = 100\ndef f():\n    health = 2.5\n")).toMatch(/whole number/);
    expect(first("extends Node\nint health = 100\nfloat half = 0.5\ndef f():\n    health = half\n")).toMatch(/health/);
    expect(first("extends Node\nint health = 100\ndef f():\n    health /= 2\n")).toMatch(/\/\//);
    ok("extends Node\nint health = 100\ndef f(x):\n    health = int(\"5\")\n    health += 1\n    health = health // 2\n    health = round(x)\n    health = x\n");
  });

  it("the starting value has to fit too", () => {
    expect(first('extends Node\nint health = "lots"\n')).toMatch(/health/);
    expect(first("extends Node\nbool alive = 1\n")).toMatch(/alive.*bool/s);
  });

  it("a float takes whole numbers; str and bool only take their own kind", () => {
    ok("extends Node\nfloat speed = 1\nint n = 3\ndef f():\n    speed = 2.5\n    speed = n\n    speed = n / 2\n");
    expect(first("extends Node\nstr title = \"a\"\ndef f():\n    title = 5\n")).toMatch(/str\(/);
    ok("extends Node\nstr title = \"a\"\ndef f(n):\n    title = str(5)\n    title = f\"{n} coins\"\n    title += \"!\"\n");
    expect(first("extends Node\nbool alive = True\ndef f():\n    alive = 0\n")).toMatch(/alive/);
    ok("extends Node\nbool alive = True\ndef f(hp):\n    alive = hp > 0\n    alive = not alive\n");
  });

  it("typed values work inside functions too", () => {
    expect(first("extends Node\non start:\n    int n = 0\n    n = \"a\"\n")).toMatch(/n/);
    ok("extends Node\non start:\n    int n = 0\n    n += 2\n");
  });

  it("const can never be set again", () => {
    expect(first("extends Node\nconst MAX = 3\ndef f():\n    MAX = 4\n")).toMatch(/MAX.*const/s);
    expect(first("extends Node\non start:\n    const x = 1\n    x += 1\n")).toMatch(/const/);
    expect(first("extends Node\nconst MAX\n")).toMatch(/const.*value/s);
    const S = load("extends Node\nconst MAX = 3\nint lives = MAX\n");
    expect(new S().lives).toBe(3);
  });

  it("int(…) and the others still work as conversions", () => {
    const S = load("extends Node\ndef f():\n    var n = int(\"4\")\n    return n + 1\n");
    expect(new S().f()).toBe(5);
  });

  it("the error points at the line that breaks the rule", () => {
    expect(errorsOf("extends Node\nint health = 100\n\ndef f():\n    health = \"x\"\n")[0].line).toBe(5);
  });
});

describe("typed values inside action hooks", () => {
  it("are checked too", () => {
    expect(first("extends Node\nint n = 0\non press jump:\n    n = \"x\"\n")).toMatch(/n is an int/);
  });
});
