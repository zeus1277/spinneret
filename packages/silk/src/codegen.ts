/** Silk syntax tree → a JavaScript module, with a line map back to the Silk source. */
import { SilkError } from "./lexer.ts";
import type { Expr, Item, Program, Stmt } from "./parser.ts";

export type EngineTable = {
  globals: Record<string, "class" | "value">;
  types: Record<string, { extends: string | null; members: string[] }>;
};

/** move_and_slide → moveAndSlide. camelCase, _hooks and SCREAMING_CASE stay as they are. */
export function toCamel(name: string): string {
  if (!/^[a-z][a-z0-9]*(_[a-z0-9]+)+$/.test(name)) return name;
  return name.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());
}
/** moveAndSlide → move_and_slide (for messages, so suggestions look like Silk). */
export function toSnake(name: string): string {
  if (!/^[a-z][a-zA-Z0-9]*$/.test(name)) return name;
  return name.replace(/[A-Z]/g, (c) => "_" + c.toLowerCase());
}

const JS_RESERVED = new Set("arguments await break case catch class const debugger default delete do enum export extends false finally function implements import instanceof interface let new package private protected public static super switch this throw try typeof var void with yield eval".split(" "));
const safe = (n: string) => (JS_RESERVED.has(n) ? `${n}_` : n);

/** Built-in functions: what they turn into. `h` marks a helper that has to be included. */
export const BUILTINS: Record<string, { js: string; h?: string }> = {
  print: { js: "console.log" },
  isinstance: { js: "__k.isinstance", h: "isinstance" },
  pressed: { js: "__e.Input.isActionPressed" },
  just_pressed: { js: "__e.Input.isActionJustPressed" },
  just_released: { js: "__e.Input.isActionJustReleased" },
  axis: { js: "__e.Input.getAxis" },
  range: { js: "__k.range", h: "range" },
  len: { js: "__k.len", h: "len" },
  abs: { js: "Math.abs" },
  min: { js: "Math.min" },
  max: { js: "Math.max" },
  floor: { js: "Math.floor" },
  ceil: { js: "Math.ceil" },
  round: { js: "Math.round" },
  sqrt: { js: "Math.sqrt" },
  sin: { js: "Math.sin" },
  cos: { js: "Math.cos" },
  atan2: { js: "Math.atan2" },
  random: { js: "Math.random" },
  randint: { js: "__k.randint", h: "randint" },
  choice: { js: "__k.choice", h: "choice" },
  clamp: { js: "__k.clamp", h: "clamp" },
  lerp: { js: "__k.lerp", h: "lerp" },
  str: { js: "String" },
  int: { js: "__k.int", h: "int" },
  float: { js: "Number" },
  wait: { js: "__k.wait", h: "wait" },
  keys: { js: "Object.keys" },
  values: { js: "Object.values" },
  items: { js: "Object.entries" },
};
/** JavaScript's own globals that Silk scripts may use as they are. */
const JS_GLOBALS = new Set(["Math", "JSON", "console", "Date", "Promise", "Object", "Array", "Number", "String", "Boolean", "Map", "Set", "setTimeout", "clearTimeout", "performance", "Infinity", "NaN", "undefined"]);
const JS_CLASSES = new Set(["Map", "Set", "Date", "Promise"]);
const CONSTANTS: Record<string, string> = { PI: "Math.PI", INF: "Infinity", TAU: "(Math.PI * 2)" };
/** Python's list, string and dict methods, so Python habits work (an object's own method of the same name wins). */
const PY_METHODS = new Set(["append", "extend", "insert", "remove", "index", "count", "pop", "clear", "copy", "sort", "join", "lower", "upper", "strip", "lstrip", "rstrip", "startswith", "endswith", "replace", "find", "split", "capitalize", "title", "isdigit", "keys", "values", "items", "get", "update"]);
/** Node properties that a bare `x = …` would change by surprise (name renames the node). Use self.x to mean it. */
const RISKY_MEMBERS: Record<string, string> = {
  name: "this node's name",
  script: "this node's script",
  owner: "the scene this node belongs to",
  parent: "this node's parent",
  children: "this node's list of children",
};

const HELPERS: Record<string, string> = {
  py: `py(o, n, a) {
    if (Array.isArray(o)) switch (n) {
      case "append": o.push(a[0]); return null;
      case "extend": o.push(...a[0]); return null;
      case "insert": o.splice(a[0], 0, a[1]); return null;
      case "remove": { const i = o.indexOf(a[0]); if (i < 0) throw new Error(JSON.stringify(a[0]) + " isn't in the list"); o.splice(i, 1); return null; }
      case "index": { const i = o.indexOf(a[0]); if (i < 0) throw new Error(JSON.stringify(a[0]) + " isn't in the list"); return i; }
      case "count": return o.filter((x) => x === a[0]).length;
      case "pop": if (!o.length) throw new Error("pop from an empty list"); return a.length ? o.splice(a[0] < 0 ? o.length + a[0] : a[0], 1)[0] : o.pop();
      case "clear": o.length = 0; return null;
      case "copy": return o.slice();
      case "sort": o.sort((x, y) => (x < y ? -1 : x > y ? 1 : 0)); return null;
    }
    if (typeof o === "string") switch (n) {
      case "join": return Array.from(a[0], String).join(o);
      case "lower": return o.toLowerCase();
      case "upper": return o.toUpperCase();
      case "strip": return o.trim();
      case "lstrip": return o.trimStart();
      case "rstrip": return o.trimEnd();
      case "startswith": return o.startsWith(a[0]);
      case "endswith": return o.endsWith(a[0]);
      case "replace": return o.split(a[0]).join(a[1]);
      case "find": return o.indexOf(a[0]);
      case "count": return a[0] === "" ? o.length + 1 : o.split(a[0]).length - 1;
      case "split": return a.length && a[0] != null ? o.split(a[0]) : o.trim().split(/\\s+/).filter(Boolean);
      case "capitalize": return o.charAt(0).toUpperCase() + o.slice(1).toLowerCase();
      case "title": return o.replace(/\\b\\w/g, (c) => c.toUpperCase());
      case "isdigit": return /^\\d+$/.test(o);
    }
    const f = o == null ? undefined : o[n];
    if (typeof f === "function") return f.apply(o, a);
    if (o && typeof o === "object") switch (n) {
      case "keys": return Object.keys(o);
      case "values": return Object.values(o);
      case "items": return Object.entries(o);
      case "get": return a[0] in o ? o[a[0]] : a.length > 1 ? a[1] : null;
      case "update": Object.assign(o, a[0]); return null;
      case "pop": { if (!(a[0] in o)) { if (a.length > 1) return a[1]; throw new Error(JSON.stringify(a[0]) + " isn't in the dict"); } const v = o[a[0]]; delete o[a[0]]; return v; }
      case "clear": for (const k of Object.keys(o)) delete o[k]; return null;
      case "copy": return { ...o };
    }
    throw new Error((o === null || o === undefined ? "None" : typeof o === "object" ? "That" : JSON.stringify(o)) + ' has no "' + n + '"');
  }`,
  range: "range(a, b, s = 1) { if (b === undefined) { b = a; a = 0; } const o = []; if (s > 0) for (let i = a; i < b; i += s) o.push(i); else for (let i = a; i > b; i += s) o.push(i); return o; }",
  len: 'len(x) { return x == null ? 0 : typeof x.length === "number" ? x.length : typeof x.size === "number" ? x.size : Object.keys(x).length; }',
  randint: "randint(a, b) { return a + Math.floor(Math.random() * (b - a + 1)); }",
  choice: "choice(l) { return l[Math.floor(Math.random() * l.length)]; }",
  clamp: "clamp(x, a, b) { return Math.min(Math.max(x, a), b); }",
  lerp: "lerp(a, b, t) { return a + (b - a) * t; }",
  int: "int(x) { return Math.trunc(Number(x)); }",
  wait: "wait(s) { return new Promise((r) => setTimeout(r, s * 1000)); }",
  contains: 'contains(c, x) { return c == null ? false : typeof c === "string" || Array.isArray(c) ? c.includes(x) : c instanceof Set || c instanceof Map ? c.has(x) : x in c; }',
  slice: "slice(o, a, b) { return o.slice(a ?? 0, b ?? undefined); }",
  isinstance: "isinstance(x, T) { return x instanceof T; }",
  at: "at(o, i) { return o.at ? o.at(i) : o[i]; }",
};

/** Levenshtein distance, for "did you mean". */
function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
function suggest(name: string, candidates: string[]): string | null {
  let best: string | null = null;
  let bestD = Infinity;
  for (const c of candidates) {
    const d = distance(name.toLowerCase(), c.toLowerCase());
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best && bestD <= Math.max(2, Math.floor(name.length / 3)) ? best : null;
}

type Scope = { locals: Set<string>; delta: boolean };

export type Generated = { lines: string[]; srcLines: number[] };

export class CodeGen {
  private out: string[] = [];
  private src: number[] = [];
  private indent = 1;
  private helpers = new Set<string>();
  private fields = new Set<string>();
  private methods = new Set<string>();
  private members: Set<string>;
  private everyCount = 0;

  private program: Program;
  private engine: EngineTable;
  private className: string;
  /** For short Help snippets: names defined elsewhere are allowed. */
  lenient = false;
  /** Debug build: every line can report its values to a breakpoint (see the runtime's debugger). */
  debug = false;
  /** The script's path in the project, for breakpoints ("scripts/hero.silk"). */
  file = "script.silk";

  constructor(program: Program, engine: EngineTable, className: string) {
    this.program = program;
    this.engine = engine;
    this.className = className;
    const base = program.extends ?? "Node";
    if (!engine.types[base] && engine.globals[base] !== "class") {
      const s = suggest(base, Object.keys(engine.types));
      throw new SilkError(`I don't know a node type called "${base}".${s ? ` Did you mean ${s}?` : ""}`, program.extendsLine, program.extendsCol);
    }
    this.members = new Set(engine.types[base]?.members ?? engine.types.Node?.members ?? []);
    for (const it of program.items) {
      if (it.k === "var" && this.members.has(toCamel(it.name)))
        throw new SilkError(`${it.name} is already one of the ${base}'s own values, so it can't be made again here. To set it when the game starts, put "${it.name} = …" inside "on start:".`, it.line, it.col);
      if (it.k === "var") this.fields.add(toCamel(it.name));
      if (it.k === "signal") this.fields.add(toCamel(it.name));
      if (it.k === "def") this.methods.add(toCamel(it.name));
    }
  }

  private emit(code: string, line: number) {
    // Code with line breaks (an inline fn with a body) keeps each line's own place.
    for (const part of code.split("\n")) {
      this.out.push("  ".repeat(this.indent) + part);
      this.src.push(line);
    }
  }

  generate(): Generated {
    const p = this.program;
    const base = p.extends ?? "Node";
    const head: string[] = [];
    // Fields
    for (const it of p.items) {
      if (it.k === "var") this.emit(`${toCamel(it.name)} = ${it.init ? this.expr(it.init, { locals: new Set(), delta: false }) : "null"};`, it.line);
      if (it.k === "signal") this.emit(`${toCamel(it.name)} = new __e.Signal();`, it.line);
    }
    type AnyHook = { k: string; name: string; params: string[]; body: Stmt[]; line: number; seconds: number; target: Expr; signal: string };
    const hooks = (k: string) => p.items.filter((i) => i.k === k) as unknown as AnyHook[];
    const defNames = new Set(hooks("def").map((d) => toCamel(d.name)));
    const clash = (hook: string, method: string, line: number) => {
      if (defNames.has(method)) throw new SilkError(`Use either "${hook}:" or "def ${method}()", not both.`, line, 1);
    };
    // every N seconds: a counter each
    const everys = hooks("every").map((h) => ({ h, field: `__every${this.everyCount++}` }));
    for (const e of everys) this.emit(`${e.field} = 0;`, e.h.line);

    // _ready: connect "when"s, then the "on start" bodies
    const starts = hooks("start");
    const whens = hooks("when");
    if (starts.length || whens.length) {
      clash("on start", "_ready", (starts[0] ?? whens[0]).line);
      const async = starts.some((h) => usesAwait(h.body));
      this.method(`${async ? "async " : ""}_ready()`, (starts[0] ?? whens[0]).line, () => {
        for (const w of whens) this.when(w, { locals: new Set(), delta: false });
        for (const s of starts) this.body(s.body, { locals: new Set(), delta: false }, true);
      });
    }
    const frames = hooks("frame");
    const actions = p.items.filter((i) => i.k === "action") as Extract<Item, { k: "action" }>[];
    if (frames.length || everys.length || actions.length) {
      const first = frames[0] ?? everys[0]?.h ?? actions[0];
      clash("every frame", "_process", first.line);
      const async = [...frames, ...everys.map((e) => e.h), ...actions].some((h) => usesAwait(h.body));
      this.method(`${async ? "async " : ""}_process(delta)`, first.line, () => {
        for (const e of everys) {
          this.emit(`this.${e.field} += delta;`, e.h.line);
          this.emit(`while (this.${e.field} >= ${e.h.seconds}) {`, e.h.line);
          this.indent++;
          this.emit(`this.${e.field} -= ${e.h.seconds};`, e.h.line);
          this.body(e.h.body, { locals: new Set(["delta"]), delta: true }, true);
          this.indent--;
          this.emit("}", e.h.line);
        }
        // on press / release / hold <action>: checked every frame
        const CHECK = { press: "isActionJustPressed", release: "isActionJustReleased", hold: "isActionPressed" };
        for (const a of actions) {
          this.emit(`if (__e.Input.${CHECK[a.when]}(${JSON.stringify(a.action)})) {`, a.line);
          this.indent++;
          this.body(a.body, { locals: new Set(["delta"]), delta: true }, true);
          this.indent--;
          this.emit("}", a.line);
        }
        for (const f of frames) this.body(f.body, { locals: new Set(["delta"]), delta: true }, true);
      });
    }
    const physics = hooks("physics");
    if (physics.length) {
      clash("every physics frame", "_physicsProcess", physics[0].line);
      const async = physics.some((h) => usesAwait(h.body));
      this.method(`${async ? "async " : ""}_physicsProcess(delta)`, physics[0].line, () => {
        for (const f of physics) this.body(f.body, { locals: new Set(["delta"]), delta: true }, true);
      });
    }
    for (const d of hooks("def")) {
      const defaults = (d as unknown as { defaults: (Expr | null)[] }).defaults ?? [];
      const params = d.params.map((pn, i) => (defaults[i] ? `${safe(pn)} = ${this.expr(defaults[i]!, { locals: new Set(), delta: false })}` : safe(pn)));
      const async = usesAwait(d.body);
      this.method(`${async ? "async " : ""}${toCamel(d.name)}(${params.join(", ")})`, d.line, () =>
        this.body(d.body, { locals: new Set(d.params), delta: false }, true),
      );
    }
    head.push(`import * as __e from "@engine/runtime";`);
    if (this.helpers.size) head.push(`const __k = { ${[...this.helpers].map((h) => HELPERS[h]).join(", ")} };`);
    if (this.debug) head.push(`const __dbg = globalThis.__silkDebug ??= { on: false, bps: new Set(), hit() {} };`);
    head.push(`export default class ${this.className} extends __e.${base} {`);
    const lines = [...head, ...this.out, "}"];
    const srcLines = [...head.map(() => 1), ...this.src, this.src[this.src.length - 1] ?? 1];
    return { lines, srcLines };
  }

  private method(sig: string, line: number, body: () => void) {
    this.emit(`${sig} {`, line);
    this.indent++;
    body();
    this.indent--;
    this.emit("}", line);
  }

  /** A block of statements. Names first assigned here become `let` at the top of the function. */
  private body(stmts: Stmt[], scope: Scope, declareLocals: boolean) {
    if (declareLocals) {
      const fresh = new Set<string>();
      collectLocals(stmts, (n, explicit) => {
        // "var x" always makes a local; a plain "x = …" does unless x is the script's or the node's.
        if (!scope.locals.has(n) && (explicit || !this.isScriptOrNodeName(n))) fresh.add(n);
      });
      for (const n of fresh) scope.locals.add(n);
      if (fresh.size) this.emit(`let ${[...fresh].map(safe).join(", ")};`, stmts[0]?.line ?? 1);
    }
    for (const s of stmts) this.stmt(s, scope);
  }

  private isScriptOrNodeName(n: string): boolean {
    const c = toCamel(n);
    return this.fields.has(c) || this.methods.has(c) || this.members.has(c);
  }

  private stmt(s: Stmt, scope: Scope) {
    if (this.debug) {
      // A breakpoint here hands over the values this line can see. Costs one check when the debugger is off.
      const key = JSON.stringify(`${this.file}:${s.line}`);
      const names = [...scope.locals].filter((n) => n !== "delta" || scope.delta).map((n) => `${JSON.stringify(n)}: ${safe(n)}`);
      this.emit(`if (__dbg.on && __dbg.bps.has(${key})) __dbg.hit(${JSON.stringify(this.file)}, ${s.line}, this, { ${names.join(", ")} });`, s.line);
    }
    switch (s.k) {
      case "expr":
        return this.emit(`${this.expr(s.expr, scope)};`, s.line);
      case "var":
        scope.locals.add(s.name); // declared with let at the top of the function
        return this.emit(`${safe(s.name)} = ${s.init ? this.expr(s.init, scope) : "null"};`, s.line);
      case "assign": {
        const target = this.target(s.target, scope);
        const value = this.expr(s.value, scope);
        if (s.op === "//=") return this.emit(`${target} = Math.floor(${target} / (${value}));`, s.line);
        return this.emit(`${target} ${s.op} ${value};`, s.line);
      }
      case "if":
        s.branches.forEach((b, i) => {
          this.emit(`${i ? "} else if" : "if"} (${this.expr(b.cond, scope)}) {`, b.cond.line);
          this.indent++;
          this.body(b.body, scope, false);
          this.indent--;
        });
        if (s.else) {
          this.emit("} else {", s.line);
          this.indent++;
          this.body(s.else, scope, false);
          this.indent--;
        }
        return this.emit("}", s.line);
      case "while":
        this.emit(`while (${this.expr(s.cond, scope)}) {`, s.line);
        this.indent++;
        this.body(s.body, scope, false);
        this.indent--;
        return this.emit("}", s.line);
      case "for": {
        for (const n of s.names) scope.locals.add(n);
        const binding = s.names.length > 1 ? `[${s.names.map(safe).join(", ")}]` : safe(s.names[0]);
        // Plain objects (dicts) loop over their keys, like Python.
        this.emit(`for (${binding} of __k.iter(${this.expr(s.iter, scope)})) {`, s.line);
        this.helpers.add("iter");
        this.indent++;
        this.body(s.body, scope, false);
        this.indent--;
        return this.emit("}", s.line);
      }
      case "return":
        return this.emit(s.value ? `return ${this.expr(s.value, scope)};` : "return;", s.line);
      case "break":
      case "continue":
        return this.emit(`${s.k};`, s.line);
      case "pass":
        return;
      case "when":
        return this.when(s, scope);
    }
  }

  private when(w: { target: Expr; signal: string; params: string[]; body: Stmt[]; line: number }, scope: Scope) {
    const target = this.expr(w.target, scope);
    const inner: Scope = { locals: new Set([...scope.locals, ...w.params]), delta: scope.delta };
    const async = usesAwait(w.body) ? "async " : "";
    this.emit(`${target}.${w.signal}.connect(${async}(${w.params.map(safe).join(", ")}) => {`, w.line);
    this.indent++;
    this.body(w.body, inner, true);
    this.indent--;
    this.emit("});", w.line);
  }

  /** Something that can be assigned to. */
  private target(e: Expr, scope: Scope): string {
    if (e.k === "name") {
      if (scope.locals.has(e.name)) return safe(e.name);
      const c = toCamel(e.name);
      if (this.members.has(c) && !this.fields.has(c) && RISKY_MEMBERS[c])
        throw new SilkError(`"${e.name}" is ${RISKY_MEMBERS[c]}, so "${e.name} = …" would change it. For your own variable use another word (like kind or label), or write var ${e.name} = … the first time; to really change it, write self.${e.name} = ….`, e.line, e.col);
      if (this.fields.has(c) || this.members.has(c)) return `this.${c}`;
      if (this.engine.globals[e.name]) throw new SilkError(`"${e.name}" belongs to the engine and can't be changed.`, e.line, e.col);
      return safe(e.name);
    }
    return this.expr(e, scope);
  }

  expr(e: Expr, scope: Scope): string {
    switch (e.k) {
      case "num":
        return e.value;
      case "str":
        return JSON.stringify(e.value);
      case "fstr":
        return "`" + e.parts.map((p) => (typeof p === "string" ? p.replace(/[`\\$]/g, (c) => "\\" + c) : "${" + this.expr(p, scope) + "}")).join("") + "`";
      case "const":
        return e.value;
      case "self":
        return "this";
      case "nodepath":
        return `this.getNode(${JSON.stringify(e.path)})`;
      case "list":
        return `[${e.items.map((i) => this.expr(i, scope)).join(", ")}]`;
      case "dict":
        // Bare keys are names, so they get the engine's spelling (needs_ground → needsGround); quoted keys stay as written.
        return `{ ${e.entries.map((en) => `${typeof en.key === "string" ? JSON.stringify(en.bare ? toCamel(en.key) : en.key) : `[${this.expr(en.key, scope)}]`}: ${this.expr(en.value, scope)}`).join(", ")} }`;
      case "unary":
        return `${e.op}(${this.expr(e.arg, scope)})`;
      case "await":
        return `(await ${this.expr(e.arg, scope)})`;
      case "ternary":
        return `(${this.expr(e.cond, scope)} ? ${this.expr(e.then, scope)} : ${this.expr(e.else, scope)})`;
      case "lambda": {
        const inner: Scope = { locals: new Set([...scope.locals, ...e.params]), delta: scope.delta };
        if (!e.block) return `((${e.params.map(safe).join(", ")}) => ${this.expr(e.body!, inner)})`;
        // A body: generate it on the side, then hand it back as several lines.
        const saved = { out: this.out, src: this.src, indent: this.indent };
        this.out = [];
        this.src = [];
        this.indent = 1;
        this.body(e.block, inner, true);
        const lines = this.out;
        Object.assign(this, saved);
        const async = usesAwait(e.block) ? "async " : "";
        return `(${async}(${e.params.map(safe).join(", ")}) => {\n${lines.join("\n")}\n})`;
      }
      case "binary": {
        const l = this.expr(e.left, scope);
        const r = this.expr(e.right, scope);
        if (e.op === "in") {
          this.helpers.add("contains");
          return `__k.contains(${r}, ${l})`;
        }
        if (e.op === "not in") {
          this.helpers.add("contains");
          return `!__k.contains(${r}, ${l})`;
        }
        if (e.op === "//") return `Math.floor(${l} / ${r})`;
        const op = e.op === "==" || e.op === "is" ? "===" : e.op === "!=" || e.op === "is not" ? "!==" : e.op;
        return `(${l} ${op} ${r})`;
      }
      case "member":
        return `${this.expr(e.obj, scope)}${e.optional ? "?." : "."}${toCamel(e.name)}`;
      case "index": {
        const obj = this.expr(e.obj, scope);
        if (e.index.k === "unary" && e.index.op === "-" && e.index.arg.k === "num") {
          this.helpers.add("at");
          return `__k.at(${obj}, -${e.index.arg.value})`;
        }
        return `${obj}[${this.expr(e.index, scope)}]`;
      }
      case "slice":
        this.helpers.add("slice");
        return `__k.slice(${this.expr(e.obj, scope)}, ${e.start ? this.expr(e.start, scope) : "0"}, ${e.end ? this.expr(e.end, scope) : "undefined"})`;
      case "call":
        return this.call(e, scope);
      case "name":
        return this.name(e, scope, false);
    }
  }

  private call(e: Extract<Expr, { k: "call" }>, scope: Scope): string {
    const args = e.args.map((a) => this.expr(a, scope)).join(", ");
    const c = e.callee;
    if (c.k === "name" && !scope.locals.has(c.name)) {
      if (c.name === "isinstance" && e.args.length === 2) return `(${this.expr(e.args[0], scope)} instanceof ${this.expr(e.args[1], scope)})`;
      const b = BUILTINS[c.name];
      if (b && !this.isScriptOrNodeName(c.name)) {
        if (b.h) this.helpers.add(b.h);
        return `${b.js}(${args})`;
      }
      if (this.engine.globals[c.name] === "class") return `new __e.${c.name}(${args})`;
      if (JS_CLASSES.has(c.name)) return `new ${c.name}(${args})`;
      return `${this.name(c, scope, true)}(${args})`;
    }
    if (c.k === "member" && !c.optional && !e.optional && PY_METHODS.has(c.name)) {
      this.helpers.add("py");
      return `__k.py(${this.expr(c.obj, scope)}, ${JSON.stringify(c.name)}, [${args}])`;
    }
    return `${this.expr(c, scope)}${e.optional ? "?." : ""}(${args})`;
  }

  /** A bare name: local, the script's own, the node's, the engine's, or a mistake. */
  private name(e: Extract<Expr, { k: "name" }>, scope: Scope, called: boolean): string {
    const n = e.name;
    if (scope.locals.has(n)) return safe(n);
    const c = toCamel(n);
    if (this.fields.has(c)) return `this.${c}`;
    if (this.methods.has(c)) return called ? `this.${c}` : `((...a) => this.${c}(...a))`;
    if (this.members.has(c)) return called ? `this.${c}` : `this.${c}`;
    if (this.engine.globals[n]) return `__e.${n}`;
    if (CONSTANTS[n]) return CONSTANTS[n];
    if (JS_GLOBALS.has(n)) return n;
    if (BUILTINS[n]) {
      const b = BUILTINS[n];
      if (b.h) this.helpers.add(b.h);
      return b.js;
    }
    // Engine functions in Silk spelling: noise_map → noiseMap.
    if (c !== n && this.engine.globals[c]) return `__e.${c}`;
    if (this.lenient) return safe(n);
    if (n === "delta" && !scope.delta) throw new SilkError('"delta" only exists inside "every frame:" and "every physics frame:".', e.line, e.col);
    const pool = [
      ...scope.locals,
      ...[...this.fields, ...this.methods, ...this.members].map(toSnake),
      ...Object.keys(this.engine.globals),
      ...Object.keys(BUILTINS),
    ];
    const s = suggest(n, pool);
    throw new SilkError(`I don't know what "${n}" is.${s ? ` Did you mean "${s}"?` : " Give it a value first, or check the spelling."}`, e.line, e.col);
  }
}

/** Names a block assigns to (for `let`). Doesn't look inside `when` bodies or inline functions: those are their own scopes. */
function collectLocals(stmts: Stmt[], add: (n: string, explicit: boolean) => void) {
  for (const s of stmts) {
    if (s.k === "assign" && s.target.k === "name" && s.op === "=") add(s.target.name, false);
    if (s.k === "var") add(s.name, true);
    if (s.k === "for") s.names.forEach((n) => add(n, true));
    if (s.k === "if") {
      s.branches.forEach((b) => collectLocals(b.body, add));
      if (s.else) collectLocals(s.else, add);
    }
    if (s.k === "while" || s.k === "for") collectLocals(s.body, add);
  }
}

/** Does a block use await (outside nested when/fn)? Then its function must be async. */
function usesAwait(stmts: Stmt[]): boolean {
  const inExpr = (e: Expr | null): boolean => {
    if (!e) return false;
    switch (e.k) {
      case "await":
        return true;
      case "unary":
        return inExpr(e.arg);
      case "binary":
        return inExpr(e.left) || inExpr(e.right);
      case "ternary":
        return inExpr(e.cond) || inExpr(e.then) || inExpr(e.else);
      case "call":
        return inExpr(e.callee) || e.args.some(inExpr);
      case "member":
        return inExpr(e.obj);
      case "index":
        return inExpr(e.obj) || inExpr(e.index);
      case "list":
        return e.items.some(inExpr);
      case "dict":
        return e.entries.some((en) => inExpr(en.value));
      case "fstr":
        return e.parts.some((p) => typeof p !== "string" && inExpr(p));
      default:
        return false;
    }
  };
  return stmts.some((s) => {
    switch (s.k) {
      case "expr":
        return inExpr(s.expr);
      case "assign":
        return inExpr(s.value) || inExpr(s.target);
      case "var":
        return inExpr(s.init);
      case "return":
        return inExpr(s.value);
      case "if":
        return s.branches.some((b) => inExpr(b.cond) || usesAwait(b.body)) || (s.else ? usesAwait(s.else) : false);
      case "while":
        return inExpr(s.cond) || usesAwait(s.body);
      case "for":
        return inExpr(s.iter) || usesAwait(s.body);
      default:
        return false;
    }
  });
}

HELPERS.iter = "iter(x) { return x == null ? [] : typeof x[Symbol.iterator] === \"function\" ? x : Object.keys(x); }";
