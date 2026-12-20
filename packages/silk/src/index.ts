/**
 * Silk: the engine's own scripting language. Python-style and readable by anyone, compiled to JavaScript.
 *
 *   extends CharacterBody2D
 *   var speed = 95
 *   every frame:
 *       velocity.x = axis("move_left", "move_right") * speed
 *       move_and_slide(delta)
 */
import { SilkError } from "./lexer.ts";
import { checkTypes } from "./types.ts";
import { parse } from "./parser.ts";
import { CodeGen, toCamel, toSnake, BUILTINS, type EngineTable } from "./codegen.ts";
import engineTable from "./engine.json" with { type: "json" };

export { toCamel, toSnake, SilkError, type EngineTable };
export { parse } from "./parser.ts";
export { tokenize } from "./lexer.ts";

export type SilkDiagnostic = { line: number; col: number; message: string };
export type SourceMapV3 = { version: 3; file: string; sources: string[]; sourcesContent: string[]; names: string[]; mappings: string };
export type CompileResult = {
  /** The JavaScript module (with an inline source map). Empty when there are errors. */
  code: string;
  errors: SilkDiagnostic[];
  /** For each line of `code` (0-based), the Silk line (1-based) it came from. */
  lineMap: number[];
  map: SourceMapV3;
};

export const ENGINE_TABLE = engineTable as EngineTable;
/** The engine table (every engine name and every node type's members), for the editor. */
export const SILK_ENGINE = ENGINE_TABLE;
/** Silk's built-in functions (print, pressed, range…). */
export const BUILTIN_NAMES = Object.keys(BUILTINS);

/** "scripts/player_movement.silk" → "PlayerMovement". */
function classNameFor(file: string): string {
  const base = file.split(/[\\/]/).pop()!.replace(/\.[^.]+$/, "");
  const name = base
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join("");
  return !name ? "Script" : /^[0-9]/.test(name) ? `_${name}` : name;
}

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function vlq(n: number): string {
  let v = n < 0 ? (-n << 1) | 1 : n << 1;
  let out = "";
  do {
    let digit = v & 31;
    v >>>= 5;
    if (v > 0) digit |= 32;
    out += B64[digit];
  } while (v > 0);
  return out;
}

/** One segment per generated line, pointing at column 0 of its Silk line. */
function buildMap(file: string, source: string, srcLines: number[]): SourceMapV3 {
  let prev = 0;
  const mappings = srcLines
    .map((l, i) => {
      const line0 = l - 1;
      const seg = i === 0 ? vlq(0) + vlq(0) + vlq(line0) + vlq(0) : vlq(0) + vlq(0) + vlq(line0 - prev) + vlq(0);
      prev = line0;
      return seg;
    })
    .join(";");
  return { version: 3, file: file.replace(/\.silk$/, ".js"), sources: [file], sourcesContent: [source], names: [], mappings };
}

function base64(s: string): string {
  const g = globalThis as { btoa?: (s: string) => string; Buffer?: { from(s: string, e: string): { toString(e: string): string } } };
  if (g.Buffer) return g.Buffer.from(s, "utf8").toString("base64");
  return g.btoa!(unescape(encodeURIComponent(s)));
}

export function compile(source: string, opts: { file?: string; engine?: EngineTable; lenient?: boolean; debug?: boolean } = {}): CompileResult {
  const file = opts.file ?? "script.silk";
  const empty = buildMap(file, source, []);
  try {
    const program = parse(source);
    const cg = new CodeGen(program, opts.engine ?? ENGINE_TABLE, classNameFor(file));
    cg.lenient = !!opts.lenient;
    cg.debug = !!opts.debug;
    cg.file = file;
    const gen = cg.generate();
    checkTypes(program);
    const map = buildMap(file, source, gen.srcLines);
    const code = gen.lines.join("\n") + `\n//# sourceMappingURL=data:application/json;base64,${base64(JSON.stringify(map))}\n`;
    return { code, errors: [], lineMap: gen.srcLines, map };
  } catch (e) {
    if (e instanceof SilkError) return { code: "", errors: [{ line: e.line, col: e.col, message: e.message }], lineMap: [], map: empty };
    throw e;
  }
}
