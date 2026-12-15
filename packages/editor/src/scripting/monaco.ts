import * as monaco from "monaco-editor";
import EditorWorker from "monaco-editor/editor/editor.worker?worker";
import TsWorker from "monaco-editor/language/typescript/ts.worker?worker";

(self as unknown as { MonacoEnvironment: monaco.Environment }).MonacoEnvironment = {
  getWorker(_id: string, label: string) {
    return label === "typescript" || label === "javascript" ? new TsWorker() : new EditorWorker();
  },
};

monaco.typescript.typescriptDefaults.setCompilerOptions({
  target: monaco.typescript.ScriptTarget.ES2020,
  module: monaco.typescript.ModuleKind.ESNext,
  moduleResolution: monaco.typescript.ModuleResolutionKind.NodeJs,
  strict: true,
  allowNonTsExtensions: true,
  esModuleInterop: true,
  skipLibCheck: true,
  lib: ["es2022", "dom"],
});

/** Where a project script lives inside Monaco's virtual file system. */
export const scriptUri = (path: string) => monaco.Uri.parse(`file:///project/${path}`);

export { monaco };
if (import.meta.env.DEV) (window as unknown as { __monaco: typeof monaco }).__monaco = monaco;
