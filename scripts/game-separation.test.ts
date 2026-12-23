// Zeus's rule: Voxel Valley (his game) lives only in zeus1277/voxel-world. The engine's code, plugins and examples
// must not hold the game or its content.
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const repo = path.resolve(__dirname, "..");
const roots = ["packages", "plugins", "examples", "desktop/src", "desktop/src-tauri/src"];

function files(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name.startsWith(".") || e.name === "dist" || e.name === "target") continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) files(p, out);
    else if (/\.(ts|tsx|js|mjs|json|md|silk|html|css|rs)$/.test(e.name)) out.push(p);
  }
  return out;
}

describe("Voxel Valley stays in its own repo", () => {
  it("no engine code, plugin or example names the game or carries its files", () => {
    const bad: string[] = [];
    for (const r of roots)
      for (const f of files(path.join(repo, r))) {
        const rel = path.relative(repo, f);
        if (/voxel[-_ ]?valley/i.test(rel)) bad.push(`${rel} (file name)`);
        else if (/voxel valley/i.test(fs.readFileSync(f, "utf8"))) bad.push(rel);
      }
    expect(bad).toEqual([]);
  });
});
