import fs from "node:fs";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";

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

/** Resolve a project-relative path, or null if it would escape the project folder. */
function safeResolve(root: string, rel: string | null): string | null {
  if (!rel) return null;
  const full = path.resolve(root, rel);
  return full.startsWith(root + path.sep) ? full : null;
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = "";
    req.setEncoding("utf8");
    req.on("data", (c) => (data += c));
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

/** HTTP routes that let the editor read and write files inside the project folder (and nowhere else). */
export function createProjectHandler(projectRoot: string) {
  const root = path.resolve(projectRoot);
  return async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const url = new URL(req.url ?? "/", "http://x");
    if (!url.pathname.startsWith("/__project/")) return next();
    const send = (status: number, body: string, type = "text/plain") => {
      res.writeHead(status, { "Content-Type": type });
      res.end(body);
    };
    try {
      if (url.pathname === "/__project/info") {
        const pj = path.join(root, "project.json");
        const project = fs.existsSync(pj) ? JSON.parse(fs.readFileSync(pj, "utf8")) : null;
        return send(200, JSON.stringify({ root: root.split(path.sep).join("/"), project }), "application/json");
      }
      if (url.pathname === "/__project/files") {
        return send(200, JSON.stringify(listFiles(root)), "application/json");
      }
      if (url.pathname === "/__project/file") {
        const full = safeResolve(root, url.searchParams.get("path"));
        if (!full) return send(403, "Path is outside the project");
        if (req.method === "PUT") {
          const body = await readBody(req);
          fs.mkdirSync(path.dirname(full), { recursive: true });
          fs.writeFileSync(full, body);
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

/** Vite plugin: mounts the project routes and lets Vite serve/compile the project's scripts. */
export function projectPlugin(projectRoot: string): Plugin {
  const root = path.resolve(projectRoot);
  return {
    name: "engine-project",
    config() {
      return { server: { fs: { allow: [root, path.resolve(__dirname, "../..")] } } };
    },
    configureServer(server) {
      server.middlewares.use(createProjectHandler(root));
    },
  };
}
