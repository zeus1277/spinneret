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
