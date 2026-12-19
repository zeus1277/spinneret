import { describe, it, expect, afterEach } from "vitest";
import { SaveData } from "../src/index";

class FakeStorage {
  map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  key(i: number) {
    return [...this.map.keys()][i] ?? null;
  }
  getItem(k: string) {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.map.set(k, v);
  }
  removeItem(k: string) {
    this.map.delete(k);
  }
}

afterEach(() => {
  SaveData.setStorage(null);
  SaveData.setNamespace("game");
});

describe("SaveData", () => {
  it("saves and loads values as JSON", () => {
    const s = new FakeStorage();
    SaveData.setStorage(s);
    SaveData.setNamespace("Pixel Hop");
    SaveData.set("best", 6);
    SaveData.set("player", { name: "Zed", items: ["key"] });
    expect(SaveData.get("best", 0)).toBe(6);
    expect(SaveData.get("player", null)).toEqual({ name: "Zed", items: ["key"] });
    expect(s.getItem("Pixel Hop:best")).toBe("6");
    expect(SaveData.has("best")).toBe(true);
  });

  it("gives the fallback for missing or damaged values", () => {
    const s = new FakeStorage();
    SaveData.setStorage(s);
    expect(SaveData.get("nope", 42)).toBe(42);
    s.setItem("game:broken", "{not json");
    expect(SaveData.get("broken", "ok")).toBe("ok");
  });

  it("keeps games apart; clear only clears this game", () => {
    const s = new FakeStorage();
    SaveData.setStorage(s);
    SaveData.setNamespace("A");
    SaveData.set("x", 1);
    SaveData.setNamespace("B");
    expect(SaveData.has("x")).toBe(false);
    SaveData.set("x", 2);
    SaveData.clear();
    expect(s.getItem("B:x")).toBeNull();
    expect(s.getItem("A:x")).toBe("1");
    SaveData.setNamespace("A");
    SaveData.remove("x");
    expect(SaveData.has("x")).toBe(false);
  });

  it("still works (in memory) when storage can't be used", () => {
    SaveData.setStorage({
      getItem() {
        throw new Error("blocked");
      },
      setItem() {
        throw new Error("blocked");
      },
      removeItem() {},
      key: () => null,
      length: 0,
    });
    SaveData.set("lives", 3);
    expect(SaveData.get("lives", 0)).toBe(3);
  });
});
