// The desktop app's local server: the same Vite server `npm run dev` runs, on the port the app chose.
// The app installs its files read-only, so Vite's cache goes in the app's cache folder instead.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../packages/editor");
const port = Number(process.argv[2] ?? 5173);

// Quit with the app: it holds our stdin open, so when it closes (or crashes) stdin ends.
process.stdin.on("end", () => process.exit(0));
process.stdin.on("error", () => process.exit(0));
process.stdin.resume();

const server = await createServer({
  root,
  configFile: path.join(root, "vite.config.ts"),
  configLoader: "runner", // reads the config without writing a temporary file next to it
  cacheDir: process.env.SPINNERET_CACHE ? path.join(process.env.SPINNERET_CACHE, "vite") : undefined,
  clearScreen: false,
  server: { host: "127.0.0.1", port, strictPort: true, open: false },
});
await server.listen();
console.log(`Spinneret editor on http://127.0.0.1:${port}/`);
