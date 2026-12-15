import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { App, type ProjectActions } from "./App";
import { createEditorStore } from "./state/editorStore";
import { createDefaultScene } from "./defaultScene";
import { createTabs } from "./state/tabs";
import { openProject } from "./project";
import { ProjectManager } from "./projects/ProjectManager";
import "./styles.css";

const store = createEditorStore(createDefaultScene());
const tabs = createTabs();

function Editor() {
  const [project, setProject] = useState<ProjectActions>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    openProject(store, tabs, setProject).catch((e) => setError(String(e)));
  }, []);
  return (
    <>
      {error && <div className="error-banner">Couldn't open project: {error}</div>}
      <App store={store} tabs={tabs} project={project} />
    </>
  );
}

/** Show the Project Manager until a project is open. */
function Root() {
  const [hasProject, setHasProject] = useState<boolean | null>(null);
  useEffect(() => {
    fetch("/__projects")
      .then((r) => r.json())
      .then((l) => setHasProject(!!l.current));
  }, []);
  if (hasProject === null) return null;
  return hasProject ? <Editor /> : <ProjectManager />;
}

createRoot(document.getElementById("app")!).render(<Root />);
