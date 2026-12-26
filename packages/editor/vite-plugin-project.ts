import fs from "node:fs";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import { normalizePath, type Plugin } from "vite";
import { templateFiles, type ProjectType } from "./src/projects/templates";
import { rewriteRefs } from "./src/files/refs";
import { createGitRoutes } from "./server/gitRoutes";
import { fileURLToPath } from "node:url";

/** This file's folder (works in ESM, where __dirname doesn't exist). */
const here = path.dirname(fileURLToPath(import.meta.url));

const SKIP = new Set(["node_modules", "dist", "export"]);

function listFiles(root: string, rel = ""): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
    if (entry.name.startsWith(".") || SKIP.has(entry.name)) continue;
    const child = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...listFiles(root, child));
    else if (entry.isFile()) out.push(child);
  }
  return out;
}

function listDirs(root: string, rel = ""): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith(".") || SKIP.has(entry.name)) continue;
    const child = rel ? `${rel}/${entry.name}` : entry.name;
    out.push(child, ...listDirs(root, child));
  }
  return out;
}

/** Files whose text may mention other project files by path. */
const REF_FILE = /(\.scene\.json|\.sprite\.json|\.pixel|^project\.json)$/;

/** Resolve a project-relative path, or null if it would escape the project folder. */
function safeResolve(root: string, rel: string | null): string | null {
  if (!rel) return null;
  const full = path.resolve(root, rel);
  return full.startsWith(root + path.sep) ? full : null;
}

function readBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

/**
 * Write a file all or nothing: the new text goes into a temporary file that then takes the old one's place. If the
 * computer stops half way (or the disk is full), the old file is still there, whole.
 */
export function writeWhole(full: string, body: Buffer | string) {
  const target = fs.existsSync(full) ? fs.realpathSync(full) : full;
  const tmp = path.join(path.dirname(target), `.${path.basename(target)}.${process.pid}-${Date.now()}.tmp`);
  try {
    const fd = fs.openSync(tmp, "w");
    try {
      fs.writeFileSync(fd, body);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    // Windows refuses while something (a virus scanner, a backup) has the file open: give it a moment
    for (let i = 0; ; i++) {
      try {
        fs.renameSync(tmp, target);
        return;
      } catch (e) {
        if (i >= 10 || !["EPERM", "EACCES", "EBUSY"].includes((e as NodeJS.ErrnoException).code ?? "")) throw e;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 30);
      }
    }
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    throw e;
  }
}

const MIME: Record<string, string> = {
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
  ".bin": "application/octet-stream",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".json": "application/json",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
};

/** First free name in a folder: tree.glb, tree-2.glb, tree-3.glb ... */
function freeName(folder: string, name: string): string {
  const ext = path.extname(name);
  const base = path.basename(name, ext);
  let candidate = name;
  for (let n = 2; fs.existsSync(path.join(folder, candidate)); n++) candidate = `${base}-${n}${ext}`;
  return candidate;
}

const REPO_ROOT = path.resolve(here, "../..");

/** Collect files under `dir` whose names pass `keep`, keyed by Monaco's virtual path. */
function gather(dir: string, prefix: string, keep: (name: string) => boolean, out: Record<string, string>) {
  if (!fs.existsSync(dir)) return;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) gather(full, `${prefix}/${e.name}`, keep, out);
    else if (e.isFile() && keep(e.name)) out[`${prefix}/${e.name}`] = fs.readFileSync(full, "utf8");
  }
}

/**
 * Type information for the script editor: the engine's own source plus three.js's type files,
 * laid out like node_modules so `import { Node3D } from "@engine/runtime"` autocompletes.
 */
export function buildEngineTypes(repoRoot = REPO_ROOT): Record<string, string> {
  const files: Record<string, string> = {};
  const isTs = (n: string) => n.endsWith(".ts") && !n.endsWith(".test.ts");
  gather(path.join(repoRoot, "packages/runtime/src"), "file:///node_modules/@engine/runtime/src", isTs, files);
  files["file:///node_modules/@engine/runtime/package.json"] = JSON.stringify({
    name: "@engine/runtime",
    types: "src/index.ts",
  });
  const threeTypes = path.join(repoRoot, "node_modules/@types/three");
  gather(threeTypes, "file:///node_modules/@types/three", (n) => n.endsWith(".d.ts"), files);
  if (fs.existsSync(path.join(threeTypes, "package.json"))) {
    files["file:///node_modules/@types/three/package.json"] = fs.readFileSync(path.join(threeTypes, "package.json"), "utf8");
  }
  return files;
}

/** HTTP routes that let the editor read and write files inside the project folder (and nowhere else). */
export function createProjectHandler(projectRoot: string, opts: { repoRoot?: string; onCode?: () => void } = {}) {
  const root = path.resolve(projectRoot);
  let typesCache: string | null = null;
  return async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const url = new URL(req.url ?? "/", "http://x");
    if (url.pathname === "/__engine/types") {
      typesCache ??= JSON.stringify({ files: buildEngineTypes(opts.repoRoot) });
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(typesCache);
    }
    if (!url.pathname.startsWith("/__project/")) return next();
    const send = (status: number, body: string, type = "text/plain") => {
      res.writeHead(status, { "Content-Type": type });
      res.end(body);
    };
    try {
      if (url.pathname === "/__project/plugins") {
        // The project's plugins (on or off, from project.json "plugins") and the official library to add from.
        const pj = path.join(root, "project.json");
        const enabled: string[] = fs.existsSync(pj) ? (JSON.parse(fs.readFileSync(pj, "utf8")).plugins ?? []) : [];
        const problems: string[] = [];
        const read = (dir: string) =>
          fs.existsSync(dir)
            ? fs
                .readdirSync(dir, { withFileTypes: true })
                .filter((d) => d.isDirectory() && fs.existsSync(path.join(dir, d.name, "plugin.json")))
                .sort((a, b) => a.name.localeCompare(b.name))
                .flatMap((d) => {
                  try {
                    return [{ ...JSON.parse(fs.readFileSync(path.join(dir, d.name, "plugin.json"), "utf8")), id: d.name }];
                  } catch (e) {
                    problems.push(`plugins/${d.name}/plugin.json isn't valid JSON: ${(e as Error).message}`);
                    return [];
                  }
                })
            : [];
        const installed = read(path.join(root, "plugins")).map((p) => ({ ...p, enabled: enabled.includes(p.id) }));
        const library = read(path.join(opts.repoRoot ?? REPO_ROOT, "plugins"));
        return send(200, JSON.stringify({ installed, library, problems }), "application/json");
      }
      if (url.pathname === "/__project/plugins/add" && req.method === "POST") {
        // Copy an official plugin into the project: from then on it's the project's own, to edit.
        const { id } = JSON.parse((await readBody(req)).toString("utf8") || "{}");
        const libDir = path.join(opts.repoRoot ?? REPO_ROOT, "plugins");
        const from = typeof id === "string" && /^[a-z0-9][a-z0-9_-]*$/i.test(id) ? path.join(libDir, id) : null;
        if (!from || !fs.existsSync(path.join(from, "plugin.json"))) return send(404, "There's no official plugin with that name");
        const to = path.join(root, "plugins", id);
        if (fs.existsSync(to)) return send(409, "This project already has that plugin");
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.cpSync(from, to, { recursive: true, filter: (src) => !/(^|[\\/])(node_modules|\.DS_Store)$/.test(src) && !src.endsWith(".test.ts") });
        return send(200, "ok");
      }
      if (url.pathname === "/__project/plugins/update" && req.method === "POST") {
        // Put the official plugin's newer version in. The project's own copy may have been changed, so it's kept.
        const { id } = JSON.parse((await readBody(req)).toString("utf8") || "{}");
        const from = typeof id === "string" && /^[a-z0-9][a-z0-9_-]*$/i.test(id) ? path.join(opts.repoRoot ?? REPO_ROOT, "plugins", id) : null;
        if (!from || !fs.existsSync(path.join(from, "plugin.json"))) return send(404, "There's no official plugin with that name");
        const to = path.join(root, "plugins", id);
        if (!fs.existsSync(to)) return send(404, "This project doesn't have that plugin");
        // copy the new one in beside it first: if that fails, nothing has changed
        const fresh = path.join(root, "plugins", `.${id}-new`);
        fs.rmSync(fresh, { recursive: true, force: true });
        fs.cpSync(from, fresh, { recursive: true, filter: (src) => !/(^|[\\/])(node_modules|\.DS_Store)$/.test(src) && !src.endsWith(".test.ts") });
        const backups = path.join(root, ".plugin-backups");
        fs.mkdirSync(backups, { recursive: true });
        const backup = freeName(backups, `${id}-${new Date().toISOString().slice(0, 10)}`);
        fs.renameSync(to, path.join(backups, backup));
        try {
          fs.renameSync(fresh, to);
        } catch (e) {
          fs.renameSync(path.join(backups, backup), to);
          throw e;
        }
        opts.onCode?.();
        return send(200, JSON.stringify({ backup: `.plugin-backups/${backup}` }), "application/json");
      }
      if (url.pathname === "/__project/info") {
        const pj = path.join(root, "project.json");
        const project = fs.existsSync(pj) ? JSON.parse(fs.readFileSync(pj, "utf8")) : null;
        return send(200, JSON.stringify({ root: root.split(path.sep).join("/"), project }), "application/json");
      }
      if (url.pathname === "/__project/tree") {
        return send(200, JSON.stringify({ files: listFiles(root), dirs: listDirs(root) }), "application/json");
      }
      if (url.pathname === "/__project/mkdir" && req.method === "POST") {
        const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
        const full = safeResolve(root, body.path);
        if (!full) return send(403, "Path is outside the project");
        if (fs.existsSync(full)) return send(409, "That folder already exists");
        fs.mkdirSync(full, { recursive: true });
        return send(200, "ok");
      }
      if (url.pathname === "/__project/move" && req.method === "POST") {
        const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
        const from = safeResolve(root, body.from);
        const to = safeResolve(root, body.to);
        if (!from || !to) return send(403, "Path is outside the project");
        if (!fs.existsSync(from)) return send(404, "Not found");
        if (fs.existsSync(to)) return send(409, "Something with that name is already there");
        if (to === from || to.startsWith(from + path.sep)) return send(400, "A folder can't go inside itself");
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.renameSync(from, to);
        // Keep scenes, sprites and project.json pointing at the new place.
        const relFrom = path.relative(root, from).split(path.sep).join("/");
        const relTo = path.relative(root, to).split(path.sep).join("/");
        for (const f of listFiles(root)) {
          if (!REF_FILE.test(f)) continue;
          const full = path.join(root, f);
          const before = fs.readFileSync(full, "utf8");
          const after = rewriteRefs(before, relFrom, relTo);
          if (after !== before) writeWhole(full, after);
        }
        return send(200, JSON.stringify({ path: relTo }), "application/json");
      }
      if (url.pathname === "/__project/files") {
        return send(200, JSON.stringify(listFiles(root)), "application/json");
      }
      if (url.pathname === "/__project/raw") {
        const full = safeResolve(root, url.searchParams.get("path"));
        if (!full) return send(403, "Path is outside the project");
        if (!fs.existsSync(full) || !fs.statSync(full).isFile()) return send(404, "Not found");
        res.writeHead(200, { "Content-Type": MIME[path.extname(full).toLowerCase()] ?? "application/octet-stream", "Cache-Control": "no-store" });
        return res.end(fs.readFileSync(full));
      }
      if (url.pathname === "/__project/upload" && req.method === "POST") {
        const folder = safeResolve(root, url.searchParams.get("dir") ?? "assets");
        if (!folder) return send(403, "Folder is outside the project");
        const name = path.basename(url.searchParams.get("name") ?? "").replace(/^\.+/, "");
        if (!name) return send(400, "Missing file name");
        fs.mkdirSync(folder, { recursive: true });
        const saved = freeName(folder, name);
        fs.writeFileSync(path.join(folder, saved), await readBody(req));
        const rel = path.relative(root, path.join(folder, saved)).split(path.sep).join("/");
        return send(200, JSON.stringify({ path: rel }), "application/json");
      }
      if (url.pathname === "/__project/file") {
        const full = safeResolve(root, url.searchParams.get("path"));
        if (!full) return send(403, "Path is outside the project");
        if (req.method === "PUT") {
          const body = await readBody(req);
          fs.mkdirSync(path.dirname(full), { recursive: true });
          writeWhole(full, body);
          return send(200, "ok");
        }
        if (!fs.existsSync(full) || !fs.statSync(full).isFile()) return send(404, "Not found");
        const type = full.endsWith(".json") ? "application/json" : "text/plain";
        return send(200, fs.readFileSync(full, "utf8"), type);
      }
      return send(404, "Unknown project route");
    } catch (e) {
      return send(500, String(e));
    }
  };
}

type Recent = { name: string; path: string; type: ProjectType };
const RECENT_FILE = ".engine-recent.json";
const RECENT_MAX = 12;
const toPosix = (p: string) => p.split(path.sep).join("/");

function readProjectJson(dir: string): { name?: string; type?: ProjectType } | null {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, "project.json"), "utf8"));
  } catch {
    return null;
  }
}

/**
 * The Project Manager's routes: list/create/open/close projects in the projects folder,
 * and forward /__project/* to whichever project is open.
 */
export function createProjectsHandler(opts: { projectsDir: string; initialProject?: string; repoRoot?: string; onOpen?: (root: string) => void; onCode?: () => void }) {
  const dir = path.resolve(opts.projectsDir);
  fs.mkdirSync(dir, { recursive: true });
  const recentPath = path.join(dir, RECENT_FILE);
  let recent: Recent[] = [];
  try {
    recent = JSON.parse(fs.readFileSync(recentPath, "utf8"));
  } catch {
    recent = [];
  }
  let current: string | null = null;
  let handler: ReturnType<typeof createProjectHandler> | null = null;

  const remember = (root: string) => {
    const pj = readProjectJson(root) ?? {};
    const entry: Recent = { name: pj.name ?? path.basename(root), path: toPosix(root), type: pj.type ?? "3d" };
    recent = [entry, ...recent.filter((r) => r.path !== entry.path)].slice(0, RECENT_MAX);
    fs.writeFileSync(recentPath, JSON.stringify(recent, null, 2));
  };
  const open = (root: string) => {
    current = path.resolve(root);
    opts.onOpen?.(current);
    handler = createProjectHandler(current, { repoRoot: opts.repoRoot, onCode: opts.onCode });
    remember(current);
  };
  if (opts.initialProject && readProjectJson(opts.initialProject)) open(opts.initialProject);

  const freeFolder = (name: string) => {
    const clean = name.replace(/[\\/:*?"<>|]/g, "").trim() || "New Game";
    let candidate = clean;
    for (let n = 2; fs.existsSync(path.join(dir, candidate)); n++) candidate = `${clean} ${n}`;
    return path.join(dir, candidate);
  };

  // Version control (GitHub): /__git/*
  const git = createGitRoutes({ projectsDir: dir, current: () => current, open, freeFolder });

  return async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const url = new URL(req.url ?? "/", "http://x");
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (await git(req, res)) return;
    if (url.pathname.startsWith("/__projects")) {
      try {
        if (url.pathname === "/__projects" && req.method === "GET") {
          // Drop recent entries whose folders were deleted.
          const alive = recent.filter((r) => fs.existsSync(path.join(r.path, "project.json")));
          const projects: Recent[] = fs
            .readdirSync(dir, { withFileTypes: true })
            .filter((e) => e.isDirectory() && !e.name.startsWith("."))
            .map((e) => path.join(dir, e.name))
            .filter((p) => readProjectJson(p))
            .map((p) => {
              const pj = readProjectJson(p)!;
              return { name: pj.name ?? path.basename(p), path: toPosix(p), type: pj.type ?? "3d" };
            });
          // The engine's examples, to copy and open (the originals stay as they are).
          const exDir = path.join(opts.repoRoot ?? REPO_ROOT, "examples");
          const examples = fs.existsSync(exDir)
            ? fs
                .readdirSync(exDir, { withFileTypes: true })
                .filter((e) => e.isDirectory() && readProjectJson(path.join(exDir, e.name)))
                .sort((a, b) => a.name.localeCompare(b.name))
                .map((e) => {
                  const pj = readProjectJson(path.join(exDir, e.name))!;
                  return { id: e.name, name: pj.name ?? e.name, type: pj.type ?? "3d" };
                })
            : [];
          return send(200, { dir: toPosix(dir), current: current && toPosix(current), recent: alive, projects, examples });
        }
        const body = req.method === "POST" ? JSON.parse((await readBody(req)).toString("utf8") || "{}") : {};
        if (url.pathname === "/__projects/create") {
          const type: ProjectType = body.type === "3d" ? "3d" : "2d";
          const name = String(body.name ?? "").trim() || "New Game";
          const root = freeFolder(name);
          for (const [rel, content] of Object.entries(templateFiles(name, type))) {
            fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
            fs.writeFileSync(path.join(root, rel), content);
          }
          open(root);
          return send(200, { path: toPosix(root) });
        }
        if (url.pathname === "/__projects/copy-example") {
          const id = String(body.id ?? "");
          const from = /^[a-z0-9][a-z0-9_-]*$/i.test(id) ? path.join(opts.repoRoot ?? REPO_ROOT, "examples", id) : "";
          const pj = from && readProjectJson(from);
          if (!pj) return send(404, { error: "There's no example with that name." });
          const root = freeFolder(pj.name ?? id);
          fs.cpSync(from, root, { recursive: true, filter: (f) => !/(^|[\\/])(\.DS_Store|node_modules)$/.test(f) });
          open(root);
          return send(200, { path: toPosix(root) });
        }
        if (url.pathname === "/__projects/open") {
          const root = path.resolve(String(body.path ?? ""));
          if (!readProjectJson(root)) return send(400, { error: "That folder isn't a project (no project.json)." });
          open(root);
          return send(200, { path: toPosix(root) });
        }
        if (url.pathname === "/__projects/close") {
          current = null;
          handler = null;
          return send(200, {});
        }
        return send(404, { error: "Unknown route" });
      } catch (e) {
        return send(500, { error: String(e) });
      }
    }
    if (url.pathname.startsWith("/__project/")) {
      if (!handler) return send(409, { error: "No project is open" });
      return handler(req, res, next);
    }
    if (url.pathname === "/__engine/types") {
      return createProjectHandler(dir, { repoRoot: opts.repoRoot })(req, res, next);
    }
    return next();
  };
}

/** Vite plugin: the Project Manager + project routes, and lets Vite serve/compile project scripts. */
export function projectPlugin(opts: { projectsDir: string; initialProject?: string }): Plugin {
  const repo = path.resolve(here, "../..");
  return {
    name: "engine-project",
    config() {
      // Scripts in any project under the projects folder (or the one passed in) can be compiled.
      const allow = [path.resolve(opts.projectsDir), repo];
      if (opts.initialProject) allow.push(path.resolve(opts.initialProject));
      return { server: { fs: { allow } } };
    },
    configureServer(server) {
      // A project can be in any folder: once you open it, its scripts and plugins may be loaded too.
      const allow = server.config.server.fs.allow;
      const onOpen = (root: string) => {
        const p = normalizePath(root);
        if (!allow.includes(p)) allow.push(p);
      };
      // A plugin was swapped for another version: forget its compiled code, or the old one would keep running.
      const onCode = () => {
        for (const env of Object.values(server.environments)) env.moduleGraph.invalidateAll();
      };
      server.middlewares.use(createProjectsHandler({ ...opts, repoRoot: repo, onOpen, onCode }));
    },
  };
}
