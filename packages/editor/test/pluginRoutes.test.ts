import { describe, it, expect, beforeAll, afterAll } from "vitest";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { createProjectHandler } from "../vite-plugin-project";

let dir: string, repo: string, server: http.Server, base: string;
const write = (p: string, s: string) => {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, s);
};

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "plug-proj-"));
  repo = fs.mkdtempSync(path.join(os.tmpdir(), "plug-repo-"));
  write(path.join(dir, "project.json"), JSON.stringify({ name: "T", plugins: ["mine"] }));
  write(path.join(dir, "plugins/mine/plugin.json"), JSON.stringify({ id: "mine", name: "Mine", version: "1.0.0" }));
  write(path.join(dir, "plugins/off/plugin.json"), JSON.stringify({ id: "off", name: "Off", version: "1.0.0" }));
  write(path.join(dir, "plugins/junk/plugin.json"), "{ not json");
  write(path.join(repo, "plugins/block-world/plugin.json"), JSON.stringify({ id: "block-world", name: "Block World", version: "0.1.0", main: "main.ts" }));
  write(path.join(repo, "plugins/block-world/main.ts"), "export default {}");
  write(path.join(repo, "plugins/block-world/help/blocks.md"), "# Blocks");
  const handle = createProjectHandler(dir, { repoRoot: repo });
  server = http.createServer((req, res) => handle(req, res, () => res.writeHead(404).end()));
  await new Promise<void>((r) => server.listen(0, r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(repo, { recursive: true, force: true });
});

describe("plugin routes", () => {
  it("lists the project's plugins (on or off) and the official library", async () => {
    const r = await (await fetch(`${base}/__project/plugins`)).json();
    expect(r.installed.map((p: { id: string; enabled: boolean }) => [p.id, p.enabled])).toEqual([
      ["mine", true],
      ["off", false],
    ]);
    expect(r.problems).toEqual([expect.stringContaining("junk")]);
    expect(r.library.map((p: { id: string }) => p.id)).toEqual(["block-world"]);
  });

  it("adds an official plugin by copying it into the project, once", async () => {
    const add = await fetch(`${base}/__project/plugins/add`, { method: "POST", body: JSON.stringify({ id: "block-world" }) });
    expect(add.status).toBe(200);
    expect(fs.readFileSync(path.join(dir, "plugins/block-world/main.ts"), "utf8")).toBe("export default {}");
    expect(fs.existsSync(path.join(dir, "plugins/block-world/help/blocks.md"))).toBe(true);
    const again = await fetch(`${base}/__project/plugins/add`, { method: "POST", body: JSON.stringify({ id: "block-world" }) });
    expect(again.status).toBe(409);
    const bad = await fetch(`${base}/__project/plugins/add`, { method: "POST", body: JSON.stringify({ id: "../../etc" }) });
    expect(bad.status).toBe(404);
  });
  it("updates a plugin to the official version and keeps the project's old copy", async () => {
    const post = (what: string, id: string) => fetch(`${base}/__project/plugins/${what}`, { method: "POST", body: JSON.stringify({ id }) });
    expect((await post("update", "junk")).status).toBe(404); // not an official one
    const file = path.join(dir, "plugins/block-world/main.ts");
    const official = fs.readFileSync(file, "utf8");
    fs.writeFileSync(file, "// mine");
    for (let i = 0; i < 2; i++) {
      const r = await post("update", "block-world");
      expect(r.status).toBe(200);
      const { backup } = (await r.json()) as { backup: string };
      expect(fs.readFileSync(path.join(dir, backup, "main.ts"), "utf8")).toBe(i ? official : "// mine");
      expect(fs.readFileSync(file, "utf8")).toBe(official);
    }
    expect((await post("update", "../../etc")).status).toBe(404);
  });
});
