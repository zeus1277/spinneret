#!/usr/bin/env node
// Export a game project as a static website that runs in any browser.
// Usage: npm run export -- <projectDir> <outDir>
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "vite";
import { silkPlugin } from "../packages/silk/src/vite.ts";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const runtimeEntry = path.join(repo, "packages/runtime/src/index.ts");

function listScripts(dir, rel = "scripts") {
  const full = path.join(dir, rel);
  if (!fs.existsSync(full)) return [];
  const out = [];
  for (const e of fs.readdirSync(full, { withFileTypes: true })) {
    const child = `${rel}/${e.name}`;
    if (e.isDirectory()) out.push(...listScripts(dir, child));
    else if (/\.(ts|js|silk)$/.test(e.name)) out.push(child);
  }
  return out;
}

/** Every file of a plugin that a module of it needs (following its own imports). */
function reach(dir, entries) {
  const seen = new Set();
  const visit = (file) => {
    const hit = [file, ...[".ts", ".tsx", ".js", ".silk", "/index.ts"].map((e) => file + e)].find((f) => fs.existsSync(f) && fs.statSync(f).isFile());
    if (!hit || seen.has(hit) || !hit.startsWith(dir + path.sep)) return;
    seen.add(hit);
    for (const m of fs.readFileSync(hit, "utf8").matchAll(/(?:from|import)\s*\(?\s*["'](\.{1,2}\/[^"']+)["']/g)) visit(path.resolve(path.dirname(hit), m[1]));
  };
  for (const e of entries) visit(path.join(dir, e));
  return seen;
}

/** A plugin's scripts for a game. The code of its editor tools (like Loom's window) stays out, unless the game uses it too. */
function pluginScripts(project, p) {
  const all = listScripts(project, `plugins/${p.id}`);
  if (!p.editor) return all;
  const dir = path.join(project, "plugins", p.id);
  const editor = reach(dir, [p.editor]);
  const game = reach(dir, [p.main, ...Object.values(p.nodes ?? {}).map((n) => n.file)].filter(Boolean));
  return all.filter((s) => {
    const full = path.join(project, s);
    return game.has(full) || !editor.has(full);
  });
}

const escapeHtml = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

function copyDir(from, to) {
  // Editor-only sources (.pixel) and hidden files stay out of the game.
  if (fs.existsSync(from)) fs.cpSync(from, to, { recursive: true, filter: (p) => !path.basename(p).startsWith(".") && !p.endsWith(".pixel") });
}

export async function exportProject(projectDir, outDir) {
  const project = path.resolve(projectDir);
  const out = path.resolve(outDir);
  const pjPath = path.join(project, "project.json");
  if (!fs.existsSync(pjPath)) throw new Error(`No project.json in ${project} — is this a game project folder?`);
  const pj = JSON.parse(fs.readFileSync(pjPath, "utf8"));
  const mainScene = pj.mainScene ?? "scenes/main.scene.json";
  if (!fs.existsSync(path.join(project, mainScene))) throw new Error(`Main scene not found: ${mainScene}`);

  // Generate a tiny entry page that bundles every script statically (no dev server needed).
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "engine-export-"));
  // Plugins that are on: their code is bundled and loaded before the first scene.
  const plugins = (pj.plugins ?? [])
    .map((id) => {
      const mf = path.join(project, "plugins", id, "plugin.json");
      return fs.existsSync(mf) ? { ...JSON.parse(fs.readFileSync(mf, "utf8")), id } : null;
    })
    .filter(Boolean);
  const scripts = [...listScripts(project), ...plugins.flatMap((p) => pluginScripts(project, p))];
  const imports = scripts
    .map((s, i) => `import * as s${i} from ${JSON.stringify(path.join(project, s).split(path.sep).join("/"))};`)
    .join("\n");
  const table = scripts.map((s, i) => `  ${JSON.stringify(s)}: s${i},`).join("\n");
  fs.writeFileSync(
    path.join(tmp, "main.ts"),
    `import { runPlayer, loadPlugins } from "@engine/runtime";
${imports}
const scripts: Record<string, any> = {
${table}
};
const box = document.getElementById("errors")!;
const show = (m: string) => { const d = document.createElement("div"); d.textContent = m; box.appendChild(d); };
loadPlugins(${JSON.stringify(plugins)}, async (p) => {
  const m = scripts[p];
  if (!m) throw new Error("Plugin file not found in export: " + p);
  return m;
}).then(() => runPlayer({
  canvas: document.getElementById("game") as HTMLCanvasElement,
  scenePath: ${JSON.stringify(mainScene)},
  input: ${JSON.stringify(pj.input ?? null)} ?? undefined,
  display: ${JSON.stringify(pj.display ?? null)} ?? undefined,
  autoload: ${JSON.stringify(pj.autoload ?? [])},
  name: ${JSON.stringify(pj.name ?? "game")},
  fetchJSON: async (p) => {
    const r = await fetch(p);
    return r.ok ? r.json() : null;
  },
  loadScript: async (p) => {
    const m = scripts[p];
    if (!m) throw new Error("Script not found in export: " + p);
    return m;
  },
})).then((player) => {
  let shown = 0;
  setInterval(() => {
    for (; shown < player.tree.errors.length; shown++) {
      const { path, error } = player.tree.errors[shown];
      show(path + ": " + (error instanceof Error ? error.message : String(error)));
    }
  }, 500);
}).catch((e) => show(String(e)));
`,
  );
  fs.writeFileSync(
    path.join(tmp, "index.html"),
    `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />
    <title>${escapeHtml(pj.name ?? "Game")}</title>
    <style>
      html, body { margin: 0; height: 100%; background: #000; overflow: hidden; overscroll-behavior: none; touch-action: none; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
      canvas { display: block; width: 100%; height: 100%; }
      #errors { position: fixed; left: 8px; right: 8px; bottom: 8px; font: 13px monospace; color: #fff; }
      #errors div { background: #a02828e6; padding: 6px 10px; margin-top: 4px; border-radius: 4px; }
    </style>
  </head>
  <body>
    <canvas id="game"></canvas>
    <div id="errors"></div>
    <script type="module" src="./main.ts"></script>
  </body>
</html>
`,
  );

  try {
    await build({
      root: tmp,
      base: "./",
      logLevel: "warn",
      configFile: false,
      plugins: [silkPlugin()],
      // a game's own code can use three.js wherever its folder is: it shares the engine's copy
      resolve: {
        alias: [
          { find: "@engine/runtime", replacement: runtimeEntry },
          { find: /^three\/addons\//, replacement: path.join(repo, "node_modules/three/examples/jsm").split(path.sep).join("/") + "/" },
          { find: /^three$/, replacement: path.join(repo, "node_modules/three/build/three.module.js") },
        ],
      },
      server: { fs: { allow: [tmp, project, repo] } },
      build: { outDir: out, emptyOutDir: true, assetsDir: "engine" },
    });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  copyDir(path.join(project, "scenes"), path.join(out, "scenes"));
  copyDir(path.join(project, "assets"), path.join(out, "assets"));
  // A plugin's pictures and data (its code is already in the bundle).
  for (const p of plugins)
    if (fs.existsSync(path.join(project, "plugins", p.id)))
      fs.cpSync(path.join(project, "plugins", p.id), path.join(out, "plugins", p.id), {
        recursive: true,
        filter: (f) => !path.basename(f).startsWith(".") && !/\.(ts|js|silk|md|pixel)$/.test(f),
      });
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [projectDir, outDir] = process.argv.slice(2);
  if (!projectDir) {
    console.error("Usage: npm run export -- <projectDir> [outDir]");
    process.exit(1);
  }
  const target = outDir ?? path.join(projectDir, "export", "web");
  exportProject(projectDir, target)
    .then((o) => console.log(`Exported to ${o}`))
    .catch((e) => {
      console.error(e.message ?? e);
      process.exit(1);
    });
}
