import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { projectPlugin } from "./vite-plugin-project";
import { kitePlugin } from "../kite/src/vite.ts";

const repoRoot = path.resolve(__dirname, "../..");
// Where new projects go (the Project Manager lists and creates them here).
const projectsDir = path.resolve(repoRoot, process.env.ENGINE_PROJECTS_DIR ?? "../Game Projects");
// Optional: open one project straight away, e.g. ENGINE_PROJECT=examples/spinning-cube npm run dev
const initialProject = process.env.ENGINE_PROJECT ? path.resolve(repoRoot, process.env.ENGINE_PROJECT) : undefined;

export default defineConfig({
  plugins: [kitePlugin(), react(), projectPlugin({ projectsDir, initialProject })],
  resolve: {
    // Game scripts import "@engine/runtime"; point them at the same copy the editor uses.
    alias: { "@engine/runtime": path.resolve(repoRoot, "packages/runtime/src/index.ts") },
  },
  build: {
    rollupOptions: { input: { editor: "index.html", play: "play.html" } },
  },
});
