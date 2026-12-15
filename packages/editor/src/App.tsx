import { useEffect } from "react";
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
};

export function App({ store, project }: { store: EditorStore; project?: ProjectActions }) {
  const { dirty } = useEditorState(store);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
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
  }, [project]);

  return (
    <div className="editor">
      <header className="topbar">
        <span className="brand">◆ {project?.name ?? "Untitled project"}</span>
        <span className="scene-name">
          {project?.scenePath ?? "unsaved scene"}
          {dirty ? " •" : ""}
        </span>
        <div className="spacer" />
        <button onClick={() => project?.save()} disabled={!project} title="Save (Ctrl+S)">
          Save
        </button>
        <button className="play" onClick={() => project?.play()} disabled={!project} title="Play (F5)">
          ▶ Play
        </button>
      </header>
      <aside className="left">
        <SceneTreePanel store={store} />
        <FileSystemPanel files={project?.files ?? []} onOpen={(p) => project?.openFile(p)} />
      </aside>
      <main className="center">
        <ViewportPanel store={store} />
      </main>
      <aside className="right">
        <InspectorPanel store={store} scripts={(project?.files ?? []).filter((f) => f.endsWith(".ts"))} />
      </aside>
    </div>
  );
}
