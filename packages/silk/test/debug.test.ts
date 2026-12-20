/** Silk breakpoints: in a debug build each line can report its values when a breakpoint is set on it. */
import { describe, it, expect, beforeEach } from "vitest";
import { compile } from "../src/index.ts";

type Dbg = { on: boolean; bps: Set<string>; hit: (file: string, line: number, self: unknown, locals: Record<string, unknown>) => void };
const g = globalThis as unknown as { __silkDebug?: Dbg };

function load(src: string, debug: boolean) {
  const out = compile(src, { file: "scripts/hero.silk", lenient: true, debug });
  if (out.errors.length) throw new Error(out.errors[0].message);
  const body = out.code
    .replace(/^import \* as __e from "@engine\/runtime";$/m, "const __e = { Node: class {} };")
    .replace(/^\/\/# sourceMappingURL=.*$/m, "")
    .replace("export default class", "return class");
  return { S: new Function(body)(), code: out.code };
}

const SRC = `extends Node
total = 0
def add(n):
    doubled = n * 2
    total += doubled
    return total
`;

describe("Silk breakpoints", () => {
  beforeEach(() => {
    delete g.__silkDebug;
  });

  it("a normal build has no probes", () => {
    expect(load(SRC, false).code).not.toContain("__silkDebug");
  });

  it("a debug build reports the line's values when a breakpoint is set there", () => {
    const { S } = load(SRC, true);
    const hits: { line: number; locals: Record<string, unknown> }[] = [];
    g.__silkDebug!.on = true;
    g.__silkDebug!.bps.add("scripts/hero.silk:5");
    g.__silkDebug!.hit = (file, line, _self, locals) => hits.push({ line, locals: { ...locals } });
    expect(new S().add(3)).toBe(6);
    expect(hits).toEqual([{ line: 5, locals: { n: 3, doubled: 6 } }]);
  });

  it("with the debugger off, nothing is reported", () => {
    const { S } = load(SRC, true);
    let hit = false;
    g.__silkDebug!.bps.add("scripts/hero.silk:5");
    g.__silkDebug!.hit = () => (hit = true);
    new S().add(1);
    expect(hit).toBe(false);
  });
});
