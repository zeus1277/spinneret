/** Vite plugin: .kite files are compiled to JavaScript when the game (or the editor) loads them. */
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

export function kitePlugin(opts: { root?: () => string | undefined } = {}) {
  return {
    name: "engine-kite",
    enforce: "pre" as const,
    transform(code: string, id: string) {
      const file = id.split("?")[0];
      if (!file.endsWith(".kite")) return null;
      const root = opts.root?.() ?? projectRootOf(file);
      const rel = root && file.startsWith(root) ? file.slice(root.length).replace(/^[\\/]/, "").split(path.sep).join("/") : file.split(/[\\/]/).slice(-2).join("/");
      const out = compile(code, { file: rel });
      if (out.errors.length) {
        const e = out.errors[0];
        // Shown in Output as "scripts/player.kite line 4: …".
        throw Object.assign(new Error(`${rel} line ${e.line}: ${e.message}`), { kite: { file: rel, ...e } });
      }
      const js = out.code.replace(/\n\/\/# sourceMappingURL=.*\n?$/, "\n") + `export const __kiteLines = ${JSON.stringify(out.lineMap)};\n`;
      return { code: js, map: out.map };
    },
  };
}
