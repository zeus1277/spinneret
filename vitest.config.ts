import { defineConfig } from "vitest/config";
import { silkPlugin } from "./packages/silk/src/vite.ts";

// For the end-to-end game tests in scripts/: .silk scripts compile like they do in the editor.
export default defineConfig({ plugins: [silkPlugin()] });
