/// <reference types="node" />
/** Vite plugin: .silk files are compiled to JavaScript when the game (or the editor) loads them. */
import { compile } from "./index.ts";
import fs from "node:fs";
import path from "node:path";

/** The project folder a file belongs to (the nearest folder with a project.json). */
function projectRootOf(file: string): string | undefined {
  let dir = path.dirname(file);
  for (let i = 0; i < 12; i++) {
    if (fs.existsSync(path.join(dir, "project.json"))) return dir;
    const up = path.dirname(dir);
    if (up === dir) return undefined;
    dir = up;
  }
  return undefined;
}

export function silkPlugin(opts: { root?: () => string | undefined; debug?: boolean } = {}) {
  // Breakpoint probes only while playing from the editor's dev server, never in an exported game.
  let debug = opts.debug ?? false;
  return {
    name: "engine-silk",
    enforce: "pre" as const,
    configResolved(config: { command: string }) {
      if (opts.debug === undefined) debug = config.command === "serve";
    },
    transform(code: string, id: string) {
      const file = id.split("?")[0];
      if (!file.endsWith(".silk")) return null;
      const root = opts.root?.() ?? projectRootOf(file);
      const rel = root && file.startsWith(root) ? file.slice(root.length).replace(/^[\\/]/, "").split(path.sep).join("/") : file.split(/[\\/]/).slice(-2).join("/");
      const out = compile(code, { file: rel, debug });
      if (out.errors.length) {
        const e = out.errors[0];
        // Shown in Output as "scripts/player.silk line 4: …".
        throw Object.assign(new Error(`${rel} line ${e.line}: ${e.message}`), { silk: { file: rel, ...e } });
      }
      const js = out.code.replace(/\n\/\/# sourceMappingURL=.*\n?$/, "\n") + `export const __silkLines = ${JSON.stringify(out.lineMap)};\n`;
      return { code: js, map: out.map };
    },
  };
}
