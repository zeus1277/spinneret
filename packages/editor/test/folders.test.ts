import { describe, it, expect, beforeAll, afterAll } from "vitest";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { createProjectHandler } from "../vite-plugin-project";
import { buildTree } from "../src/files/tree";
import { rewriteRefs } from "../src/files/refs";

describe("buildTree", () => {
  it("nests files under folders, folders first, both alphabetical", () => {
    const tree = buildTree(["project.json", "scenes/main.scene.json", "assets/b.png", "assets/a.png", "assets/chars/hero.png"], ["empty"]);
    expect(tree.children!.map((c) => c.name)).toEqual(["assets", "empty", "scenes", "project.json"]);
    const assets = tree.children![0];
    expect(assets.kind).toBe("dir");
    expect(assets.path).toBe("assets");
    expect(assets.children!.map((c) => c.name)).toEqual(["chars", "a.png", "b.png"]);
    expect(assets.children![0].children![0].path).toBe("assets/chars/hero.png");
  });
});

describe("rewriteRefs", () => {
  it("rewrites exact paths and paths inside a moved folder, nothing else", () => {
    const text = JSON.stringify({
      a: "assets/hero.png",
      b: "assets/hero.png.bak",
      c: "assets/heroes/x.png",
      d: "old/assets/hero.png",
      e: ["assets/hero.png"],
    });
    const out = JSON.parse(rewriteRefs(text, "assets/hero.png", "art/hero.png"));
    expect(out).toEqual({
      a: "art/hero.png",
      b: "assets/hero.png.bak",
      c: "assets/heroes/x.png",
      d: "old/assets/hero.png",
      e: ["art/hero.png"],
    });
    const folder = JSON.parse(rewriteRefs(text, "assets", "art"));
    expect(folder.a).toBe("art/hero.png");
    expect(folder.c).toBe("art/heroes/x.png");
    expect(folder.d).toBe("old/assets/hero.png");
  });

  it("leaves text that isn't JSON alone", () => {
    expect(rewriteRefs("not json", "a", "b")).toBe("not json");
  });
});

let dir: string;
let server: http.Server;
let base: string;
const post = (route: string, body: unknown) => fetch(`${base}${route}`, { method: "POST", body: JSON.stringify(body) });

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "folders-"));
  fs.mkdirSync(path.join(dir, "assets"));
  fs.mkdirSync(path.join(dir, "scenes"));
  fs.writeFileSync(path.join(dir, "assets/hero.png"), "PNG");
  fs.writeFileSync(path.join(dir, "assets/tree.png"), "PNG");
  fs.writeFileSync(
    path.join(dir, "scenes/main.scene.json"),
    JSON.stringify({ version: 1, root: { type: "Sprite2D", name: "Hero", props: { texture: "assets/hero.png" }, children: [] } }),
  );
  fs.writeFileSync(path.join(dir, "project.json"), JSON.stringify({ name: "T", mainScene: "scenes/main.scene.json" }));
  const handle = createProjectHandler(dir);
  server = http.createServer((req, res) => handle(req, res, () => res.writeHead(404).end()));
  await new Promise<void>((r) => server.listen(0, r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("folder routes", () => {
  it("tree lists files and folders, including empty ones", async () => {
    fs.mkdirSync(path.join(dir, "music"));
    const tree = await (await fetch(`${base}/__project/tree`)).json();
    expect(tree.dirs).toEqual(expect.arrayContaining(["assets", "scenes", "music"]));
    expect(tree.files).toContain("assets/hero.png");
  });

  it("mkdir creates a folder, refuses one that exists or escapes", async () => {
    expect((await post("/__project/mkdir", { path: "art/characters" })).status).toBe(200);
    expect(fs.statSync(path.join(dir, "art/characters")).isDirectory()).toBe(true);
    expect((await post("/__project/mkdir", { path: "art" })).status).toBe(409);
    expect((await post("/__project/mkdir", { path: "../evil" })).status).toBe(403);
  });

  it("moving a file updates the scenes that use it", async () => {
    const r = await post("/__project/move", { from: "assets/hero.png", to: "art/characters/hero.png" });
    expect(r.status).toBe(200);
    expect(fs.existsSync(path.join(dir, "art/characters/hero.png"))).toBe(true);
    const scene = JSON.parse(fs.readFileSync(path.join(dir, "scenes/main.scene.json"), "utf8"));
    expect(scene.root.props.texture).toBe("art/characters/hero.png");
  });

  it("moving a folder moves everything inside and updates references", async () => {
    const r = await post("/__project/move", { from: "art", to: "graphics" });
    expect(r.status).toBe(200);
    const scene = JSON.parse(fs.readFileSync(path.join(dir, "scenes/main.scene.json"), "utf8"));
    expect(scene.root.props.texture).toBe("graphics/characters/hero.png");
  });

  it("refuses to overwrite, to move a folder into itself, or to leave the project", async () => {
    expect((await post("/__project/move", { from: "assets/tree.png", to: "graphics/characters/hero.png" })).status).toBe(409);
    expect((await post("/__project/move", { from: "graphics", to: "graphics/characters/graphics" })).status).toBe(400);
    expect((await post("/__project/move", { from: "assets/tree.png", to: "../tree.png" })).status).toBe(403);
    expect((await post("/__project/move", { from: "nope.png", to: "x.png" })).status).toBe(404);
  });

  it("moving the main scene updates project.json", async () => {
    expect((await post("/__project/move", { from: "scenes/main.scene.json", to: "scenes/level1.scene.json" })).status).toBe(200);
    expect(JSON.parse(fs.readFileSync(path.join(dir, "project.json"), "utf8")).mainScene).toBe("scenes/level1.scene.json");
  });
});
