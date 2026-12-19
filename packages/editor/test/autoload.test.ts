import { describe, it, expect } from "vitest";
import { addAutoload, removeAutoload, moveAutoload, renameAutoload, autoloadNameFor } from "../src/state/autoload";

describe("autoload list", () => {
  it("suggests a name from the file", () => {
    expect(autoloadNameFor("scripts/Global.ts")).toBe("Global");
    expect(autoloadNameFor("scenes/music player.scene.json")).toBe("MusicPlayer");
  });

  it("adds with a valid, unique name; ignores bad ones", () => {
    let list = addAutoload([], "Global", "scripts/Global.ts");
    expect(list).toEqual([{ name: "Global", path: "scripts/Global.ts" }]);
    expect(addAutoload(list, "Global", "scripts/Other.ts")).toBe(list);
    expect(addAutoload(list, "2bad", "scripts/Other.ts")).toBe(list);
    expect(addAutoload(list, "has space", "scripts/Other.ts")).toBe(list);
    expect(addAutoload(list, "root", "scripts/Other.ts")).toBe(list);
    list = addAutoload(list, "Music", "scenes/music.scene.json");
    expect(list.map((a) => a.name)).toEqual(["Global", "Music"]);
  });

  it("renames, reorders and removes", () => {
    let list = addAutoload(addAutoload([], "A", "scripts/A.ts"), "B", "scripts/B.ts");
    expect(renameAutoload(list, 0, "B")).toBe(list);
    list = renameAutoload(list, 0, "Alpha");
    expect(list[0].name).toBe("Alpha");
    list = moveAutoload(list, 1, -1);
    expect(list.map((a) => a.name)).toEqual(["B", "Alpha"]);
    expect(moveAutoload(list, 0, -1)).toBe(list);
    expect(removeAutoload(list, 0).map((a) => a.name)).toEqual(["Alpha"]);
  });
});
