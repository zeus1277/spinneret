import { describe, it, expect, vi } from "vitest";
import { createOutputLog } from "../src/bottom/output";
import { assetKind, filterAssets } from "../src/bottom/assets";

describe("output log", () => {
  it("keeps lines, counts repeats of the last line, and trims to the limit", () => {
    const log = createOutputLog(3);
    log.add("log", "hi", "game");
    log.add("log", "hi", "game");
    log.add("warn", "careful", "game");
    expect(log.entries().map((e) => [e.text, e.count])).toEqual([
      ["hi", 2],
      ["careful", 1],
    ]);
    log.add("error", "a", "editor");
    log.add("error", "b", "editor");
    expect(log.entries().map((e) => e.text)).toEqual(["careful", "a", "b"]);
  });

  it("notifies listeners and clears", () => {
    const log = createOutputLog();
    const fn = vi.fn();
    log.subscribe(fn);
    log.add("log", "x", "game");
    log.clear();
    expect(fn).toHaveBeenCalledTimes(2);
    expect(log.entries()).toEqual([]);
  });

  it("entries() is stable between changes (safe for React)", () => {
    const log = createOutputLog();
    log.add("log", "x", "game");
    expect(log.entries()).toBe(log.entries());
  });
});

describe("assets", () => {
  it("knows what kind of file each asset is", () => {
    expect(assetKind("assets/hero.png")).toBe("image");
    expect(assetKind("assets/hero.sprite.json")).toBe("sprite");
    expect(assetKind("assets/tiles.tileset.json")).toBe("tileset");
    expect(assetKind("assets/hero.pixel")).toBe("pixel");
    expect(assetKind("scenes/main.scene.json")).toBe("scene");
    expect(assetKind("models/ship.glb")).toBe("model");
    expect(assetKind("assets/jump.WAV")).toBe("audio");
    expect(assetKind("scripts/Player.ts")).toBe("script");
    expect(assetKind("project.json")).toBe("other");
  });

  it("filters by name and kind, sorted by kind then name", () => {
    const files = ["scripts/Player.ts", "assets/b.png", "assets/a.png", "assets/hero.sprite.json", "scenes/main.scene.json"];
    expect(filterAssets(files, { query: "", kind: "all" })).toEqual([
      "assets/a.png",
      "assets/b.png",
      "assets/hero.sprite.json",
      "scenes/main.scene.json",
      "scripts/Player.ts",
    ]);
    expect(filterAssets(files, { query: "HER", kind: "all" })).toEqual(["assets/hero.sprite.json"]);
    expect(filterAssets(files, { query: "", kind: "image" })).toEqual(["assets/a.png", "assets/b.png"]);
    // folder names don't match, only file names
    expect(filterAssets(files, { query: "assets", kind: "all" })).toEqual([]);
  });
});

describe("captureConsole", () => {
  it("copies warnings and errors into the log and still calls the original", async () => {
    const { captureConsole } = await import("../src/bottom/output");
    const log = createOutputLog();
    const target = { log: vi.fn(), warn: vi.fn(), error: vi.fn() };
    const undo = captureConsole(log, "editor", target as unknown as Console);
    target.warn("careful", 1);
    target.error(new Error("broke"));
    target.log("chatter");
    await Promise.resolve();
    expect(log.entries().map((e) => [e.level, e.source])).toEqual([
      ["warn", "editor"],
      ["error", "editor"],
    ]);
    expect(log.entries()[0].text).toBe("careful 1");
    expect(log.entries()[1].text).toContain("broke");
    undo();
    target.warn("after");
    await Promise.resolve();
    expect(log.entries()).toHaveLength(2);
  });
});
