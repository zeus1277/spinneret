import { defineConfig } from "vitest/config";
import { kitePlugin } from "./packages/kite/src/vite.ts";

// For the end-to-end game tests in scripts/: .kite scripts compile like they do in the editor.
export default defineConfig({ plugins: [kitePlugin()] });
