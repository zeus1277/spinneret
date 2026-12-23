import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { projectPlugin } from "./vite-plugin-project";
import { silkPlugin } from "../silk/src/vite.ts";
import { fileURLToPath } from "node:url";

/** This file's folder (works in ESM, where __dirname doesn't exist). */
const here = path.dirname(fileURLToPath(import.meta.url));

const repoRoot = path.resolve(here, "../..");
// Where new projects go (the Project Manager lists and creates them here).
const projectsDir = path.resolve(repoRoot, process.env.ENGINE_PROJECTS_DIR ?? "../Game Projects");
// Optional: open one project straight away, e.g. ENGINE_PROJECT=examples/spinning-cube npm run dev
const initialProject = process.env.ENGINE_PROJECT ? path.resolve(repoRoot, process.env.ENGINE_PROJECT) : undefined;

export default defineConfig({
  plugins: [silkPlugin(), react(), projectPlugin({ projectsDir, initialProject })],
  resolve: {
    // Game scripts import "@engine/runtime"; point them at the same copy the editor uses.
    alias: {
      "@engine/runtime": path.resolve(repoRoot, "packages/runtime/src/index.ts"),
      // Editor plugins import "@engine/editor" (defineEditorPlugin and the types a file editor gets).
      "@engine/editor": path.resolve(here, "src/plugins/editorApi.ts"),
    },
    // Plugins live in project folders without node_modules: they share the editor's React and three.js.
    dedupe: ["react", "react-dom", "three"],
  },
  build: {
    rollupOptions: { input: { editor: "index.html", play: "play.html" } },
  },
});
