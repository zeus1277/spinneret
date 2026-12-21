import { debugStore } from "../debug/debugStore";
import { useEffect, useRef } from "react";
import { monaco, scriptUri } from "./monaco";
import { registerBuffer, saveScript } from "./buffers";
import { installEngineTypes } from "./engineTypes";
import { registerSilk, silkDiagnostics } from "./silk";
import { reloadShaders } from "@engine/runtime";
import type { Tabs } from "../state/tabs";

type Props = {
  path: string;
  tabs: Tabs;
  readText(path: string): Promise<string>;
  writeText(path: string, text: string): Promise<void>;
};

/** Saved version id per model, so we know when a buffer has unsaved changes. */
const savedVersion = new Map<string, number>();

async function getModel(path: string, readText: Props["readText"], tabs: Tabs) {
  const uri = scriptUri(path);
  let model = monaco.editor.getModel(uri);
  if (!model) {
    // Shaders are GLSL, which reads like C. Silk has its own colouring.
    const language = path.endsWith(".shader") ? "cpp" : path.endsWith(".silk") ? "silk" : "typescript";
    model = monaco.editor.createModel(await readText(path), language, uri);
    savedVersion.set(path, model.getAlternativeVersionId());
    const m = model;
    m.onDidChangeContent(() => tabs.setDirty(path, m.getAlternativeVersionId() !== savedVersion.get(path)));
    if (path.endsWith(".silk")) {
      // Mistakes are underlined as you type (checked a moment after you stop).
      let timer: ReturnType<typeof setTimeout> | undefined;
      const check = () => {
        const marks = silkDiagnostics(m.getValue(), path).map((d) => {
          const end = m.getWordAtPosition({ lineNumber: d.line, column: d.col })?.endColumn ?? d.col + 1;
          return { severity: monaco.MarkerSeverity.Error, message: d.message, startLineNumber: d.line, startColumn: d.col, endLineNumber: d.line, endColumn: Math.max(end, d.col + 1) };
        });
        monaco.editor.setModelMarkers(m, "silk", marks);
      };
      check();
      m.onDidChangeContent(() => {
        clearTimeout(timer);
        timer = setTimeout(check, 300);
      });
    }
    registerBuffer(path, {
      getText: () => m.getValue(),
      isDirty: () => m.getAlternativeVersionId() !== savedVersion.get(path),
      markSaved: () => {
        savedVersion.set(path, m.getAlternativeVersionId());
        tabs.setDirty(path, false);
      },
    });
  }
  return model;
}

/** Drop a closed script's buffer (its unsaved changes are discarded). */
export function disposeScript(path: string) {
  monaco.editor.getModel(scriptUri(path))?.dispose();
  savedVersion.delete(path);
}

export default function ScriptEditor({ path, tabs, readText, writeText }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);

  useEffect(() => {
    installEngineTypes();
    registerSilk(monaco);
    const editor = monaco.editor.create(host.current!, {
      theme: "vs-dark",
      automaticLayout: true,
      fontSize: 14,
      minimap: { enabled: false },
      tabSize: 2,
      scrollBeyondLastLine: false,
      glyphMargin: true, // room for breakpoint dots
    });
    editorRef.current = editor;
    return () => editor.dispose();
  }, []);

  // Silk breakpoints: click left of a line number for a red dot; the debugger pauses when that line runs.
  // Any script can be asked to show a line (an error, a handler that was just added).
  useEffect(() => {
    const editor = editorRef.current!;
    const silk = path.endsWith(".silk");
    const store = debugStore();
    const dots = editor.createDecorationsCollection([]);
    const draw = () =>
      dots.set(
        (silk ? store.breakpointsIn(path) : []).map((line) => ({
          range: new monaco.Range(line, 1, line, 1),
          options: { glyphMarginClassName: "silk-breakpoint", glyphMarginHoverMessage: { value: "Breakpoint: the game pauses when this line runs. Click to remove." } },
        })),
      );
    draw();
    let lastReveal = 0;
    const tryReveal = () => {
      const r = store.get().reveal;
      if (r && r.n !== lastReveal && r.file === path && editor.getModel()) {
        lastReveal = r.n;
        editor.revealLineInCenter(r.line);
        editor.setPosition({ lineNumber: r.line, column: 1 });
        editor.focus();
      }
    };
    // A request from just before this tab opened (opening a script at a line) still counts.
    const pending = store.get().reveal;
    if (!(pending && pending.file === path && Date.now() - pending.at < 4000)) lastReveal = pending?.n ?? 0;
    const late = setTimeout(tryReveal, 400);
    const off = store.subscribe(() => {
      draw();
      tryReveal();
    });
    const click = editor.onMouseDown((e) => {
      const T = monaco.editor.MouseTargetType;
      if (silk && (e.target.type === T.GUTTER_GLYPH_MARGIN || e.target.type === T.GUTTER_LINE_DECORATIONS) && e.target.position)
        store.toggleBreakpoint(path, e.target.position.lineNumber);
    });
    // The model may load after this; draw again once it's there.
    const changed = editor.onDidChangeModel(() => {
      draw();
      tryReveal();
    });
    return () => {
      clearTimeout(late);
      off();
      click.dispose();
      changed.dispose();
      dots.clear();
    };
  }, [path]);

  useEffect(() => {
    let cancelled = false;
    const editor = editorRef.current!;
    getModel(path, readText, tabs).then((model) => {
      if (cancelled) return;
      editor.setModel(model);
      editor.focus();
    });
    const save = editor.addAction({
      id: "engine.save",
      label: "Save script",
      keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS],
      run: () =>
        saveScript(path, writeText)
          .then(() => {
            if (path.endsWith(".shader")) reloadShaders(); // sprites in the editor pick up the change
          })
          .catch((e) => alert(String(e))),
    });
    return () => {
      cancelled = true;
      save.dispose();
    };
  }, [path]);

  return <div className="script-editor" ref={host} />;
}
