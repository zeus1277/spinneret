import { useEffect } from "react";
import type { Node } from "@engine/runtime";
import type { EditorStore } from "./state/editorStore";
import { useEditorState } from "./useStore";
import { SceneTreePanel } from "./panels/SceneTreePanel";
import { ViewportPanel } from "./panels/ViewportPanel";
import { InspectorPanel } from "./panels/InspectorPanel";
import { FileSystemPanel } from "./panels/FileSystemPanel";

export type ProjectActions = {
  name: string;
  scenePath: string;
  files: string[];
  save(): Promise<void>;
  play(): Promise<void>;
  openFile(path: string): Promise<void>;
  instanceScene(path: string, parent?: Node): Promise<void>;
  saveBranchAsScene(node: Node): Promise<void>;
  /** A project file was dragged into the scene: prefabs become instances, models become ModelInstance3D. */
  dropFile(path: string, parent?: Node): Promise<void>;
  /** Copy files dragged in from Finder into assets/; returns their project paths. */
  uploadFiles(files: File[]): Promise<string[]>;
};

export function App({ store, project }: { store: EditorStore; project?: ProjectActions }) {
  const { dirty, canUndo, canRedo } = useEditorState(store);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA");
      const mod = e.ctrlKey || e.metaKey;
      if (mod && !typing && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) store.redo();
        else store.undo();
      }
      if (mod && !typing && e.key.toLowerCase() === "y") {
        e.preventDefault();
        store.redo();
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        project?.save();
      }
      if (e.key === "F5") {
        e.preventDefault();
        project?.play();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [project, store]);

  return (
    <div className="editor">
      <header className="topbar">
        <span className="brand">◆ {project?.name ?? "Untitled project"}</span>
        <span className="scene-name">
          {project?.scenePath ?? "unsaved scene"}
          {dirty ? " •" : ""}
        </span>
        <div className="spacer" />
        <button onClick={() => store.undo()} disabled={!canUndo} title="Undo (Ctrl/Cmd+Z)">
          ↶
        </button>
        <button onClick={() => store.redo()} disabled={!canRedo} title="Redo (Ctrl/Cmd+Shift+Z)">
          ↷
        </button>
        <button onClick={() => project?.save()} disabled={!project} title="Save (Ctrl+S)">
          Save
        </button>
        <button className="play" onClick={() => project?.play()} disabled={!project} title="Play (F5)">
          ▶ Play
        </button>
      </header>
      <aside className="left">
        <SceneTreePanel store={store} project={project} />
        <FileSystemPanel files={project?.files ?? []} project={project} />
      </aside>
      <main className="center">
        <ViewportPanel store={store} project={project} />
      </main>
      <aside className="right">
        <InspectorPanel store={store} files={project?.files ?? []} />
      </aside>
    </div>
  );
}
