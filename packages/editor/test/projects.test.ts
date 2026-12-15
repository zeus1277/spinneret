import { describe, it, expect, beforeEach, afterEach } from "vitest";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { createProjectsHandler } from "../vite-plugin-project";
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
