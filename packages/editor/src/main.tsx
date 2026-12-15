import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { App, type ProjectActions } from "./App";
import { createEditorStore } from "./state/editorStore";
import { createDefaultScene } from "./defaultScene";
import { openProject } from "./project";
import "./styles.css";

const store = createEditorStore(createDefaultScene());

function Root() {
  const [project, setProject] = useState<ProjectActions>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    openProject(store, setProject).catch((e) => setError(String(e)));
  }, []);
  return (
    <>
      {error && <div className="error-banner">Couldn't open project: {error}</div>}
      <App store={store} project={project} />
    </>
  );
}

createRoot(document.getElementById("app")!).render(<Root />);
