import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { App, type ProjectActions } from "./App";
import { createEditorStore } from "./state/editorStore";
import { createDefaultScene } from "./defaultScene";
import { createTabs } from "./state/tabs";
import { openProject } from "./project";
import { createAnimEdit } from "./anim/animEdit";
import { captureConsole, createOutputLog, OUTPUT_CHANNEL, type OutputMessage } from "./bottom/output";
import { ProjectManager } from "./projects/ProjectManager";
import { setTouchscreenOverride } from "@engine/runtime";
import { UpdatePopup } from "./desktop/UpdatePopup";
import "./styles.css";

// Always show on-screen touch controls while editing, so they can be placed (Play still detects the device).
setTouchscreenOverride(true);

const store = createEditorStore(createDefaultScene());
const tabs = createTabs();
const anim = createAnimEdit(store);
const log = createOutputLog();
captureConsole(log, "editor");
// The Play tab sends its console output here.
if (typeof BroadcastChannel !== "undefined") {
  new BroadcastChannel(OUTPUT_CHANNEL).onmessage = (e: MessageEvent<OutputMessage>) => log.add(e.data.level, e.data.text, "game");
}

function Editor() {
  const [project, setProject] = useState<ProjectActions>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    openProject(store, tabs, setProject, anim.restoreForSave).catch((e) => setError(String(e)));
  }, []);
  return (
    <>
      {error && <div className="error-banner">Couldn't open project: {error}</div>}
      <App store={store} tabs={tabs} project={project} anim={anim} log={log} />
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
  return (
    <>
      {hasProject === null ? null : hasProject ? <Editor /> : <ProjectManager />}
      <UpdatePopup />
    </>
  );
}

createRoot(document.getElementById("app")!).render(<Root />);
