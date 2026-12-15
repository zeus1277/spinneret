import { createRoot } from "react-dom/client";
import { App } from "./App";
import { createEditorStore } from "./state/editorStore";
import { createDefaultScene } from "./defaultScene";
import "./styles.css";

const store = createEditorStore(createDefaultScene());
createRoot(document.getElementById("app")!).render(<App store={store} />);
