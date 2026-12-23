// Gathers what the desktop app ships into desktop/app, and puts this computer's Node next to it
// as the app's sidecar (desktop/src-tauri/binaries/node-<platform>). Run before `tauri build`:
//   node desktop/stage.mjs
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const desktop = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(desktop, "..");
const app = path.join(desktop, "app");

/** Files the app doesn't need: tests, local caches, other node_modules. */
const skip = (name) =>
  name === "node_modules" || name === ".vite" || name === "dist" || name === "test" || name.endsWith(".test.ts") || name === ".DS_Store";

function copy(from, to) {
  const st = fs.statSync(from);
  if (st.isDirectory()) {
    fs.mkdirSync(to, { recursive: true });
    for (const name of fs.readdirSync(from)) if (!skip(name)) copy(path.join(from, name), path.join(to, name));
  } else {
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
  }
}

fs.rmSync(app, { recursive: true, force: true });
fs.mkdirSync(app, { recursive: true });
for (const dir of ["packages/runtime", "packages/silk", "packages/editor", "plugins", "examples"]) copy(path.join(repo, dir), path.join(app, dir));
for (const f of fs.readdirSync(repo)) if (/^tsconfig.*\.json$/.test(f)) copy(path.join(repo, f), path.join(app, f));
copy(path.join(desktop, "server.mjs"), path.join(app, "desktop/server.mjs"));

// The root package.json, with the dev tools the server needs at run time moved into dependencies.
const pkg = JSON.parse(fs.readFileSync(path.join(repo, "package.json"), "utf8"));
const need = ["vite", "@vitejs/plugin-react", "@types/three"];
const appPkg = {
  name: "spinneret-desktop",
  private: true,
  type: "module",
  workspaces: pkg.workspaces,
  dependencies: Object.fromEntries(need.map((n) => [n, pkg.devDependencies[n]])),
  overrides: pkg.overrides,
};
fs.writeFileSync(path.join(app, "package.json"), JSON.stringify(appPkg, null, 2));
fs.copyFileSync(path.join(repo, "package-lock.json"), path.join(app, "package-lock.json"));
execSync("npm install --omit=dev --no-audit --no-fund --loglevel=error", { cwd: app, stdio: "inherit" });
fs.rmSync(path.join(app, "package-lock.json"));
fs.rmSync(path.join(app, "node_modules/.bin"), { recursive: true, force: true }); // links to tools the app never runs
// npm links the workspace packages (node_modules/@engine/*); the installers can't carry links, so make them real folders.
const scope = path.join(app, "node_modules/@engine");
for (const name of fs.existsSync(scope) ? fs.readdirSync(scope) : []) {
  const link = path.join(scope, name);
  if (!fs.lstatSync(link).isSymbolicLink()) continue;
  const target = fs.realpathSync(link);
  fs.rmSync(link, { recursive: true, force: true });
  copy(target, link);
}

// Node as the sidecar, named the way Tauri expects: node-<target triple>.
const triple = execSync("rustc -vV").toString().match(/host: (\S+)/)[1];
const bin = path.join(desktop, "src-tauri/binaries");
fs.mkdirSync(bin, { recursive: true });
const out = path.join(bin, `node-${triple}${process.platform === "win32" ? ".exe" : ""}`);
fs.copyFileSync(process.execPath, out);
fs.chmodSync(out, 0o755);

const size = (dir) => fs.readdirSync(dir, { withFileTypes: true }).reduce((n, e) => {
  const p = path.join(dir, e.name);
  return n + (e.isDirectory() ? size(p) : e.isFile() ? fs.statSync(p).size : 0);
}, 0);
console.log(`Staged desktop/app (${Math.round(size(app) / 1e6)} MB) and ${path.basename(out)}`);
