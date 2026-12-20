import { describe, it, expect, vi } from "vitest";
import { Node, SceneTree, attachScripts, silkLocation, registerSilkLines } from "../src/index";

describe("Silk errors point at the Silk line", () => {
  it("silkLocation reads the stack and maps the generated line back", () => {
    registerSilkLines("scripts/player.silk", [1, 1, 1, 3, 4, 4, 7]);
    const err = new Error("boom");
    err.stack = "TypeError: boom\n    at Player._process (http://localhost:5174/@fs/x/scripts/player.silk?t=1:6:12)\n    at tick (SceneTree.ts:66)";
    expect(silkLocation(err, "scripts/player.silk")).toEqual({ file: "scripts/player.silk", line: 4 });
    expect(silkLocation(new Error("no stack info"), "scripts/player.silk")).toBeNull();
    expect(silkLocation(err, "scripts/other.ts")).toBeNull();
  });

  it("a crashing Silk script's error message names the Silk file and line", async () => {
    class Boom extends Node {
      _process() {
        const e = new Error("oops");
        e.stack = "Error: oops\n    at Boom._process (/p/scripts/boom.silk:4:9)";
        throw e;
      }
    }
    const root = new Node();
    const n = new Node();
    n.name = "Thing";
    n.script = "scripts/boom.silk";
    root.addChild(n);
    await attachScripts(root, async () => ({ default: Boom, __silkLines: [1, 1, 1, 9] }) as never);
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const tree = new SceneTree(root, { mode: "play" });
    tree.start();
    tree.tick(1 / 60);
    expect(String(err.mock.calls[0][0])).toContain("scripts/boom.silk line 9");
    err.mockRestore();
  });
});
