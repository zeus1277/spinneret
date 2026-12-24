import { beforeEach, describe, expect, it } from "vitest";
import { SaveData } from "@engine/runtime";
import { CURRENT_WORLD, VOXEL_WORLD_SETTINGS, Worlds, cleanSettings, randomSeed, settingText, worldDataKey } from "./worlds";

describe("saved worlds", () => {
  beforeEach(() => {
    SaveData.remove(Worlds.key);
    SaveData.remove(CURRENT_WORLD);
  });

  it("makes, lists (last played first), renames, plays and deletes worlds", () => {
    const a = Worlds.create("Home", "123", { mode: "survival" }, 1000);
    const b = Worlds.create("", "", {}, 2000);
    expect(b.name).toBe("New World");
    expect(b.seed).toMatch(/^-?\d+$/); // a random seed
    expect(Worlds.create("Home", "x", {}, 3000).name).toBe("Home (2)");
    expect(Worlds.list().map((w) => w.name)).toEqual(["Home (2)", "New World", "Home"]);
    Worlds.play(a.id, 5000);
    expect(Worlds.list()[0].id).toBe(a.id);
    expect(SaveData.get<{ id: string }>(CURRENT_WORLD, { id: "" }).id).toBe(a.id);
    Worlds.rename(a.id, "  Castle ");
    expect(Worlds.get(a.id)!.name).toBe("Castle");
    Worlds.rename(a.id, "   "); // a blank name is ignored
    expect(Worlds.get(a.id)!.name).toBe("Castle");
    SaveData.set(worldDataKey(a.id), { world: 1 });
    Worlds.remove(a.id);
    expect(Worlds.get(a.id)).toBeNull();
    expect(SaveData.has(worldDataKey(a.id))).toBe(false); // its save is gone too
    expect(SaveData.has(CURRENT_WORLD)).toBe(false);
  });

  it("random seeds are whole numbers and differ", () => {
    expect(randomSeed(() => 0)).toBe("-2147483648");
    expect(randomSeed(() => 0.5)).toBe("0");
    expect(randomSeed()).not.toBe(randomSeed());
  });

  it("checks settings against their ranges and says them in words", () => {
    const s = cleanSettings(VOXEL_WORLD_SETTINGS, { mode: "creative", type: "moon", caves: 9, trees: -1 });
    expect(s).toMatchObject({ mode: "creative", type: "standard", caves: 2, trees: 0, ores: 1, structures: 1, biomeSize: 1 });
    const caves = VOXEL_WORLD_SETTINGS.find((x) => x.id === "caves")!;
    expect([0, 1, 1.5].map((v) => settingText(caves, v))).toEqual(["None", "Normal", "1.5×"]);
    const size = VOXEL_WORLD_SETTINGS.find((x) => x.id === "biomeSize")!;
    expect([0.5, 1, 2].map((v) => settingText(size, v))).toEqual(["Small (0.5×)", "Normal", "Large (2×)"]);
    expect(settingText(VOXEL_WORLD_SETTINGS[0], "creative")).toBe("Creative");
  });
});

import { MainMenu } from "./main";

describe("MainMenu", () => {
  beforeEach(() => SaveData.remove(Worlds.key));
  it("creates a world from its settings, plays it, and takes settings of your own", () => {
    const m = new MainMenu();
    m.gameScene = ""; // just the signal here
    const played: string[] = [];
    m.play.connect((w) => played.push(w.name));
    expect(m.worldSettingList.map((s) => s.id)).toEqual(["mode", "type", "structures", "biomeSize", "caves", "ores", "trees"]);
    m.addSetting({ id: "daylight", label: "Day length", group: "World", kind: "slider", min: 5, max: 40, default: 20 });
    expect(m.worldSettingList.at(-1)!.id).toBe("daylight");
    const w = m.createWorld("Valley", "", { mode: "creative", caves: 0.5 });
    expect(played).toEqual(["Valley"]);
    expect(w.settings).toMatchObject({ mode: "creative", caves: 0.5, type: "standard", daylight: 20 });
    expect(m.worlds.map((x) => x.name)).toEqual(["Valley"]);
    expect(SaveData.get<{ id: string }>("current_world", { id: "" }).id).toBe(w.id);
    m.worldSettings = "none";
    // an older single save becomes a world (only when there are none yet)
    SaveData.remove(Worlds.key);
    SaveData.set("old_save", { player: 1 });
    m.title = "Valley";
    m.importSave = "old_save";
    m.importSeed = "old seed";
    const old = m.importOldSave()!;
    expect(old).toMatchObject({ name: "Valley", seed: "old seed" });
    expect(SaveData.get(worldDataKey(old.id), null)).toEqual({ player: 1 });
    expect(SaveData.has("old_save")).toBe(false);
    expect(m.importOldSave()).toBeNull();
    expect(m.worldSettingList.map((s) => s.id)).toEqual(["daylight"]);
  });
});

import { Node as BaseNode } from "@engine/runtime";
import { LoadingScreen } from "./main";

describe("LoadingScreen", () => {
  it("stays up until the world is loaded (and its least time has passed), then fades away and says so", () => {
    const root = new BaseNode();
    const world = Object.assign(new BaseNode(), { isLoaded: false, loadProgress: { stage: "Building terrain", done: 3, total: 10, fraction: 0.27 } });
    world.name = "World";
    const screen = new LoadingScreen();
    root.addChild(world);
    root.addChild(screen);
    let done = 0;
    screen.finished.connect(() => done++);
    const step = (t: number) => (screen as unknown as { _engineProcess(d: number): void })._engineProcess(t);
    step(2);
    expect(screen.isOpen).toBe(true);
    world.isLoaded = true;
    step(0.2);
    expect(screen.isOpen).toBe(true); // fading
    step(0.3);
    expect(screen.isOpen).toBe(false);
    expect(done).toBe(1);
    screen.open();
    expect(screen.isOpen).toBe(true);
  });
});
