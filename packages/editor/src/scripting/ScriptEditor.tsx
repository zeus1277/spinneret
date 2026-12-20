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
    });
    editorRef.current = editor;
    return () => editor.dispose();
  }, []);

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
