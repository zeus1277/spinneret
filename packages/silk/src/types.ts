/**
 * Silk's type rules for declared values. Nothing here is needed for a plain "health = 100": that value can
 * hold anything later. "int health = 100" (or float, str, bool) fixes what it holds, and "const" fixes the
 * value itself. These are checked when the script is compiled, wherever the kind of a new value can be
 * worked out (a number, some text, another typed value, int(…), a comparison…). Values whose kind can't be
 * known until the game runs are let through.
 */
import { SilkError } from "./lexer.ts";
import type { Expr, Item, Program, SilkType, Stmt, VarDecl } from "./parser.ts";

type Decl = { type: SilkType | null; constant: boolean };
type Scope = Map<string, Decl>;

const KIND: Record<SilkType, string> = { int: "a whole number", float: "a number", str: "text", bool: "True or False" };
const WHAT: Record<SilkType, string> = { int: "an int (a whole number)", float: "a float (a number)", str: "a str (text)", bool: "a bool (True or False)" };

/** Built-ins whose answer is always the same kind. */
const RETURNS: Record<string, SilkType> = {
  int: "int", len: "int", floor: "int", ceil: "int", round: "int", randint: "int",
  float: "float", sqrt: "float", sin: "float", cos: "float", atan2: "float", random: "float", lerp: "float",
  str: "str",
  isinstance: "bool", pressed: "bool", just_pressed: "bool", just_released: "bool",
};
/** Built-ins that answer with the kind of numbers they were given. */
const NUMERIC = new Set(["abs", "min", "max", "clamp"]);
const COMPARE = new Set(["==", "!=", "<", ">", "<=", ">=", "in", "not in", "is", "is not"]);

export function checkTypes(p: Program): void {
  new Checker(p).run();
}

class Checker {
  private fields: Scope = new Map();
  /** Names the script itself defines (functions, signals): built-in answers don't apply to them. */
  private own = new Set<string>();
  private scopes: Scope[] = [];
  private program: Program;
  constructor(p: Program) {
    this.program = p;
  }

  run() {
    for (const it of this.program.items) {
      if (it.k === "def" || it.k === "signal") this.own.add(it.name);
    }
    for (const it of this.program.items) {
      if (it.k === "var") {
        if (it.init) this.walkExpr(it.init);
        this.checkDecl(it);
        this.fields.set(it.name, { type: it.type ?? null, constant: !!it.constant });
      }
    }
    for (const it of this.program.items) this.item(it);
  }

  private item(it: Item): void {
    switch (it.k) {
      case "def":
        return this.body(it.body, it.params);
      case "start":
      case "frame":
      case "physics":
      case "every":
        return this.body(it.body, it.k === "frame" || it.k === "physics" || it.k === "every" ? ["delta"] : []);
      case "when":
        this.walkExpr(it.target);
        return this.body(it.body, it.params);
      case "action":
        return this.body(it.body, ["delta"]);
    }
  }

  private body(stmts: Stmt[], params: string[]) {
    const scope: Scope = new Map();
    for (const p of params) scope.set(p, { type: null, constant: false });
    this.scopes.push(scope);
    for (const s of stmts) this.stmt(s);
    this.scopes.pop();
  }

  private lookup(name: string): Decl | null {
    for (let i = this.scopes.length - 1; i >= 0; i--) {
      const d = this.scopes[i].get(name);
      if (d) return d;
    }
    return this.fields.get(name) ?? null;
  }

  private stmt(s: Stmt): void {
    switch (s.k) {
      case "var":
        if (s.init) this.walkExpr(s.init);
        this.checkDecl(s);
        this.scopes[this.scopes.length - 1].set(s.name, { type: s.type ?? null, constant: !!s.constant });
        return;
      case "assign":
        return this.assign(s);
      case "expr":
        return this.walkExpr(s.expr);
      case "return":
        if (s.value) this.walkExpr(s.value);
        return;
      case "if":
        for (const b of s.branches) {
          this.walkExpr(b.cond);
          this.block(b.body);
        }
        if (s.else) this.block(s.else);
        return;
      case "while":
        this.walkExpr(s.cond);
        return this.block(s.body);
      case "for":
        this.walkExpr(s.iter);
        return this.body(s.body, s.names);
      case "when":
        this.walkExpr(s.target);
        return this.body(s.body, s.params);
    }
  }

  /** if/while bodies share their function's names (as in Python). */
  private block(stmts: Stmt[]) {
    for (const s of stmts) this.stmt(s);
  }

  private assign(s: Extract<Stmt, { k: "assign" }>) {
    this.walkExpr(s.value);
    let name: string | null = null;
    if (s.target.k === "name") name = s.target.name;
    else if (s.target.k === "member" && s.target.obj.k === "self") name = s.target.name;
    else {
      this.walkExpr(s.target);
      return;
    }
    const d = s.target.k === "name" ? this.lookup(name) : (this.fields.get(name) ?? null);
    if (!d) {
      // A new name inside a function: a plain local that can hold anything.
      if (s.target.k === "name" && s.op === "=" && this.scopes.length) this.scopes[this.scopes.length - 1].set(name, { type: null, constant: false });
      return;
    }
    if (d.constant) throw new SilkError(`${name} is a const, so it can't be changed after it's set. If it needs to change, make it with "var" (or just ${name} = …) instead.`, s.line, 1);
    if (!d.type) return;
    if (s.op === "=") return this.fits(name, d.type, this.infer(s.value), s.line, false);
    const op = s.op.slice(0, -1);
    if (d.type === "int" && op === "/") throw new SilkError(`${name} is ${WHAT.int}, so "/=" would make a decimal. Use "//=" to divide and keep a whole number.`, s.line, 1);
    this.fits(name, d.type, this.binary(op, d.type, this.infer(s.value)), s.line, false);
  }

  private checkDecl(d: VarDecl) {
    if (d.type && d.init) this.fits(d.name, d.type, this.infer(d.init), d.line, true);
  }

  /** Does a value of kind `got` fit in `name`, which holds `want`? */
  private fits(name: string, want: SilkType, got: SilkType | null, line: number, starting: boolean) {
    if (!got || got === want || (want === "float" && got === "int")) return;
    const verb = starting ? "start as" : "hold";
    let fix: string;
    if (want === "int" && got === "float") fix = `Round it first: ${name} = round(…), floor(…) or int(…).`;
    else if (want === "int") fix = `To turn ${KIND[got]} into a whole number, convert it: ${name} = int(…).`;
    else if (want === "float") fix = `Convert it: ${name} = float(…).`;
    else if (want === "str") fix = `Convert it: ${name} = str(…), or use an f-string like f"{…}".`;
    else fix = `Use a comparison, like ${name} = health > 0, or True / False.`;
    const what = want === "int" && got === "float" ? "a decimal" : KIND[got];
    throw new SilkError(`${name} is ${WHAT[want]}, so it can't ${verb} ${what}. ${fix}`, line, 1);
  }

  /** The kind of value an expression makes, when it can be known before the game runs. */
  private infer(e: Expr): SilkType | null {
    switch (e.k) {
      case "num":
        return /[.eE]/.test(e.value) && !/^0x/i.test(e.value) ? "float" : "int";
      case "str":
      case "fstr":
        return "str";
      case "const":
        return e.value === "null" ? null : "bool";
      case "name":
        return this.lookup(e.name)?.type ?? null;
      case "member":
        return e.obj.k === "self" ? (this.fields.get(e.name)?.type ?? null) : null;
      case "unary":
        if (e.op === "not") return "bool";
        return e.op === "-" || e.op === "+" ? this.numeric(this.infer(e.arg)) : null;
      case "binary":
        return this.binary(e.op, this.infer(e.left), this.infer(e.right));
      case "ternary": {
        const a = this.infer(e.then);
        const b = this.infer(e.else);
        if (a === b) return a;
        return (a === "int" || a === "float") && (b === "int" || b === "float") ? "float" : null;
      }
      case "call": {
        if (e.callee.k !== "name" || this.own.has(e.callee.name) || this.lookup(e.callee.name)) return null;
        const r = RETURNS[e.callee.name];
        if (r) return r;
        if (NUMERIC.has(e.callee.name)) {
          const kinds = e.args.map((a) => this.infer(a));
          if (kinds.length && kinds.every((k) => k === "int")) return "int";
          if (kinds.length && kinds.every((k) => k === "int" || k === "float")) return "float";
        }
        return null;
      }
      default:
        return null;
    }
  }

  private numeric(t: SilkType | null): SilkType | null {
    return t === "int" || t === "float" ? t : null;
  }

  private binary(op: string, a: SilkType | null, b: SilkType | null): SilkType | null {
    if (COMPARE.has(op)) return "bool";
    if (op === "and" || op === "or") return a === "bool" && b === "bool" ? "bool" : null;
    if (op === "+" && (a === "str" || b === "str")) return a === "str" && b === "str" ? "str" : a === "str" ? "str" : null;
    const na = this.numeric(a);
    const nb = this.numeric(b);
    if (!na || !nb) return null;
    if (op === "/") return "float";
    if (["+", "-", "*", "//", "%", "**"].includes(op)) return na === "int" && nb === "int" ? "int" : "float";
    return null;
  }

  /** Look inside expressions for block functions (fn(x): with lines under it). */
  private walkExpr(e: Expr): void {
    switch (e.k) {
      case "lambda":
        if (e.block) this.body(e.block, e.params);
        return;
      case "list":
        return e.items.forEach((x) => this.walkExpr(x));
      case "dict":
        return e.entries.forEach((x) => this.walkExpr(x.value));
      case "unary":
      case "await":
        return this.walkExpr(e.arg);
      case "binary":
        this.walkExpr(e.left);
        return this.walkExpr(e.right);
      case "ternary":
        this.walkExpr(e.cond);
        this.walkExpr(e.then);
        return this.walkExpr(e.else);
      case "call":
        this.walkExpr(e.callee);
        return e.args.forEach((x) => this.walkExpr(x));
      case "member":
        return this.walkExpr(e.obj);
      case "index":
        this.walkExpr(e.obj);
        return this.walkExpr(e.index);
      case "fstr":
        return e.parts.forEach((x) => typeof x !== "string" && this.walkExpr(x));
    }
  }
}
