/** Loom's editor plugin: .loom files open in the Loom window, and Plugins → Loom → New model makes one. */
import { defineEditorPlugin } from "@engine/editor";
import { LoomEditor } from "./editor";
import { docToText, newDoc } from "./session";

export default defineEditorPlugin({
  fileEditors: [{ extension: ".loom", name: "Loom model", icon: "🧶", component: LoomEditor }],
  menuItems: [{ label: "Loom → New model…", run: (ed) => void ed.newFile("models/model.loom", docToText(newDoc())) }],
});
