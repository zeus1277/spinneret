import { describe, it, expect } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { exportProject } from "./export.mjs";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("export", () => {
  it("exports the spinning cube as a static site", async () => {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), "export-"));
    await exportProject(path.join(repo, "examples/spinning-cube"), out);

    const html = fs.readFileSync(path.join(out, "index.html"), "utf8");
    expect(html).toContain("<canvas");
    expect(html).toContain("<title>Crate Push</title>");

    const js = fs
      .readdirSync(path.join(out, "engine"))
      .filter((f) => f.endsWith(".js"))
      .map((f) => fs.readFileSync(path.join(out, "engine", f), "utf8"))
      .join("\n");
    expect(js).toContain("scripts/Spin.ts");
    expect(js).toContain("rotation.y");

    const scene = JSON.parse(fs.readFileSync(path.join(out, "scenes/main.scene.json"), "utf8"));
    expect(scene.version).toBe(1);
    // Relative asset paths so the game works from any folder or URL.
    expect(html).not.toMatch(/src="\/engine/);
    fs.rmSync(out, { recursive: true, force: true });
  }, 60000);

  it("exports a project from any folder, with an editor plugin on and scripts that use three.js", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "my games "));
    const put = (f, text) => (fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }), fs.writeFileSync(path.join(dir, f), text));
    put("project.json", JSON.stringify({ name: "Far", mainScene: "scenes/main.scene.json", plugins: ["loom", "mine"] }));
    put("scenes/main.scene.json", JSON.stringify({ version: 1, root: { type: "Node3D", name: "Main", props: {}, children: [] } }));
    put("scripts/Spin.ts", `import { Node3D } from "@engine/runtime"; import * as THREE from "three"; import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";\nexport default class Spin extends Node3D { v = new THREE.Vector3(1234567, 0, 0); l = GLTFLoader; }`);
    fs.cpSync(path.join(repo, "plugins/loom"), path.join(dir, "plugins/loom"), { recursive: true, filter: (f) => !f.endsWith(".test.ts") });
    put("plugins/mine/plugin.json", JSON.stringify({ id: "mine", name: "Mine", version: "1.0.0", main: "main.ts", editor: "tool.ts" }));
    put("plugins/mine/main.ts", `import { shared } from "./shared";\nexport const nodes = []; export const start = () => console.log(shared);`);
    put("plugins/mine/shared.ts", `export const shared = "used-by-the-game";`);
    put("plugins/mine/tool.ts", `import { shared } from "./shared";\nexport default { menuItems: [{ label: "only-in-the-editor" + shared }] };`);
    const out = path.join(dir, "out");
    await exportProject(dir, out);
    const js = fs.readdirSync(path.join(out, "engine")).filter((f) => f.endsWith(".js")).map((f) => fs.readFileSync(path.join(out, "engine", f), "utf8")).join("\n");
    expect(js).toContain("1234567");
    expect(js).toContain("used-by-the-game");
    expect(js).not.toContain("only-in-the-editor");
    expect(js).not.toContain("isn't a Loom model");
    fs.rmSync(dir, { recursive: true, force: true });
  }, 60000);

  it("fails clearly when the project has no project.json", async () => {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), "empty-"));
    await expect(exportProject(empty, path.join(empty, "out"))).rejects.toThrow("project.json");
  });
});
