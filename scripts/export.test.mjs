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
    expect(html).toContain("<title>Spinning Cube</title>");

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

  it("fails clearly when the project has no project.json", async () => {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), "empty-"));
    await expect(exportProject(empty, path.join(empty, "out"))).rejects.toThrow("project.json");
  });
});
