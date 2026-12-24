import { describe, expect, it, afterEach } from "vitest";
import { ProjectFiles } from "../src/ProjectFiles";

afterEach(() => ProjectFiles.setBackend(null));

describe("ProjectFiles", () => {
  it("can't write when the game isn't played from the editor", async () => {
    expect(ProjectFiles.canWrite).toBe(false);
    expect(await ProjectFiles.readText("a.json")).toBeNull();
    await expect(ProjectFiles.writeText("a.json", "{}")).rejects.toThrow(/played from the editor/);
  });
  it("reads and writes through the editor, and only inside the project", async () => {
    const files = new Map<string, string>();
    ProjectFiles.setBackend({ readText: async (p) => files.get(p) ?? null, writeText: async (p, t) => void files.set(p, t) });
    expect(ProjectFiles.canWrite).toBe(true);
    await ProjectFiles.writeText("/levels\\\\one.json", "[1]");
    expect([...files.keys()]).toEqual(["levels/one.json"]);
    expect(await ProjectFiles.readText("levels/one.json")).toBe("[1]");
    await expect(ProjectFiles.writeText("../outside.txt", "no")).rejects.toThrow(/inside the project/);
  });
});
