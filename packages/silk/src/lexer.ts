/** Silk's tokenizer: Python-style indentation becomes INDENT/DEDENT tokens. */

export type TokenType = "name" | "number" | "string" | "fstring" | "nodepath" | "op" | "newline" | "indent" | "dedent" | "eof";
export type Token = { type: TokenType; value: string; line: number; col: number };

export class SilkError extends Error {
  line: number;
  col: number;
  constructor(message: string, line: number, col: number) {
    super(message);
    this.line = line;
    this.col = col;
  }
}

const OPS = ["?.", "**=", "//=", "**", "//", "==", "!=", "<=", ">=", "+=", "-=", "*=", "/=", "%=", "(", ")", "[", "]", "{", "}", ",", ":", ".", "+", "-", "*", "/", "%", "<", ">", "="];
const OPEN = new Set(["(", "[", "{"]);
const CLOSE: Record<string, string> = { ")": "(", "]": "[", "}": "{" };

/** Read a string literal starting at s[i] (the quote). Returns its text (escapes resolved) and the index after it. */
function readString(s: string, i: number, line: number, raw: boolean): { text: string; end: number } {
  const q = s[i];
  let out = "";
  let j = i + 1;
  let depth = 0; // inside an f-string's {…}, quotes start strings of their own
  while (j < s.length && (s[j] !== q || depth > 0)) {
    if (raw && depth > 0 && (s[j] === '"' || s[j] === "'")) {
      const inner = readString(s, j, line, true);
      out += s.slice(j, inner.end);
      j = inner.end;
      continue;
    }
    if (raw && depth === 0 && (s.startsWith("{{", j) || s.startsWith("}}", j))) {
      out += s.slice(j, j + 2); // an escaped brace
      j += 2;
      continue;
    }
    if (raw && s[j] === "{") depth++;
    if (raw && s[j] === "}" && depth > 0) depth--;
    if (s[j] === "\\" && j + 1 < s.length) {
      const c = s[j + 1];
      if (raw) out += "\\" + c;
      else out += c === "n" ? "\n" : c === "t" ? "\t" : c;
      j += 2;
      continue;
    }
    out += s[j++];
  }
  if (j >= s.length) throw new SilkError(`This string never ends: add a closing ${q}.`, line, i + 1);
  return { text: out, end: j + 1 };
}

export function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const indents = [0];
  const brackets: { ch: string; line: number; col: number }[] = [];
  const push = (type: TokenType, value: string, line: number, col: number) => tokens.push({ type, value, line, col });

  for (let ln = 0; ln < lines.length; ln++) {
    const text = lines[ln];
    const line = ln + 1;
    let i = 0;
    if (!brackets.length) {
      // Indentation (tabs count as 4 spaces). Blank and comment-only lines don't count.
      let width = 0;
      while (i < text.length && (text[i] === " " || text[i] === "\t")) {
        width += text[i] === "\t" ? 4 : 1;
        i++;
      }
      if (i >= text.length || text[i] === "#") continue;
      const top = indents[indents.length - 1];
      if (width > top) {
        indents.push(width);
        push("indent", "", line, 1);
      } else if (width < top) {
        while (indents[indents.length - 1] > width) {
          indents.pop();
          push("dedent", "", line, 1);
        }
        if (indents[indents.length - 1] !== width)
          throw new SilkError("This line's indentation doesn't line up with the lines above it. Use the same number of spaces as the block it belongs to.", line, 1);
      }
    }
    while (i < text.length) {
      const c = text[i];
      const col = i + 1;
      if (c === " " || c === "\t") {
        i++;
        continue;
      }
      if (c === "#") break;
      // f"…" strings
      if ((c === "f" || c === "F") && (text[i + 1] === '"' || text[i + 1] === "'")) {
        const { text: t, end } = readString(text, i + 1, line, true);
        push("fstring", t, line, col);
        i = end;
        continue;
      }
      if (/[A-Za-z_]/.test(c)) {
        let j = i + 1;
        while (j < text.length && /[A-Za-z0-9_]/.test(text[j])) j++;
        push("name", text.slice(i, j), line, col);
        i = j;
        continue;
      }
      if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(text[i + 1] ?? ""))) {
        const m = /^(?:0x[0-9a-fA-F_]+|[0-9_]*\.?[0-9_]+(?:[eE][-+]?[0-9]+)?)/.exec(text.slice(i))!;
        push("number", m[0].replace(/_/g, ""), line, col);
        i += m[0].length;
        continue;
      }
      if (c === '"' || c === "'") {
        const { text: t, end } = readString(text, i, line, false);
        push("string", t, line, col);
        i = end;
        continue;
      }
      // $Path/To/Node or $"Path With Spaces"
      if (c === "$") {
        if (text[i + 1] === '"' || text[i + 1] === "'") {
          const { text: t, end } = readString(text, i + 1, line, false);
          push("nodepath", t, line, col);
          i = end;
          continue;
        }
        let j = i + 1;
        // Dots only as part of ".." or "./" (so $Button.pressed is the Button's signal, and $"../Ground" still works).
        while (j < text.length && (/[A-Za-z0-9_/]/.test(text[j]) || (text[j] === "." && (text[j + 1] === "." || text[j + 1] === "/" || text[j - 1] === ".")))) j++;
        if (j === i + 1) throw new SilkError("$ needs a node path after it, like $Player or $UI/Score.", line, col);
        push("nodepath", text.slice(i + 1, j), line, col);
        i = j;
        continue;
      }
      const op = OPS.find((o) => text.startsWith(o, i));
      if (!op) throw new SilkError(`I don't understand the character "${c}" here.`, line, col);
      if (OPEN.has(op)) brackets.push({ ch: op, line, col });
      if (CLOSE[op]) {
        const open = brackets.pop();
        if (!open || open.ch !== CLOSE[op]) throw new SilkError(`There's a "${op}" here without a matching "${CLOSE[op]}" before it.`, line, col);
      }
      push("op", op, line, col);
      i += op.length;
    }
    if (!brackets.length && tokens.length && tokens[tokens.length - 1].type !== "newline") push("newline", "", line, text.length + 1);
  }
  if (brackets.length) {
    const b = brackets[brackets.length - 1];
    const close = { "(": ")", "[": "]", "{": "}" }[b.ch];
    throw new SilkError(`This "${b.ch}" is never closed: add a "${close}".`, b.line, b.col);
  }
  const last = lines.length;
  while (indents.length > 1) {
    indents.pop();
    push("dedent", "", last, 1);
  }
  push("eof", "", last, 1);
  return tokens;
}
