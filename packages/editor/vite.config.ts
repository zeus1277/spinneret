import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { projectPlugin } from "./vite-plugin-project";

const repoRoot = path.resolve(__dirname, "../..");
// Which game project the editor opens. Override with ENGINE_PROJECT=/path/to/game npm run dev
const projectRoot = path.resolve(repoRoot, process.env.ENGINE_PROJECT ?? "examples/spinning-cube");

export default defineConfig({
  plugins: [react(), projectPlugin(projectRoot)],
  resolve: {
    // Game scripts import "@engine/runtime"; point them at the same copy the editor uses.
    alias: { "@engine/runtime": path.resolve(repoRoot, "packages/runtime/src/index.ts") },
  },
  build: {
    rollupOptions: { input: { editor: "index.html", play: "play.html" } },
  },
});
