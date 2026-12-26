import { describe, it, expect, beforeEach, afterEach } from "vitest";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { createServer } from "vite";
import { createProjectsHandler, projectPlugin, writeWhole } from "../vite-plugin-project";
import { templateFiles } from "../src/projects/templates";

let dir: string;
let server: http.Server;
let base: string;

async function start(initial?: string) {
  const handle = createProjectsHandler({ projectsDir: dir, initialProject: initial });
  server = http.createServer((req, res) => handle(req, res, () => res.writeHead(404).end()));
  await new Promise<void>((r) => server.listen(0, r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const post = (route: string, body: unknown) =>
  fetch(`${base}${route}`, { method: "POST", body: JSON.stringify(body) });

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "projects-"));
});
afterEach(() => {
  server?.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("project templates", () => {
  it("2D template has a Node2D root, a Camera2D and pixel display", () => {
    const files = templateFiles("My Game", "2d");
    const pj = JSON.parse(files["project.json"]);
    expect(pj).toMatchObject({ name: "My Game", type: "2d", mainScene: "scenes/main.scene.json" });
    expect(pj.display).toEqual({ width: 320, height: 180, stretch: "pixel" });
    expect(pj.input.jump).toBeDefined();
    const scene = JSON.parse(files["scenes/main.scene.json"]);
    expect(scene.root.type).toBe("Node2D");
    expect(scene.root.children.map((c: { type: string }) => c.type)).toContain("Camera2D");
    expect(files["scripts/.gitkeep"]).toBe("");
    expect(files["assets/.gitkeep"]).toBe("");
  });

  it("3D template has camera, light and floor", () => {
    const files = templateFiles("World", "3d");
    expect(JSON.parse(files["project.json"]).type).toBe("3d");
    const types = JSON.parse(files["scenes/main.scene.json"]).root.children.map((c: { type: string }) => c.type);
    expect(types).toEqual(expect.arrayContaining(["Camera3D", "DirectionalLight3D"]));
  });
});

describe("projects routes", () => {
  it("with no project open, /__project routes answer 409 and the list is empty", async () => {
    await start();
    const list = await (await fetch(`${base}/__projects`)).json();
    expect(list.current).toBeNull();
    expect(list.recent).toEqual([]);
    expect((await fetch(`${base}/__project/files`)).status).toBe(409);
  });

  it("create makes the folder from the template and opens it", async () => {
    await start();
    const r = await post("/__projects/create", { name: "Space Cat", type: "2d" });
    expect(r.status).toBe(200);
    const proj = path.join(dir, "Space Cat");
    expect(fs.existsSync(path.join(proj, "project.json"))).toBe(true);
    const list = await (await fetch(`${base}/__projects`)).json();
    expect(list.current).toBe(proj.split(path.sep).join("/"));
    expect(list.recent[0]).toMatchObject({ name: "Space Cat", type: "2d" });
    const files = await (await fetch(`${base}/__project/files`)).json();
    expect(files).toContain("scenes/main.scene.json");
  });

  it("creating a project whose name exists gets a free folder name", async () => {
    await start();
    await post("/__projects/create", { name: "Game", type: "2d" });
    fs.writeFileSync(path.join(dir, "Game", "marker.txt"), "keep");
    await post("/__projects/create", { name: "Game", type: "3d" });
    expect(fs.readFileSync(path.join(dir, "Game", "marker.txt"), "utf8")).toBe("keep");
    expect(fs.existsSync(path.join(dir, "Game 2", "project.json"))).toBe(true);
  });

  it("open rejects folders without project.json", async () => {
    await start();
    fs.mkdirSync(path.join(dir, "notes"));
    expect((await post("/__projects/open", { path: path.join(dir, "notes") })).status).toBe(400);
  });

  it("recent list is newest first, deduped and capped at 12", async () => {
    await start();
    for (let i = 0; i < 14; i++) await post("/__projects/create", { name: `P${i}`, type: "2d" });
    await post("/__projects/open", { path: path.join(dir, "P3") });
    const { recent } = await (await fetch(`${base}/__projects`)).json();
    expect(recent).toHaveLength(12);
    expect(recent[0].name).toBe("P3");
    expect(new Set(recent.map((r: { path: string }) => r.path)).size).toBe(12);
  });

  it("recent list survives a restart", async () => {
    await start();
    await post("/__projects/create", { name: "Keep", type: "3d" });
    server.close();
    await start();
    const { recent, current } = await (await fetch(`${base}/__projects`)).json();
    expect(current).toBeNull();
    expect(recent[0].name).toBe("Keep");
  });

  it("close returns to no project", async () => {
    await start();
    await post("/__projects/create", { name: "A", type: "2d" });
    await post("/__projects/close", {});
    expect((await (await fetch(`${base}/__projects`)).json()).current).toBeNull();
  });

  it("an initial project (ENGINE_PROJECT) opens directly", async () => {
    const proj = path.join(dir, "Pre");
    fs.mkdirSync(proj);
    fs.writeFileSync(path.join(proj, "project.json"), JSON.stringify({ name: "Pre", mainScene: "scenes/main.scene.json" }));
    await start(proj);
    const list = await (await fetch(`${base}/__projects`)).json();
    expect(list.current).toBe(proj.split(path.sep).join("/"));
    expect(list.recent[0]).toMatchObject({ name: "Pre", type: "3d" });
  });

  it("lists every project in the projects folder, even ones never opened", async () => {
    fs.mkdirSync(path.join(dir, "Old Game"));
    fs.writeFileSync(path.join(dir, "Old Game", "project.json"), JSON.stringify({ name: "Old Game", type: "2d" }));
    fs.mkdirSync(path.join(dir, "random folder"));
    await start();
    const { projects } = await (await fetch(`${base}/__projects`)).json();
    expect(projects).toEqual([{ name: "Old Game", path: path.join(dir, "Old Game").split(path.sep).join("/"), type: "2d" }]);
  });
});

describe("examples on the project screen", () => {
  it("lists the engine's examples and copies one into your projects to open", async () => {
    const repo = fs.mkdtempSync(path.join(os.tmpdir(), "repo-"));
    const ex = path.join(repo, "examples", "wild-isle");
    fs.mkdirSync(path.join(ex, "scenes"), { recursive: true });
    fs.writeFileSync(path.join(ex, "project.json"), JSON.stringify({ name: "Wild Isle", type: "2d", mainScene: "scenes/main.scene.json" }));
    fs.writeFileSync(path.join(ex, "scenes", "main.scene.json"), "{}");
    fs.writeFileSync(path.join(ex, ".DS_Store"), "x");
    const handle = createProjectsHandler({ projectsDir: dir, repoRoot: repo });
    server = http.createServer((req, res) => handle(req, res, () => res.writeHead(404).end()));
    await new Promise<void>((r) => server.listen(0, r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const list = await (await fetch(base + "/__projects")).json();
    expect(list.examples).toEqual([{ id: "wild-isle", name: "Wild Isle", type: "2d" }]);
    const r = await post("/__projects/copy-example", { id: "wild-isle" });
    expect(r.status).toBe(200);
    const copy = (await r.json()).path as string;
    expect(path.basename(copy)).toBe("Wild Isle");
    expect(fs.existsSync(path.join(copy, "scenes", "main.scene.json"))).toBe(true);
    expect(fs.existsSync(path.join(copy, ".DS_Store"))).toBe(false);
    // a second copy gets its own folder; a bad name is refused
    expect(path.basename((await (await post("/__projects/copy-example", { id: "wild-isle" })).json()).path)).not.toBe("Wild Isle");
    expect((await post("/__projects/copy-example", { id: "../x" })).status).toBe(404);
    fs.rmSync(repo, { recursive: true, force: true });
  });
});

describe("projects in any folder", () => {
  it("a project outside the Game Projects folder can load its scripts and plugins once it's opened (and not before)", async () => {
    const far = fs.mkdtempSync(path.join(os.tmpdir(), "Desk top "));
    fs.writeFileSync(path.join(far, "project.json"), JSON.stringify({ name: "Far" }));
    fs.mkdirSync(path.join(far, "scripts"));
    fs.writeFileSync(path.join(far, "scripts/A.ts"), "export const hello: number = 42;");
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "root-"));
    const vite = await createServer({ root, configFile: false, logLevel: "silent", server: { port: 0, host: "127.0.0.1" }, plugins: [projectPlugin({ projectsDir: dir })] });
    try {
      await vite.listen();
      const at = `http://127.0.0.1:${(vite.httpServer!.address() as AddressInfo).port}`;
      const script = `${at}/@fs${far.startsWith("/") ? "" : "/"}${encodeURI(far.split(path.sep).join("/"))}/scripts/A.ts`;
      expect((await fetch(script)).status).toBe(403);
      expect((await fetch(`${at}/__projects/open`, { method: "POST", body: JSON.stringify({ path: far }) })).status).toBe(200);
      const r = await fetch(script);
      expect(r.status).toBe(200);
      expect(await r.text()).toContain("42");
      // after a plugin update, its new code is what runs (not a copy kept from before)
      const official = path.resolve(__dirname, "../../../plugins/loom/plugin.json");
      fs.mkdirSync(path.join(far, "plugins/loom"), { recursive: true });
      fs.copyFileSync(official, path.join(far, "plugins/loom/plugin.json"));
      fs.writeFileSync(path.join(far, "plugins/loom/uv.ts"), "export const old = true;");
      const plugin = script.replace("scripts/A.ts", "plugins/loom/uv.ts");
      expect(await (await fetch(plugin)).text()).toContain("old");
      expect((await fetch(`${at}/__project/plugins/update`, { method: "POST", body: JSON.stringify({ id: "loom" }) })).status).toBe(200);
      expect(await (await fetch(plugin)).text()).toContain("smartUnwrap");
    } finally {
      await vite.close();
      fs.rmSync(far, { recursive: true, force: true });
      fs.rmSync(root, { recursive: true, force: true });
    }
  }, 30000);
});

describe("saving files", () => {
  it("is all or nothing: a save that fails leaves the old file whole and nothing lying around", () => {
    const f = path.join(dir, "model.loom");
    writeWhole(f, "one");
    writeWhole(f, "two");
    expect(fs.readFileSync(f, "utf8")).toBe("two");
    expect(() => writeWhole(f, { not: "text" } as never)).toThrow();
    expect(fs.readFileSync(f, "utf8")).toBe("two");
    expect(fs.readdirSync(dir)).toEqual(["model.loom"]);
  });
});
