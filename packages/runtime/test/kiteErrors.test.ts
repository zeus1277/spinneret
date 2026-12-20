import { describe, it, expect, vi } from "vitest";
import { Node, SceneTree, attachScripts, kiteLocation, registerKiteLines } from "../src/index";

describe("Kite errors point at the Kite line", () => {
  it("kiteLocation reads the stack and maps the generated line back", () => {
    registerKiteLines("scripts/player.kite", [1, 1, 1, 3, 4, 4, 7]);
    const err = new Error("boom");
    err.stack = "TypeError: boom\n    at Player._process (http://localhost:5174/@fs/x/scripts/player.kite?t=1:6:12)\n    at tick (SceneTree.ts:66)";
    expect(kiteLocation(err, "scripts/player.kite")).toEqual({ file: "scripts/player.kite", line: 4 });
    expect(kiteLocation(new Error("no stack info"), "scripts/player.kite")).toBeNull();
    expect(kiteLocation(err, "scripts/other.ts")).toBeNull();
  });

  it("a crashing Kite script's error message names the Kite file and line", async () => {
    class Boom extends Node {
      _process() {
        const e = new Error("oops");
        e.stack = "Error: oops\n    at Boom._process (/p/scripts/boom.kite:4:9)";
        throw e;
      }
    }
    const root = new Node();
    const n = new Node();
    n.name = "Thing";
    n.script = "scripts/boom.kite";
    root.addChild(n);
    await attachScripts(root, async () => ({ default: Boom, __kiteLines: [1, 1, 1, 9] }) as never);
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const tree = new SceneTree(root, { mode: "play" });
    tree.start();
    tree.tick(1 / 60);
    expect(String(err.mock.calls[0][0])).toContain("scripts/boom.kite line 9");
    err.mockRestore();
  });
});
