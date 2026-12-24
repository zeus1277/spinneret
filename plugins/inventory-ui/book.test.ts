import { describe, expect, it } from "vitest";
import type { Recipe, Slot } from "@engine/runtime";
import { bookEntries, fillGrid, layout, recipeSize } from "./book";

const shaped = (id: string, shape: string[], key: Record<string, string>, item: string, count = 1): Recipe => ({ id, inputs: {}, outputs: { [item]: count }, station: "", time: 0, grid: { kind: "shaped", shape, key, output: { item, count } } });
const shapeless = (id: string, items: string[], item: string, count = 1): Recipe => ({ id, inputs: {}, outputs: { [item]: count }, station: "", time: 0, grid: { kind: "shapeless", items, output: { item, count } } });
const station = (id: string, inputs: Record<string, number>, item: string, where: string): Recipe => ({ id, inputs, outputs: { [item]: 1 }, station: where, time: 0 });

const pick = shaped("pick", ["###", " | ", " | "], { "#": "planks", "|": "stick" }, "wood_pick");
const sticks = shaped("sticks", ["#", "#"], { "#": "planks" }, "stick", 4);
const planks = shapeless("planks", ["log"], "planks", 4);
const wheel = station("wheel", { planks: 4, iron: 1 }, "wheel", "workbench");
const unit = (id: string) => (id === "stone" ? 64 : 1);
const max = () => 64;
const name = (id: string) => id.replace(/_/g, " ");

describe("recipe book", () => {
  it("measures recipes and lays them out in a grid", () => {
    expect(recipeSize(pick)).toEqual([3, 3]);
    expect(recipeSize(sticks)).toEqual([1, 2]);
    expect(recipeSize(planks)).toEqual([1, 1]);
    expect(layout(pick, 3)).toEqual(["planks", "planks", "planks", null, "stick", null, null, "stick", null]);
    expect(layout(sticks, 2)).toEqual(["planks", null, "planks", null]);
    expect(layout(pick, 2)).toBeNull(); // too big for a 2 × 2 grid
  });

  it("lists what you can craft first, says what's missing and what needs a table, and searches", () => {
    const bag: Slot[] = [{ item: "planks", count: 3 }, { item: "stick", count: 2 }, null];
    const e = bookEntries([pick, sticks, planks, wheel], bag, [], 2, "", unit, name);
    expect(e.map((x) => x.id)).toEqual(["sticks", "planks", "pick", "wheel"]);
    expect(e[0]).toMatchObject({ craftable: true, fits: true, kind: "grid" });
    expect(e[1]).toMatchObject({ craftable: false, missing: { log: 1 } });
    expect(e[2]).toMatchObject({ craftable: false, fits: false }); // has the items, but needs the 3 × 3 table
    expect(e[3]).toMatchObject({ kind: "station", station: "workbench", missing: { planks: 1, iron: 1 } });
    expect(bookEntries([pick, sticks, planks, wheel], bag, [], 3, "", unit, name).filter((x) => x.craftable).map((x) => x.id)).toEqual(["sticks", "pick"]);
    expect(bookEntries([pick, sticks, planks, wheel], bag, [], 3, "STI", unit, name).map((x) => x.id)).toEqual(["sticks"]);
    // what's already in the crafting grid counts as yours
    expect(bookEntries([planks], [], [{ item: "log", count: 1 }], 2, "", unit, name)[0].craftable).toBe(true);
  });

  it("counts a block's worth for materials measured in voxels", () => {
    const bricks = shaped("bricks", ["##", "##"], { "#": "stone" }, "stone_bricks");
    expect(bookEntries([bricks], [{ item: "stone", count: 200 }], [], 2, "", unit, name)[0]).toMatchObject({ craftable: false, missing: { stone: 56 } });
    expect(bookEntries([bricks], [{ item: "stone", count: 256 }], [], 2, "", unit, name)[0].craftable).toBe(true);
  });

  it("fills the grid from the inventory (what was in the grid goes back first)", () => {
    const bag: Slot[] = [{ item: "planks", count: 5 }, { item: "stick", count: 3 }, null];
    const r = fillGrid(pick, bag, [{ item: "dirt", count: 1 }, null, null, null, null, null, null, null, null], 3, false, unit, max)!;
    expect(r.craft.map((c) => c?.item ?? null)).toEqual(["planks", "planks", "planks", null, "stick", null, null, "stick", null]);
    expect(r.craft.every((c) => !c || c.count === 1)).toBe(true);
    expect(r.slots).toEqual([{ item: "planks", count: 2 }, { item: "stick", count: 1 }, { item: "dirt", count: 1 }]);
  });

  it("shift fills as many sets as you have", () => {
    const r = fillGrid(sticks, [{ item: "planks", count: 7 }], [null, null, null, null], 2, true, unit, max)!;
    expect(r.craft).toEqual([{ item: "planks", count: 3 }, null, { item: "planks", count: 3 }, null]);
    expect(r.slots).toEqual([{ item: "planks", count: 1 }]);
  });

  it("won't fill without enough, or if it doesn't fit the grid", () => {
    expect(fillGrid(pick, [{ item: "planks", count: 2 }, { item: "stick", count: 2 }], Array(9).fill(null), 3, false, unit, max)).toBeNull();
    expect(fillGrid(pick, [{ item: "planks", count: 9 }, { item: "stick", count: 9 }], Array(4).fill(null), 2, false, unit, max)).toBeNull();
  });
});
