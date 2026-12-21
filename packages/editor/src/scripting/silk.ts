/** Silk (Spinneret's own language) in the editor: templates, live errors, completions, and Monaco colouring. */
import { compile, toSnake, SILK_ENGINE, BUILTIN_NAMES } from "@engine/silk";
import type * as Monaco from "monaco-editor";

export const isScriptFile = (p: string) => /\.(silk|ts|js)$/.test(p);

/** Starter code for a new Silk script on a node of `type`. */
/** The level script: on the scene's root node, for things about the whole level. */
export function levelTemplate(type: string): string {
  return `# The level script: it runs for this whole level (it's on the scene's top node).
# Good for: starting music, spawning enemies, the level's rules, winning and losing.
extends ${type}

on start:
    print("Level started")
`;
}

export function silkTemplate(type: string): string {
  if (type === "CharacterBody2D")
    return `extends CharacterBody2D

speed = 100

# Runs once, when the game starts.
on start:
    pass

# Runs every physics step (60 times a second): move here.
every physics frame:
    velocity.x = axis("move_left", "move_right") * speed
    move_and_slide(delta)
`;
  if (type === "Area2D")
    return `extends Area2D

# Something walked into this area.
on body entered (body):
    print(body.name, "came in")
`;
  if (type === "Button")
    return `extends Button

# The button was clicked.
on pressed:
    print("clicked!")
`;
  return `extends ${type}

# Runs once, when the game starts.
on start:
    pass

# Runs every frame. delta = seconds since the last one.
every frame:
    pass
`;
}

export type SilkMarker = { line: number; col: number; message: string };

/** Compile in the background and turn any error into a marker. */
export function silkDiagnostics(source: string, file: string): SilkMarker[] {
  return compile(source, { file }).errors.map((e) => ({ line: e.line, col: e.col, message: e.message }));
}

export type SilkCompletion = { label: string; insert: string; kind: "keyword" | "snippet" | "function" | "property" | "class" | "variable"; detail: string; snippet?: boolean };

const HOOKS: SilkCompletion[] = [
  { label: "on start", insert: "on start:\n\t$0", kind: "snippet", detail: "Runs once, when the game starts", snippet: true },
  { label: "every frame", insert: "every frame:\n\t$0", kind: "snippet", detail: "Runs every frame (delta = seconds since the last)", snippet: true },
  { label: "every physics frame", insert: "every physics frame:\n\t$0", kind: "snippet", detail: "Runs 60 times a second, for movement and physics", snippet: true },
  { label: "every 1 seconds", insert: "every ${1:2} seconds:\n\t$0", kind: "snippet", detail: "Runs on a timer", snippet: true },
  { label: "when", insert: "when ${1:\\$Button}.${2:pressed}:\n\t$0", kind: "snippet", detail: "Runs when something happens (a signal)", snippet: true },
  { label: "on", insert: "on ${1:body entered} (${2:body}):\n\t$0", kind: "snippet", detail: "Runs when this node's own signal fires", snippet: true },
  { label: "def", insert: "def ${1:name}():\n\t$0", kind: "snippet", detail: "Your own function", snippet: true },
  { label: "on press", insert: "on press ${1:jump}:\n    ${2:pass}", kind: "snippet", detail: "When the player presses an Input Map action", snippet: true },
  { label: "on release", insert: "on release ${1:jump}:\n    ${2:pass}", kind: "snippet", detail: "When the player lets go of an action", snippet: true },
  { label: "on hold", insert: "on hold ${1:run}:\n    ${2:pass}", kind: "snippet", detail: "Every frame while an action is held", snippet: true },
  { label: "int", insert: "int ${1:name} = ${2:0}", kind: "snippet", detail: "A value that is always a whole number", snippet: true },
  { label: "float", insert: "float ${1:name} = ${2:0.0}", kind: "snippet", detail: "A value that is always a number", snippet: true },
  { label: "str", insert: 'str ${1:name} = "${2}"', kind: "snippet", detail: "A value that is always text", snippet: true },
  { label: "bool", insert: "bool ${1:name} = ${2:True}", kind: "snippet", detail: "A value that is always True or False", snippet: true },
  { label: "const", insert: "const ${1:NAME} = ${2:0}", kind: "snippet", detail: "A value that never changes", snippet: true },
];
const KEYWORDS = ["var", "if", "elif", "else", "while", "for", "in", "return", "break", "continue", "pass", "and", "or", "not", "is", "await", "fn", "signal", "extends", "True", "False", "None", "self"];

/** What to offer while typing: hooks, keywords, built-ins, engine names, and the node's own properties and methods. */
export function silkCompletions(source: string): SilkCompletion[] {
  const base = /^\s*extends\s+(\w+)/m.exec(source)?.[1] ?? "Node";
  const members = SILK_ENGINE.types[base]?.members ?? [];
  return [
    ...HOOKS,
    ...KEYWORDS.map((k) => ({ label: k, insert: k, kind: "keyword" as const, detail: "Silk" })),
    ...BUILTIN_NAMES.map((b) => ({ label: b, insert: b, kind: "function" as const, detail: "built-in" })),
    // Capitalised engine names stay as they are (Game, Input); functions take Silk spelling (noise_map).
    ...Object.entries(SILK_ENGINE.globals).map(([g, kind]) => {
      const label = /^[a-z]/.test(g) ? toSnake(g) : g;
      return { label, insert: label, kind: kind === "class" ? ("class" as const) : ("variable" as const), detail: "engine" };
    }),
    ...members.filter((m) => !m.startsWith("_")).map((m) => ({ label: toSnake(m), insert: toSnake(m), kind: "property" as const, detail: base })),
  ];
}

let registered = false;
/** Teach Monaco Silk: colours, comments, indenting after ":", completions. */
export function registerSilk(monaco: typeof Monaco): void {
  if (registered) return;
  registered = true;
  monaco.languages.register({ id: "silk", extensions: [".silk"], aliases: ["Silk"] });
  monaco.languages.setLanguageConfiguration("silk", {
    comments: { lineComment: "#" },
    brackets: [["(", ")"], ["[", "]"], ["{", "}"]],
    autoClosingPairs: [
      { open: "(", close: ")" },
      { open: "[", close: "]" },
      { open: "{", close: "}" },
      { open: '"', close: '"', notIn: ["string"] },
    ],
    indentationRules: { increaseIndentPattern: /:\s*(#.*)?$/, decreaseIndentPattern: /^\s*(elif|else)\b/ },
    onEnterRules: [{ beforeText: /:\s*(#.*)?$/, action: { indentAction: monaco.languages.IndentAction.Indent } }],
  });
  monaco.languages.setMonarchTokensProvider("silk", {
    keywords: ["extends", "var", "const", "def", "signal", "on", "every", "when", "if", "elif", "else", "while", "for", "in", "return", "break", "continue", "pass", "and", "or", "not", "is", "await", "fn", "async"],
    hooks: ["start", "ready", "frame", "physics", "second", "seconds"],
    constants: ["True", "False", "None", "true", "false", "null", "self", "delta"],
    builtins: BUILTIN_NAMES,
    tokenizer: {
      root: [
        [/#.*$/, "comment"],
        [/\$("[^"]*"|[A-Za-z0-9_/]+)/, "variable.predefined"],
        [/[fF]"/, { token: "string", next: "@fstring" }],
        [/"([^"\\]|\\.)*"/, "string"],
        [/'([^'\\]|\\.)*'/, "string"],
        [/\d+(\.\d+)?/, "number"],
        [/[A-Z]\w*/, "type"],
        // on press jump: / on release / on hold
        [/(on)(\s+)(press|release|hold)\b/, ["keyword", "", "keyword"]],
        // int health = 100: a type in front of a name
        [/\b(int|float|str|bool)(?=\s+[A-Za-z_])/, "type"],
        [/[a-z_]\w*(?=\s*\()/, { cases: { "@builtins": "predefined", "@keywords": "keyword", "@default": "function" } }],
        [/[a-z_]\w*/, { cases: { "@keywords": "keyword", "@hooks": "keyword", "@constants": "constant", "@default": "identifier" } }],
      ],
      fstring: [
        [/\{[^}]*\}/, "variable"],
        [/"/, { token: "string", next: "@pop" }],
        [/[^"{]+/, "string"],
      ],
    },
  } as Monaco.languages.IMonarchLanguage);
  const kinds = monaco.languages.CompletionItemKind;
  const kindOf = { keyword: kinds.Keyword, snippet: kinds.Snippet, function: kinds.Function, property: kinds.Property, class: kinds.Class, variable: kinds.Variable };
  monaco.languages.registerCompletionItemProvider("silk", {
    provideCompletionItems(model, position) {
      const word = model.getWordUntilPosition(position);
      const range = { startLineNumber: position.lineNumber, endLineNumber: position.lineNumber, startColumn: word.startColumn, endColumn: word.endColumn };
      return {
        suggestions: silkCompletions(model.getValue()).map((c) => ({
          label: c.label,
          insertText: c.insert,
          kind: kindOf[c.kind],
          detail: c.detail,
          range,
          insertTextRules: c.snippet ? monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet : undefined,
        })),
      };
    },
  });
}
