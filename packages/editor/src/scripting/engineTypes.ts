import { monaco } from "./monaco";

let installing: Promise<void> | null = null;

/**
 * Give the script editor the engine's and three.js's type information so it can
 * autocomplete (`this.rotation`, `_process`, `Node3D`…) and flag mistakes.
 * Loaded once per editor session.
 */
export function installEngineTypes(): Promise<void> {
  installing ??= fetch("/__engine/types")
    .then((r) => r.json() as Promise<{ files: Record<string, string> }>)
    .then(({ files }) => {
      monaco.typescript.typescriptDefaults.setExtraLibs(
        Object.entries(files).map(([filePath, content]) => ({ filePath, content })),
      );
    })
    .catch((e) => {
      installing = null;
      console.error("Couldn't load engine types for autocomplete", e);
    });
  return installing;
}
