/**
 * Turns the TypeScript examples in Help into Silk, so every example can be shown in both languages.
 * Dev tooling only (it uses the TypeScript compiler that ships inside Monaco); the editor ships the results.
 */
// By file path: monaco-editor's package exports don't include this file.
import * as tsModule from "../../../node_modules/monaco-editor/esm/vs/languages/features/typescript/lib/typescriptServices.js";
import type * as TS from "typescript";
import { ENGINE_TABLE } from "@engine/silk";

const ts = ((tsModule as unknown as { typescript?: typeof TS }).typescript ?? (tsModule as unknown as { default?: typeof TS }).default ?? tsModule) as typeof TS;

export class Unsupported extends Error {}

/** camelCase → snake_case for names (PascalCase and SCREAMING_CASE stay). */
const snake = (n: string) => (/^[a-z][a-zA-Z0-9]*$/.test(n) && /[A-Z]/.test(n) ? n.replace(/[A-Z]/g, (c) => "_" + c.toLowerCase()) : n);

const HOOKS: Record<string, string> = { _ready: "on start", _process: "every frame", _physicsProcess: "every physics frame" };
const INPUT_SHORT: Record<string, string> = { isActionPressed: "pressed", isActionJustPressed: "just_pressed", isActionJustReleased: "just_released", getAxis: "axis" };

/** Every property or method name a node has: a local with one of these names keeps "var", so it can't be mistaken for the node's own. */
const NODE_MEMBERS = new Set(Object.values(ENGINE_TABLE.types).flatMap((t) => t.members));

/** Does a variable or parameter in the function around `at` have this name? */
function shadowed(at: TS.Node, name: string): boolean {
  let fn: TS.Node | undefined = at.parent;
  while (fn && !ts.isFunctionLike(fn)) fn = fn.parent;
  if (!fn) return false;
  let found = false;
  const visit = (n: TS.Node) => {
    if ((ts.isVariableDeclaration(n) || ts.isParameter(n) || ts.isBindingElement(n)) && ts.isIdentifier(n.name) && n.name.text === name) found = true;
    if (!found) ts.forEachChild(n, visit);
  };
  visit(fn);
  return found;
}

export function tsToSilk(code: string): string {
  let sf = ts.createSourceFile("x.ts", code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  // Snippets of class members (a field and a method, shown on their own) only make sense inside a class.
  let membersOnly = false;
  if ((sf as unknown as { parseDiagnostics: unknown[] }).parseDiagnostics.length) {
    const wrapped = ts.createSourceFile("x.ts", `class __Snippet {\n${code}\n}`, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    if ((wrapped as unknown as { parseDiagnostics: unknown[] }).parseDiagnostics.length) throw new Unsupported(`doesn't parse as TypeScript: ${code.slice(0, 80)}`);
    sf = wrapped;
    membersOnly = true;
  }
  const text = sf.getFullText();
  const out: string[] = [];
  let depth = 0;
  const line = (s: string) => out.push("    ".repeat(depth) + s);
  const fail = (n: TS.Node, why: string): never => {
    throw new Unsupported(`${why}: ${n.getText().slice(0, 60)}`);
  };

  // ---- comments ----
  const seen = new Set<number>();
  /** A comment that names a script file talks about the Silk one. */
  const silkName = (c: string) => c.replace(/\b(scripts\/[\w/-]+)\.ts\b/g, "$1.silk");
  const leading = (n: TS.Node) => {
    for (const r of ts.getLeadingCommentRanges(text, n.getFullStart()) ?? []) {
      if (seen.has(r.pos)) continue;
      seen.add(r.pos);
      const c = text.slice(r.pos, r.end);
      if (r.kind === ts.SyntaxKind.SingleLineCommentTrivia) line("# " + silkName(c.replace(/^\/\/\s?/, "")));
      else
        for (const l of c.replace(/^\/\*\*?|\*\/$/g, "").split("\n").map((x) => x.replace(/^\s*\*\s?/, "").trim()).filter(Boolean)) line("# " + silkName(l));
    }
  };
  const trailing = (n: TS.Node): string => {
    const r = (ts.getTrailingCommentRanges(text, n.getEnd()) ?? [])[0];
    if (!r || r.kind !== ts.SyntaxKind.SingleLineCommentTrivia || seen.has(r.pos)) return "";
    seen.add(r.pos);
    return "  # " + silkName(text.slice(r.pos, r.end).replace(/^\/\/\s?/, ""));
  };

  // ---- expressions ----
  const str = (s: string) => JSON.stringify(s);
  const nodePath = (s: string) => (/^[A-Za-z0-9_/]+$/.test(s) && !s.startsWith("/") ? `$${s}` : `$${str(s)}`);
  const expr = (n: TS.Expression): string => {
    if (ts.isParenthesizedExpression(n)) {
      // (x as T).y only needed brackets for the type; Silk has none.
      let inner: TS.Expression = n.expression;
      while (ts.isAsExpression(inner) || ts.isNonNullExpression(inner) || ts.isTypeAssertionExpression(inner) || ts.isSatisfiesExpression(inner)) inner = inner.expression;
      const simple = ts.isIdentifier(inner) || ts.isPropertyAccessExpression(inner) || ts.isElementAccessExpression(inner) || ts.isCallExpression(inner) || inner.kind === ts.SyntaxKind.ThisKeyword;
      return simple ? expr(inner) : `(${expr(n.expression)})`;
    }
    if (ts.isVoidExpression(n)) return expr(n.expression);
    if (ts.isAsExpression(n) || ts.isNonNullExpression(n) || ts.isTypeAssertionExpression(n) || ts.isSatisfiesExpression(n)) return expr(n.expression);
    if (ts.isIdentifier(n)) return n.text === "undefined" ? "None" : snake(n.text);
    if (n.kind === ts.SyntaxKind.ThisKeyword) return "self";
    if (n.kind === ts.SyntaxKind.TrueKeyword) return "True";
    if (n.kind === ts.SyntaxKind.FalseKeyword) return "False";
    if (n.kind === ts.SyntaxKind.NullKeyword) return "None";
    if (ts.isNumericLiteral(n)) return n.getText();
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) return str(n.text);
    if (ts.isTemplateExpression(n)) {
      const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\{/g, "{{").replace(/\}/g, "}}").replace(/\n/g, "\\n");
      return 'f"' + esc(n.head.text) + n.templateSpans.map((sp) => `{${expr(sp.expression)}}${esc(sp.literal.text)}`).join("") + '"';
    }
    if (ts.isPropertyAccessExpression(n)) {
      // this.x → x, unless a local in the same function has that name (then self.x)
      if (n.expression.kind === ts.SyntaxKind.ThisKeyword) return shadowed(n, n.name.text) ? `self.${snake(n.name.text)}` : snake(n.name.text);
      return `${expr(n.expression)}${n.questionDotToken ? "?." : "."}${snake(n.name.text)}`;
    }
    if (ts.isElementAccessExpression(n)) return `${expr(n.expression)}[${expr(n.argumentExpression)}]`;
    if (ts.isCallExpression(n)) {
      const callee = n.expression;
      const args = n.arguments.map((a) => expr(a));
      if (ts.isPropertyAccessExpression(callee)) {
        const name = callee.name.text;
        const obj = callee.expression;
        // getNode("Sprite") → $Sprite
        if (name === "getNode" && n.arguments.length === 1 && ts.isStringLiteral(n.arguments[0])) {
          const p = nodePath(n.arguments[0].text);
          return obj.kind === ts.SyntaxKind.ThisKeyword ? p : `${expr(obj)}.get_node(${args[0]})`;
        }
        if (ts.isIdentifier(obj) && obj.text === "Input" && INPUT_SHORT[name]) return `${INPUT_SHORT[name]}(${args.join(", ")})`;
        if (ts.isIdentifier(obj) && obj.text === "console" && name === "log") return `print(${args.join(", ")})`;
      }
      return `${expr(callee)}${n.questionDotToken ? "?." : ""}(${args.join(", ")})`;
    }
    if (ts.isNewExpression(n)) return `${expr(n.expression)}(${(n.arguments ?? []).map((a) => expr(a)).join(", ")})`;
    if (ts.isArrowFunction(n) || ts.isFunctionExpression(n)) {
      const params = n.parameters.map((p) => (ts.isIdentifier(p.name) ? snake(p.name.text) : fail(p, "destructured parameter")));
      if (!ts.isBlock(n.body)) return `fn(${params.join(", ")}): ${expr(n.body)}`;
      const only = n.body.statements[0];
      if (n.body.statements.length === 1 && only && ts.isReturnStatement(only) && only.expression) return `fn(${params.join(", ")}): ${expr(only.expression)}`;
      // Several lines: Silk's "fn(x):" with an indented body (it must end the line).
      const saved = out.length;
      block(n.body);
      const body = out.splice(saved);
      return `fn(${params.join(", ")}):\n${body.join("\n")}`;
    }
    if (ts.isPrefixUnaryExpression(n)) {
      const a = expr(n.operand);
      if (n.operator === ts.SyntaxKind.ExclamationToken) return `not ${a}`;
      if (n.operator === ts.SyntaxKind.MinusToken) return `-${a}`;
      if (n.operator === ts.SyntaxKind.PlusToken) return `+${a}`;
      fail(n, "++/-- inside an expression");
    }
    if (ts.isBinaryExpression(n)) {
      const op = n.operatorToken.kind;
      const l = expr(n.left);
      const r = expr(n.right);
      const K = ts.SyntaxKind;
      const map: Partial<Record<TS.SyntaxKind, string>> = {
        [K.AmpersandAmpersandToken]: "and",
        [K.BarBarToken]: "or",
        [K.EqualsEqualsEqualsToken]: "==",
        [K.EqualsEqualsToken]: "==",
        [K.ExclamationEqualsEqualsToken]: "!=",
        [K.ExclamationEqualsToken]: "!=",
        [K.PlusToken]: "+",
        [K.MinusToken]: "-",
        [K.AsteriskToken]: "*",
        [K.SlashToken]: "/",
        [K.PercentToken]: "%",
        [K.AsteriskAsteriskToken]: "**",
        [K.LessThanToken]: "<",
        [K.GreaterThanToken]: ">",
        [K.LessThanEqualsToken]: "<=",
        [K.GreaterThanEqualsToken]: ">=",
      };
      if (op === K.InstanceOfKeyword) return `isinstance(${l}, ${r})`;
      if (op === K.QuestionQuestionToken) return `(${l} if ${l} != None else ${r})`;
      if (!map[op]) fail(n, "operator " + n.operatorToken.getText());
      return `${l} ${map[op]} ${r}`;
    }
    if (ts.isConditionalExpression(n)) return `(${expr(n.whenTrue)} if ${expr(n.condition)} else ${expr(n.whenFalse)})`;
    if (ts.isArrayLiteralExpression(n)) return `[${n.elements.map((e) => (ts.isSpreadElement(e) ? fail(e, "spread") : expr(e))).join(", ")}]`;
    if (ts.isObjectLiteralExpression(n)) {
      const parts = n.properties.map((p) => {
        if (ts.isPropertyAssignment(p)) {
          const k = ts.isIdentifier(p.name) ? snake(p.name.text) : ts.isStringLiteral(p.name) ? str(p.name.text) : fail(p, "computed key");
          return `${k}: ${expr(p.initializer)}`;
        }
        if (ts.isShorthandPropertyAssignment(p)) return `${snake(p.name.text)}: ${snake(p.name.text)}`;
        return fail(p, "object method/spread");
      });
      return `{${parts.join(", ")}}`;
    }
    if (ts.isAwaitExpression(n)) return `await ${expr(n.expression)}`;
    if (ts.isTypeOfExpression(n)) fail(n, "typeof");
    return fail(n, "expression kind " + ts.SyntaxKind[n.kind]);
  };

  // ---- statements ----
  const block = (s: TS.Statement) => {
    depth++;
    const list = ts.isBlock(s) ? s.statements : [s];
    if (!list.length) line("pass");
    for (const x of list) stmt(x);
    depth--;
  };
  /** Silk needs no keyword for a new value, except where the name is also one of the node's (or the script's). */
  const fields = new Set<string>();
  const local = (name: string) => `${NODE_MEMBERS.has(name) || fields.has(name) ? "var " : ""}${snake(name)}`;
  const varDecl = (d: TS.VariableDeclaration, tail: string) => {
    if (ts.isIdentifier(d.name)) return line(`${local(d.name.text)} = ${d.initializer ? expr(d.initializer) : "None"}${tail}`);
    if (ts.isObjectBindingPattern(d.name) && d.initializer) {
      const src = expr(d.initializer);
      for (const el of d.name.elements) {
        if (!ts.isIdentifier(el.name) || el.dotDotDotToken) fail(el, "destructuring");
        const key = el.propertyName && ts.isIdentifier(el.propertyName) ? el.propertyName.text : (el.name as TS.Identifier).text;
        line(`${local((el.name as TS.Identifier).text)} = ${src}.${snake(key)}`);
      }
      return;
    }
    if (ts.isArrayBindingPattern(d.name) && d.initializer) {
      const src = expr(d.initializer);
      d.name.elements.forEach((el, i) => {
        if (ts.isOmittedExpression(el)) return;
        if (!ts.isIdentifier(el.name)) fail(el, "destructuring");
        line(`${local((el.name as TS.Identifier).text)} = ${src}[${i}]`);
      });
      return;
    }
    fail(d, "declaration");
  };
  /** An expression used as a statement: assignments, x++ and calls. */
  const exprStatement = (e: TS.Expression, tail: string): void => {
    while (ts.isParenthesizedExpression(e) || ts.isVoidExpression(e)) e = e.expression;
    if (ts.isPostfixUnaryExpression(e) || (ts.isPrefixUnaryExpression(e) && (e.operator === ts.SyntaxKind.PlusPlusToken || e.operator === ts.SyntaxKind.MinusMinusToken))) {
      const up = e.operator === ts.SyntaxKind.PlusPlusToken;
      return line(`${expr(e.operand)} ${up ? "+=" : "-="} 1${tail}`);
    }
    if (ts.isBinaryExpression(e)) {
      const K = ts.SyntaxKind;
      const assign: Partial<Record<TS.SyntaxKind, string>> = { [K.EqualsToken]: "=", [K.PlusEqualsToken]: "+=", [K.MinusEqualsToken]: "-=", [K.AsteriskEqualsToken]: "*=", [K.SlashEqualsToken]: "/=" };
      const op = assign[e.operatorToken.kind];
      if (op) return line(`${expr(e.left)} ${op} ${expr(e.right)}${tail}`);
      if (e.operatorToken.kind === K.QuestionQuestionEqualsToken) return line(`if ${expr(e.left)} == None: ${expr(e.left)} = ${expr(e.right)}${tail}`);
    }
    return line(`${expr(e)}${tail}`);
  };

  const stmt = (s: TS.Statement): void => {
    leading(s);
    if (ts.isImportDeclaration(s) || ts.isTypeAliasDeclaration(s) || ts.isInterfaceDeclaration(s) || ts.isEmptyStatement(s)) return;
    if (ts.isVariableStatement(s)) {
      const tail = trailing(s);
      for (const d of s.declarationList.declarations) varDecl(d, tail);
      return;
    }
    if (ts.isExpressionStatement(s)) {
      const e = s.expression;
      // thing.signal.connect((args) => { … }) → when thing.signal (args):
      if (ts.isCallExpression(e) && ts.isPropertyAccessExpression(e.expression) && e.expression.name.text === "connect" && e.arguments.length === 1) {
        const f = e.arguments[0];
        if (ts.isArrowFunction(f) || ts.isFunctionExpression(f)) {
          const params = f.parameters.map((p) => (ts.isIdentifier(p.name) ? snake(p.name.text) : fail(p, "destructured parameter")));
          line(`when ${expr(e.expression.expression)}${params.length ? ` (${params.join(", ")})` : ""}:`);
          if (ts.isBlock(f.body)) block(f.body);
          else {
            // A one-line handler: its expression becomes the body.
            depth++;
            exprStatement(f.body as TS.Expression, "");
            depth--;
          }
          return;
        }
      }
      return exprStatement(e, trailing(s));
    }
    if (ts.isIfStatement(s)) {
      line(`if ${expr(s.expression)}:${trailing(s.thenStatement.getChildAt(0) ?? s)}`);
      block(s.thenStatement);
      let el = s.elseStatement;
      while (el && ts.isIfStatement(el)) {
        line(`elif ${expr(el.expression)}:`);
        block(el.thenStatement);
        el = el.elseStatement;
      }
      if (el) {
        line("else:");
        block(el);
      }
      return;
    }
    if (ts.isReturnStatement(s)) return line((s.expression ? `return ${expr(s.expression)}` : "return") + trailing(s));
    if (ts.isBreakStatement(s)) return line("break");
    if (ts.isContinueStatement(s)) return line("continue");
    if (ts.isWhileStatement(s)) {
      line(`while ${expr(s.expression)}:`);
      return block(s.statement);
    }
    if (ts.isForOfStatement(s) || ts.isForInStatement(s)) {
      const init = s.initializer;
      let names: string[];
      if (ts.isVariableDeclarationList(init)) {
        const d = init.declarations[0];
        if (ts.isIdentifier(d.name)) names = [snake(d.name.text)];
        else if (ts.isArrayBindingPattern(d.name)) names = d.name.elements.map((el) => (ts.isBindingElement(el) && ts.isIdentifier(el.name) ? snake(el.name.text) : fail(el, "loop pattern")));
        else return fail(d, "loop pattern");
      } else return fail(s, "loop");
      line(`for ${names.join(", ")} in ${expr(s.expression)}:`);
      return block(s.statement);
    }
    if (ts.isForStatement(s)) {
      // for (let i = a; i < b; i++) → for i in range(a, b)
      const init = s.initializer;
      const d = init && ts.isVariableDeclarationList(init) ? init.declarations[0] : null;
      const cond = s.condition;
      if (!d || !ts.isIdentifier(d.name) || !d.initializer || !cond || !ts.isBinaryExpression(cond) || !s.incrementor) return fail(s, "for loop");
      const i = d.name.text;
      const inc = s.incrementor;
      const step1 = (ts.isPostfixUnaryExpression(inc) || ts.isPrefixUnaryExpression(inc)) && inc.operator === ts.SyntaxKind.PlusPlusToken;
      if (!step1 || !ts.isIdentifier(cond.left) || cond.left.text !== i) return fail(s, "for loop");
      let end = expr(cond.right);
      if (cond.operatorToken.kind === ts.SyntaxKind.LessThanEqualsToken) end = `${end} + 1`;
      else if (cond.operatorToken.kind !== ts.SyntaxKind.LessThanToken) return fail(s, "for loop");
      const start = expr(d.initializer);
      line(`for ${snake(i)} in range(${start === "0" ? "" : start + ", "}${end}):`);
      return block(s.statement);
    }
    if (ts.isBlock(s)) {
      for (const x of s.statements) stmt(x);
      return;
    }
    if (ts.isFunctionDeclaration(s) && s.name && s.body) {
      line(`def ${snake(s.name.text)}(${params(s.parameters)}):`);
      return block(s.body);
    }
    if (ts.isClassDeclaration(s)) return cls(s);
    if (ts.isExportAssignment(s)) return;
    return fail(s, "statement kind " + ts.SyntaxKind[s.kind]);
  };
  const params = (ps: TS.NodeArray<TS.ParameterDeclaration>) =>
    ps.map((p) => (ts.isIdentifier(p.name) ? snake(p.name.text) + (p.initializer ? ` = ${expr(p.initializer)}` : "") : fail(p, "destructured parameter"))).join(", ");

  const cls = (c: TS.ClassDeclaration) => {
    const ext = c.heritageClauses?.[0]?.types[0]?.expression;
    if (!membersOnly) line(`extends ${ext ? ext.getText() : "Node"}`);
    for (const m of c.members) if ((ts.isPropertyDeclaration(m) || ts.isMethodDeclaration(m)) && ts.isIdentifier(m.name)) fields.add(m.name.text);
    let prev: TS.ClassElement | undefined;
    for (const m of c.members) {
      // A blank line between members, except between fields that sit together in the TypeScript too.
      const together = prev && ts.isPropertyDeclaration(prev) && ts.isPropertyDeclaration(m) && !/\n\s*\n/.test(text.slice(prev.getEnd(), m.getStart()));
      if (!together && (prev || !membersOnly)) out.push("");
      prev = m;
      leading(m);
      if (ts.isPropertyDeclaration(m)) {
        if (m.modifiers?.some((x) => x.kind === ts.SyntaxKind.StaticKeyword)) fail(m, "static");
        const name = ts.isIdentifier(m.name) ? m.name.text : fail(m, "property name");
        line(`${snake(name)} = ${m.initializer ? expr(m.initializer) : "None"}${trailing(m)}`);
        continue;
      }
      if (ts.isMethodDeclaration(m) && m.body) {
        const name = ts.isIdentifier(m.name) ? m.name.text : fail(m, "method name");
        const hook = HOOKS[name];
        if (hook) {
          line(`${hook}:`);
          // every frame gives "delta"; a differently named parameter becomes a copy of it.
          const p = m.parameters[0];
          if (p && ts.isIdentifier(p.name) && p.name.text !== "delta") {
            depth++;
            line(`${local(p.name.text)} = delta`);
            depth--;
          }
          block(m.body);
        } else {
          line(`def ${snake(name)}(${params(m.parameters)}):`);
          block(m.body);
        }
        continue;
      }
      fail(m, "class member kind " + ts.SyntaxKind[m.kind]);
    }
  };

  for (const s of sf.statements) stmt(s);
  // Drop a leading blank line inside the class and tidy.
  return out.join("\n").replace(/^(extends \w+)\n\n/m, "$1\n\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}
