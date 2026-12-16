import { describe, it, expect, beforeAll, afterAll } from "vitest";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { createProjectHandler } from "../vite-plugin-project";

let dir: string;
let server: http.Server;
let base: string;

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "proj-"));
  fs.mkdirSync(path.join(dir, "scenes"));
  fs.mkdirSync(path.join(dir, "scripts"));
  fs.writeFileSync(path.join(dir, "project.json"), JSON.stringify({ name: "Test", mainScene: "scenes/main.scene.json" }));
  fs.writeFileSync(path.join(dir, "scenes", "main.scene.json"), "{}");
  fs.writeFileSync(path.join(dir, "scripts", "Spin.ts"), "export default 1");
  fs.writeFileSync(path.join(os.tmpdir(), "secret.txt"), "nope");
  const handle = createProjectHandler(dir);
  server = http.createServer((req, res) => handle(req, res, () => res.writeHead(404).end()));
  await new Promise<void>((r) => server.listen(0, r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("project dev-server routes", () => {
  it("lists files", async () => {
    const files = await (await fetch(`${base}/__project/files`)).json();
    expect(files.sort()).toEqual(["project.json", "scenes/main.scene.json", "scripts/Spin.ts"]);
  });

  it("reads and writes a file", async () => {
    const put = await fetch(`${base}/__project/file?path=scenes/other.scene.json`, { method: "PUT", body: '{"a":1}' });
    expect(put.status).toBe(200);
    const got = await fetch(`${base}/__project/file?path=scenes/other.scene.json`);
    expect(await got.text()).toBe('{"a":1}');
  });

  it("creates missing folders on write", async () => {
    const put = await fetch(`${base}/__project/file?path=new/deep/x.txt`, { method: "PUT", body: "hi" });
    expect(put.status).toBe(200);
    expect(fs.readFileSync(path.join(dir, "new/deep/x.txt"), "utf8")).toBe("hi");
  });

  it("rejects ../ path traversal with 403", async () => {
    const r = await fetch(`${base}/__project/file?path=../secret.txt`);
    expect(r.status).toBe(403);
    const w = await fetch(`${base}/__project/file?path=..%2Fsecret.txt`, { method: "PUT", body: "x" });
    expect(w.status).toBe(403);
    expect(fs.readFileSync(path.join(os.tmpdir(), "secret.txt"), "utf8")).toBe("nope");
  });

  it("missing file is 404", async () => {
    expect((await fetch(`${base}/__project/file?path=nope.txt`)).status).toBe(404);
  });

  it("info returns root and project.json", async () => {
    const info = await (await fetch(`${base}/__project/info`)).json();
    expect(info.root).toBe(dir.split(path.sep).join("/"));
    expect(info.project).toEqual({ name: "Test", mainScene: "scenes/main.scene.json" });
  });
});

describe("binary files and uploads", () => {
  it("raw returns exact bytes", async () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 255, 10]);
    const put = await fetch(`${base}/__project/file?path=assets/blob.bin`, { method: "PUT", body: bytes });
    expect(put.status).toBe(200);
    const r = await fetch(`${base}/__project/raw?path=assets/blob.bin`);
    expect(r.status).toBe(200);
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(bytes);
    // Edited files (tilesets, sprites) must never come back stale from the browser cache.
    expect(r.headers.get("cache-control")).toBe("no-store");
  });

  it("raw sets a model content type and blocks traversal", async () => {
    await fetch(`${base}/__project/file?path=assets/m.glb`, { method: "PUT", body: new Uint8Array([1]) });
    const r = await fetch(`${base}/__project/raw?path=assets/m.glb`);
    expect(r.headers.get("content-type")).toBe("model/gltf-binary");
    expect((await fetch(`${base}/__project/raw?path=../secret.txt`)).status).toBe(403);
  });

  it("upload avoids overwriting", async () => {
    const up = (body: string) =>
      fetch(`${base}/__project/upload?dir=assets&name=tree.glb`, { method: "POST", body }).then((r) => r.json());
    expect(await up("one")).toEqual({ path: "assets/tree.glb" });
    expect(await up("two")).toEqual({ path: "assets/tree-2.glb" });
    expect(fs.readFileSync(path.join(dir, "assets/tree.glb"), "utf8")).toBe("one");
    expect(fs.readFileSync(path.join(dir, "assets/tree-2.glb"), "utf8")).toBe("two");
  });

  it("upload rejects names that escape the folder", async () => {
    const r = await fetch(`${base}/__project/upload?dir=assets&name=..%2F..%2Fevil.txt`, { method: "POST", body: "x" });
    const j = await r.json();
    expect(j.path).toBe("assets/evil.txt");
    const bad = await fetch(`${base}/__project/upload?dir=..&name=x.txt`, { method: "POST", body: "x" });
    expect(bad.status).toBe(403);
  });
});

describe("engine types for autocomplete", () => {
  it("types route includes engine index and three's index.d.ts", async () => {
    const r = await fetch(`${base}/__engine/types`);
    expect(r.status).toBe(200);
    const { files } = (await r.json()) as { files: Record<string, string> };
    expect(files["file:///node_modules/@engine/runtime/src/index.ts"]).toContain("Node3D");
    expect(files["file:///node_modules/@engine/runtime/package.json"]).toContain('"@engine/runtime"');
    expect(files["file:///node_modules/@types/three/index.d.ts"]).toBeDefined();
    expect(files["file:///node_modules/@types/three/package.json"]).toBeDefined();
  });

  it("types route only serves .ts / .d.ts / package.json", async () => {
    const { files } = (await (await fetch(`${base}/__engine/types`)).json()) as { files: Record<string, string> };
    for (const key of Object.keys(files)) expect(key).toMatch(/(\.ts|package\.json)$/);
  });
});
