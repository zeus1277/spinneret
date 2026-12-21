/** Silk's parser: tokens → a small syntax tree. */
import { SilkError, tokenize, type Token } from "./lexer.ts";

export type Expr =
  | { k: "name"; name: string; line: number; col: number }
  | { k: "num"; value: string; line: number }
  | { k: "str"; value: string; line: number }
  | { k: "fstr"; parts: (string | Expr)[]; line: number }
  | { k: "const"; value: "true" | "false" | "null"; line: number }
  | { k: "self"; line: number }
  | { k: "nodepath"; path: string; line: number }
  | { k: "list"; items: Expr[]; line: number }
  | { k: "dict"; entries: { key: string | Expr; value: Expr; bare?: boolean }[]; line: number }
  | { k: "unary"; op: string; arg: Expr; line: number }
  | { k: "binary"; op: string; left: Expr; right: Expr; line: number }
  | { k: "ternary"; cond: Expr; then: Expr; else: Expr; line: number }
  | { k: "call"; callee: Expr; args: Expr[]; line: number; optional?: boolean }
  | { k: "member"; obj: Expr; name: string; line: number; col: number; optional?: boolean }
  | { k: "index"; obj: Expr; index: Expr; line: number }
  | { k: "slice"; obj: Expr; start: Expr | null; end: Expr | null; line: number }
  | { k: "lambda"; params: string[]; body: Expr | null; block?: Stmt[]; line: number }
  | { k: "await"; arg: Expr; line: number };

export type Stmt =
  | { k: "expr"; expr: Expr; line: number }
  | { k: "assign"; target: Expr; op: string; value: Expr; line: number }
  | VarDecl
  | { k: "if"; branches: { cond: Expr; body: Stmt[] }[]; else: Stmt[] | null; line: number }
  | { k: "while"; cond: Expr; body: Stmt[]; line: number }
  | { k: "for"; names: string[]; iter: Expr; body: Stmt[]; line: number }
  | { k: "return"; value: Expr | null; line: number }
  | { k: "break" | "continue" | "pass"; line: number }
  | { k: "when"; target: Expr; signal: string; params: string[]; body: Stmt[]; line: number };

/** What a typed value may hold: int health = 100. */
export type SilkType = "int" | "float" | "str" | "bool";
export const SILK_TYPES = new Set<string>(["int", "float", "str", "bool"]);

/** var x = 1, x = 1 (at the top), int x = 1, const X = 1. */
export type VarDecl = { k: "var"; name: string; init: Expr | null; line: number; col: number; type?: SilkType; constant?: boolean };

export type Hook =
  | { k: "start" | "frame" | "physics"; body: Stmt[]; line: number }
  | { k: "every"; seconds: number; body: Stmt[]; line: number }
  /** on press jump: / on release jump: / on hold jump: (actions from the Input Map) */
  | { k: "action"; when: "press" | "release" | "hold"; action: string; body: Stmt[]; line: number }
  | { k: "when"; target: Expr; signal: string; params: string[]; body: Stmt[]; line: number };

export type Item =
  | VarDecl
  | { k: "signal"; name: string; line: number }
  | { k: "def"; name: string; params: string[]; defaults: (Expr | null)[]; body: Stmt[]; line: number; col: number }
  | Hook;

export type Program = { extends: string | null; extendsLine: number; extendsCol: number; items: Item[] };

const KEYWORDS = new Set(["and", "or", "not", "in", "is", "if", "elif", "else", "while", "for", "return", "break", "continue", "pass", "def", "var", "when", "on", "every", "fn", "await", "signal", "extends", "async", "const"]);

/** "body entered" → "bodyEntered"; "body_entered" → "bodyEntered". */
export function wordsToCamel(words: string[]): string {
  const parts = words.flatMap((w) => w.split("_")).filter(Boolean);
  return parts.map((w, i) => (i ? w[0].toUpperCase() + w.slice(1) : w)).join("");
}

export function parse(source: string): Program {
  return new Parser(tokenize(source)).program();
}

class Parser {
  private i = 0;
  private t: Token[];
  constructor(t: Token[]) {
    this.t = t;
  }

  private get cur(): Token {
    return this.t[this.i];
  }
  /** The current token's type (a method, so TypeScript doesn't assume it can't change between checks). */
  private tt(): Token["type"] {
    return this.t[this.i].type;
  }
  private peek(n = 1): Token {
    return this.t[Math.min(this.i + n, this.t.length - 1)];
  }
  private next(): Token {
    return this.t[this.i++];
  }
  private is(value: string, type: Token["type"] = "op"): boolean {
    return this.tt() === type && this.cur.value === value;
  }
  private isWord(w: string): boolean {
    return this.tt() === "name" && this.cur.value === w;
  }
  private fail(msg: string, tok: Token = this.cur): never {
    throw new SilkError(msg, tok.line, tok.col);
  }
  private expectOp(op: string, what: string): Token {
    if (!this.is(op)) this.fail(`I expected "${op}" ${what}${this.tt() === "newline" ? " before the end of the line" : ""}.`);
    return this.next();
  }
  private name(what: string): Token {
    if (this.tt() !== "name" || KEYWORDS.has(this.cur.value)) this.fail(`I expected ${what} here.`);
    return this.next();
  }
  /** Set when an expression ended with an indented block (fn(x): …), which already ended the line. */
  private closedBlock = false;

  private endLine() {
    if (this.closedBlock) {
      this.closedBlock = false;
      return;
    }
    if (this.tt() === "newline") this.next();
    else if (this.tt() !== "eof" && this.tt() !== "dedent") this.fail(`I didn't expect "${this.cur.value || this.tt()}" here. Each instruction goes on its own line.`);
  }

  program(): Program {
    while (this.tt() === "newline") this.next();
    let ext: string | null = null;
    let extLine = 1;
    let extCol = 1;
    if (this.isWord("extends")) {
      const t = this.next();
      const n = this.name("a node type after extends, like extends CharacterBody2D");
      ext = n.value;
      extLine = t.line;
      extCol = n.col;
      this.endLine();
    }
    const items: Item[] = [];
    while (this.tt() !== "eof") {
      if (this.tt() === "newline") {
        this.next();
        continue;
      }
      if (this.tt() === "indent") this.fail("This line is indented, but it isn't inside anything. Move it to the left edge.");
      items.push(this.item());
    }
    return { extends: ext, extendsLine: extLine, extendsCol: extCol, items };
  }

  private item(): Item {
    const t = this.cur;
    const decl = this.declaration();
    if (decl) {
      this.endLine();
      return decl;
    }
    if (this.isWord("signal")) {
      this.next();
      const n = this.name("a name after signal, like signal died");
      if (this.is("(")) this.params();
      this.endLine();
      return { k: "signal", name: n.value, line: t.line };
    }
    if (this.isWord("async") && this.peek().value === "def") this.next();
    if (this.isWord("def")) {
      this.next();
      const n = this.name("a name after def, like def jump():");
      const params = this.is("(") ? this.params() : this.fail(`A function needs ( ) after its name, like def ${n.value}():`);
      const defaults = this.lastDefaults;
      const body = this.block(`def ${n.value}()`);
      return { k: "def", name: n.value, params, defaults, body, line: t.line, col: n.col };
    }
    if (this.isWord("on")) {
      this.next();
      for (const when of ["press", "release", "hold"] as const) {
        if (!this.isWord(when)) continue;
        this.next();
        let action = "";
        if (this.tt() === "string") action = this.next().value;
        else if (this.tt() === "name") action = this.next().value;
        if (!action) this.fail(`After "on ${when}", name the action from the Input Map, like: on ${when} jump:`);
        return { k: "action", when, action, body: this.block(`on ${when} ${action}`), line: t.line };
      }
      const words: string[] = [];
      while (this.tt() === "name") words.push(this.next().value);
      if (!words.length) this.fail('After "on", say when: on start, or the name of a signal, like on died.');
      const params = this.is("(") ? this.params() : [];
      const body = this.block(`on ${words.join(" ")}`);
      if (words.length === 1 && (words[0] === "start" || words[0] === "ready")) return { k: "start", body, line: t.line };
      return { k: "when", target: { k: "self", line: t.line }, signal: wordsToCamel(words), params, body, line: t.line };
    }
    if (this.isWord("every")) {
      this.next();
      if (this.isWord("frame")) {
        this.next();
        return { k: "frame", body: this.block("every frame"), line: t.line };
      }
      if (this.isWord("physics")) {
        this.next();
        if (!this.isWord("frame")) this.fail('Did you mean "every physics frame:"?');
        this.next();
        return { k: "physics", body: this.block("every physics frame"), line: t.line };
      }
      let seconds = 1;
      if (this.tt() === "number") seconds = Number(this.next().value);
      if (!this.isWord("second") && !this.isWord("seconds")) this.fail('After "every", say frame, physics frame, or a time like 2 seconds.');
      this.next();
      if (!(seconds > 0)) this.fail("The time has to be more than 0 seconds.", t);
      return { k: "every", seconds, body: this.block(`every ${seconds} seconds`), line: t.line };
    }
    if (this.isWord("when")) return this.when();
    this.fail(`At the top of a script you can have: var, def, signal, "on start:", "every frame:", "every 2 seconds:" or "when …:". Instructions like this one go inside one of those.`);
  }

  /**
   * A value being made: "var x = 1", "const X = 1", "int x = 1" (or float, str, bool), or, at the top of a
   * script, just "x = 1". Returns null when the line is something else.
   */
  private declaration(top = true): VarDecl | null {
    const t = this.cur;
    let type: SilkType | undefined;
    let constant = false;
    const nextIsName = this.peek().type === "name" && !KEYWORDS.has(this.peek().value);
    if (this.isWord("var")) this.next();
    else if (this.isWord("const")) {
      this.next();
      constant = true;
    } else if (this.tt() === "name" && SILK_TYPES.has(this.cur.value) && nextIsName) type = this.next().value as SilkType;
    else if (!(top && this.tt() === "name" && !KEYWORDS.has(this.cur.value) && this.peek().value === "=")) return null;
    const n = this.name(constant ? "a name after const, like const MAX_SPEED = 300" : type ? `a name after ${type}, like ${type} health = 100` : "a name after var, like var speed = 100");
    let init: Expr | null = null;
    if (this.is("=")) {
      this.next();
      init = this.expr();
    } else if (constant) this.fail(`A const needs its value right away, like: const ${n.value} = 3`, n);
    else if (type) init = type === "str" ? { k: "str", value: "", line: n.line } : type === "bool" ? { k: "const", value: "false", line: n.line } : { k: "num", value: "0", line: n.line };
    const d: VarDecl = { k: "var", name: n.value, init, line: t.line, col: n.col };
    if (type) d.type = type;
    if (constant) d.constant = true;
    return d;
  }

  private when(): Item & Stmt {
    const t = this.next();
    // when <expr>.<signal> (params):
    let target = this.postfix(this.atom(), true);
    let params: string[] = [];
    // "…signal (a, b)" reads like a call: plain names in brackets right after the signal are its parameters.
    if (target.k === "call" && (target.callee.k === "member" || target.callee.k === "name") && target.args.every((a) => a.k === "name")) {
      params = target.args.map((a) => (a as { name: string }).name);
      target = target.callee;
    }
    // "when hit:" with nothing in front is the script's own signal.
    if (target.k === "name") target = { k: "member", obj: { k: "self", line: target.line }, name: target.name, line: target.line, col: target.col };
    if (target.k !== "member") this.fail('Write "when" with a thing and its signal, like: when $Button.pressed:', t);
    const body = this.block("when");
    return { k: "when", target: target.obj, signal: wordsToCamel([target.name]), params, body, line: t.line };
  }

  /** Defaults from the last params() call (null where there's none). */
  lastDefaults: (Expr | null)[] = [];

  private params(): string[] {
    this.expectOp("(", "");
    const out: string[] = [];
    const defaults: (Expr | null)[] = [];
    while (!this.is(")")) {
      out.push(this.name("a parameter name").value);
      if (this.is("=")) {
        this.next();
        defaults.push(this.expr());
      } else defaults.push(null);
      if (this.is(",")) this.next();
      else if (!this.is(")")) this.fail('I expected "," or ")" in the list of parameters.');
    }
    this.next();
    this.lastDefaults = defaults;
    return out;
  }

  /** ":" then either one statement on the same line, or an indented block. */
  private block(what: string): Stmt[] {
    if (!this.is(":")) this.fail(`I expected ":" at the end of "${what}".`);
    this.next();
    if (this.tt() !== "newline") {
      const s = this.simpleStmt();
      this.endLine();
      return [s];
    }
    return this.indented(what);
  }

  /** At a line end after ":": the indented statements underneath. */
  private indented(what: string): Stmt[] {
    this.next();
    if (this.tt() !== "indent") this.fail(`"${what}:" needs something inside it, indented underneath. If it should do nothing yet, write "pass" indented.`);
    this.next();
    const out: Stmt[] = [];
    while (this.tt() !== "dedent" && this.tt() !== "eof") {
      if (this.tt() === "newline") {
        this.next();
        continue;
      }
      out.push(this.stmt());
    }
    if (this.tt() === "dedent") this.next();
    return out;
  }

  private stmt(): Stmt {
    const t = this.cur;
    if (this.isWord("if")) {
      this.next();
      const branches = [{ cond: this.expr(), body: this.block("if") }];
      let els: Stmt[] | null = null;
      for (;;) {
        if (this.isWord("elif")) {
          this.next();
          branches.push({ cond: this.expr(), body: this.block("elif") });
        } else if (this.isWord("else")) {
          this.next();
          if (this.isWord("if")) this.fail('Write "elif" instead of "else if".');
          els = this.block("else");
          break;
        } else break;
      }
      return { k: "if", branches, else: els, line: t.line };
    }
    if (this.isWord("while")) {
      this.next();
      const cond = this.expr();
      return { k: "while", cond, body: this.block("while"), line: t.line };
    }
    if (this.isWord("for")) {
      this.next();
      const names = [this.name("a name after for, like for item in bag:").value];
      while (this.is(",")) {
        this.next();
        names.push(this.name("a name").value);
      }
      if (!this.isWord("in")) this.fail('I expected "in", like: for item in bag:');
      this.next();
      const iter = this.expr();
      return { k: "for", names, iter, body: this.block("for"), line: t.line };
    }
    if (this.isWord("when")) return this.when() as Stmt;
    if (this.isWord("def")) this.fail("Functions (def) go at the top level of the script, not inside another block.");
    const s = this.simpleStmt();
    this.endLine();
    return s;
  }

  private simpleStmt(): Stmt {
    const t = this.cur;
    if (this.isWord("return")) {
      this.next();
      const value = this.tt() === "newline" || this.tt() === "dedent" || this.tt() === "eof" ? null : this.expr();
      return { k: "return", value, line: t.line };
    }
    if (this.isWord("break") || this.isWord("continue") || this.isWord("pass")) {
      this.next();
      return { k: t.value as "break" | "continue" | "pass", line: t.line };
    }
    const decl = this.declaration(false);
    if (decl) return decl;
    const target = this.expr();
    if (this.tt() === "op" && ["=", "+=", "-=", "*=", "/=", "%=", "**=", "//="].includes(this.cur.value)) {
      if (!["name", "member", "index"].includes(target.k)) this.fail("You can only set a name, a property (thing.x) or an item (list[0]).", t);
      const op = this.next().value;
      const value = this.expr();
      return { k: "assign", target, op, value, line: t.line };
    }
    return { k: "expr", expr: target, line: t.line };
  }

  // ---------- expressions (lowest to highest precedence) ----------
  expr(): Expr {
    if (this.isWord("fn")) {
      const t = this.next();
      const params = this.is("(") ? this.params() : [];
      this.expectOp(":", 'after "fn(…)", like fn(x): x * 2');
      if (this.tt() === "newline") {
        // fn(x): followed by an indented block, at the end of a line.
        const block = this.indented("fn");
        this.closedBlock = true;
        return { k: "lambda", params, body: null, block, line: t.line };
      }
      return { k: "lambda", params, body: this.expr(), line: t.line };
    }
    const e = this.or();
    if (this.isWord("if") && this.cur.line === e.line) {
      this.next();
      const cond = this.or();
      if (!this.isWord("else")) this.fail('A one-line "if" needs an "else": a if condition else b.');
      this.next();
      return { k: "ternary", cond, then: e, else: this.expr(), line: e.line };
    }
    return e;
  }
  private or(): Expr {
    let l = this.and();
    while (this.isWord("or")) {
      this.next();
      l = { k: "binary", op: "||", left: l, right: this.and(), line: l.line };
    }
    return l;
  }
  private and(): Expr {
    let l = this.not();
    while (this.isWord("and")) {
      this.next();
      l = { k: "binary", op: "&&", left: l, right: this.not(), line: l.line };
    }
    return l;
  }
  private not(): Expr {
    if (this.isWord("not")) {
      const t = this.next();
      return { k: "unary", op: "!", arg: this.not(), line: t.line };
    }
    return this.compare();
  }
  private compare(): Expr {
    let l = this.sum();
    for (;;) {
      let op: string | null = null;
      if (this.tt() === "op" && ["==", "!=", "<", ">", "<=", ">="].includes(this.cur.value)) op = this.next().value;
      else if (this.isWord("in")) {
        this.next();
        op = "in";
      } else if (this.isWord("not") && this.peek().value === "in") {
        this.next();
        this.next();
        op = "not in";
      } else if (this.isWord("is")) {
        this.next();
        op = "is";
        if (this.isWord("not")) {
          this.next();
          op = "is not";
        }
      }
      if (!op) return l;
      l = { k: "binary", op, left: l, right: this.sum(), line: l.line };
    }
  }
  private sum(): Expr {
    let l = this.product();
    while (this.tt() === "op" && (this.cur.value === "+" || this.cur.value === "-")) {
      const op = this.next().value;
      l = { k: "binary", op, left: l, right: this.product(), line: l.line };
    }
    return l;
  }
  private product(): Expr {
    let l = this.unary();
    while (this.tt() === "op" && ["*", "/", "//", "%"].includes(this.cur.value)) {
      const op = this.next().value;
      l = { k: "binary", op, left: l, right: this.unary(), line: l.line };
    }
    return l;
  }
  private unary(): Expr {
    if (this.tt() === "op" && (this.cur.value === "-" || this.cur.value === "+")) {
      const t = this.next();
      return { k: "unary", op: t.value, arg: this.unary(), line: t.line };
    }
    if (this.isWord("await")) {
      const t = this.next();
      return { k: "await", arg: this.unary(), line: t.line };
    }
    return this.power();
  }
  private power(): Expr {
    const base = this.postfix(this.atom(), true);
    if (this.is("**")) {
      this.next();
      return { k: "binary", op: "**", left: base, right: this.unary(), line: base.line };
    }
    return base;
  }
  private postfix(e: Expr, calls: boolean): Expr {
    for (;;) {
      if (this.is("?.") && this.peek().value === "(") {
        // thing.method?.(…): call only if it exists
        this.next();
        const t = this.next();
        const args: Expr[] = [];
        while (!this.is(")")) {
          args.push(this.expr());
          if (this.is(",")) this.next();
          else if (!this.is(")")) this.fail('I expected "," or ")" in this call.');
        }
        this.next();
        e = { k: "call", callee: e, args, line: t.line, optional: true };
      } else if (this.is(".") || this.is("?.")) {
        const optional = this.next().value === "?.";
        const n = this.cur;
        if (n.type !== "name") this.fail(`I expected a name after "${optional ? "?." : "."}".`);
        this.next();
        e = { k: "member", obj: e, name: n.value, line: n.line, col: n.col, optional };
      } else if (calls && this.is("(")) {
        const t = this.next();
        const args: Expr[] = [];
        while (!this.is(")")) {
          args.push(this.expr());
          if (this.is(",")) this.next();
          else if (!this.is(")")) this.fail('I expected "," or ")" in this call.');
        }
        this.next();
        e = { k: "call", callee: e, args, line: t.line };
      } else if (calls && this.is("[")) {
        const t = this.next();
        let start: Expr | null = null;
        if (!this.is(":")) start = this.expr();
        if (this.is(":")) {
          this.next();
          const end = this.is("]") ? null : this.expr();
          this.expectOp("]", "to close the [");
          e = { k: "slice", obj: e, start, end, line: t.line };
        } else {
          this.expectOp("]", "to close the [");
          e = { k: "index", obj: e, index: start!, line: t.line };
        }
      } else return e;
    }
  }
  private atom(): Expr {
    const t = this.cur;
    if (t.type === "number") {
      this.next();
      return { k: "num", value: t.value, line: t.line };
    }
    if (t.type === "string") {
      this.next();
      return { k: "str", value: t.value, line: t.line };
    }
    if (t.type === "fstring") {
      this.next();
      return { k: "fstr", parts: parseFString(t), line: t.line };
    }
    if (t.type === "nodepath") {
      this.next();
      return { k: "nodepath", path: t.value, line: t.line };
    }
    if (t.type === "name") {
      if (t.value === "True" || t.value === "true") return this.next(), { k: "const", value: "true", line: t.line };
      if (t.value === "False" || t.value === "false") return this.next(), { k: "const", value: "false", line: t.line };
      if (t.value === "None" || t.value === "null") return this.next(), { k: "const", value: "null", line: t.line };
      if (t.value === "self") return this.next(), { k: "self", line: t.line };
      if (KEYWORDS.has(t.value)) this.fail(`"${t.value}" can't be used here.`);
      this.next();
      return { k: "name", name: t.value, line: t.line, col: t.col };
    }
    if (this.is("(")) {
      this.next();
      const e = this.expr();
      this.expectOp(")", "to close the (");
      return e;
    }
    if (this.is("[")) {
      this.next();
      const items: Expr[] = [];
      while (!this.is("]")) {
        items.push(this.expr());
        if (this.is(",")) this.next();
        else if (!this.is("]")) this.fail('I expected "," or "]" in this list.');
      }
      this.next();
      return { k: "list", items, line: t.line };
    }
    if (this.is("{")) {
      this.next();
      const entries: { key: string | Expr; value: Expr; bare?: boolean }[] = [];
      while (!this.is("}")) {
        let key: string | Expr;
        let bare = false;
        if (this.tt() === "name" && this.peek().value === ":") {
          key = this.next().value;
          bare = true;
        } else if (this.tt() === "string") key = this.next().value;
        else key = this.expr();
        this.expectOp(":", "between a key and its value, like {name: \"axe\"}");
        entries.push({ key, value: this.expr(), bare });
        if (this.is(",")) this.next();
        else if (!this.is("}")) this.fail('I expected "," or "}" here.');
      }
      this.next();
      return { k: "dict", entries, line: t.line };
    }
    if (t.type === "newline" || t.type === "eof") this.fail("This line stops before it's finished.");
    this.fail(`I didn't expect "${t.value}" here.`);
  }
}

/** f"Coins: {coins}" → ["Coins: ", <expr coins>]. "{{" and "}}" are literal braces. */
function parseFString(t: Token): (string | Expr)[] {
  const s = t.value;
  const parts: (string | Expr)[] = [];
  let text = "";
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "{" && s[i + 1] === "{") {
      text += "{";
      i++;
    } else if (s[i] === "}" && s[i + 1] === "}") {
      text += "}";
      i++;
    } else if (s[i] === "{") {
      const end = s.indexOf("}", i);
      if (end < 0) throw new SilkError("A { in this f-string is never closed.", t.line, t.col);
      if (text) parts.push(text.replace(/\\n/g, "\n").replace(/\\t/g, "\t").replace(/\\(.)/g, "$1"));
      text = "";
      const inner = s.slice(i + 1, end);
      const p = new Parser(tokenize(inner).map((x) => ({ ...x, line: t.line, col: t.col })));
      const e = p.expr();
      parts.push(e);
      i = end;
    } else text += s[i];
  }
  if (text) parts.push(text.replace(/\\n/g, "\n").replace(/\\t/g, "\t").replace(/\\(.)/g, "$1"));
  return parts;
}
