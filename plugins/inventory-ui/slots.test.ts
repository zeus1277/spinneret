/** The rules for clicking slots in an inventory screen (like Minecraft's). */
import { describe, it, expect } from "vitest";
import { click, putBack, stepSelection, gridCells, takeResult, type Held } from "./slots";
import type { Slot } from "@engine/runtime";

const maxOf = (id: string) => (id === "sword" ? 1 : 10);
const opts = { hotbar: 2, maxOf };
const S = (item: string, count: number): Slot => ({ item, count });

describe("left click", () => {
  it("picks up, puts down, merges up to the limit and swaps", () => {
    let r = click([S("wood", 4), null, null], null, 0, "left", opts);
    expect(r).toEqual({ slots: [null, null, null], held: S("wood", 4) });
    r = click(r.slots, r.held, 2, "left", opts);
    expect(r).toEqual({ slots: [null, null, S("wood", 4)], held: null });
    r = click([S("wood", 8), null], S("wood", 5), 0, "left", opts);
    expect(r).toEqual({ slots: [S("wood", 10), null], held: S("wood", 3) });
    r = click([S("stone", 2), null], S("wood", 5), 0, "left", opts);
    expect(r).toEqual({ slots: [S("wood", 5), null], held: S("stone", 2) });
  });
  it("an empty hand on an empty slot does nothing", () => {
    expect(click([null], null, 0, "left", opts)).toEqual({ slots: [null], held: null });
  });
});

describe("right click", () => {
  it("picks up half (rounded up), then puts down one at a time", () => {
    let r = click([S("wood", 5), null], null, 0, "right", opts);
    expect(r).toEqual({ slots: [S("wood", 2), null], held: S("wood", 3) });
    r = click(r.slots, r.held, 1, "right", opts);
    expect(r).toEqual({ slots: [S("wood", 2), S("wood", 1)], held: S("wood", 2) });
    r = click(r.slots, r.held, 0, "right", opts);
    expect(r).toEqual({ slots: [S("wood", 3), S("wood", 1)], held: S("wood", 1) });
    r = click(r.slots, r.held, 1, "right", opts);
    expect(r).toEqual({ slots: [S("wood", 3), S("wood", 2)], held: null });
  });
  it("never goes over the limit, and does nothing on a different item", () => {
    expect(click([S("wood", 10)], S("wood", 3), 0, "right", opts)).toEqual({ slots: [S("wood", 10)], held: S("wood", 3) });
    expect(click([S("stone", 1)], S("wood", 3), 0, "right", opts)).toEqual({ slots: [S("stone", 1)], held: S("wood", 3) });
  });
});

describe("shift click", () => {
  it("moves a stack between the hotbar and the bag, joining stacks first", () => {
    // hotbar = slots 0–1, bag = 2–4
    let r = click([S("wood", 7), null, S("wood", 6), null, null], null, 0, "shift", opts);
    expect(r.slots).toEqual([null, null, S("wood", 10), S("wood", 3), null]);
    r = click(r.slots, null, 3, "shift", opts);
    expect(r.slots).toEqual([S("wood", 3), null, S("wood", 10), null, null]);
  });
  it("leaves what doesn't fit where it was", () => {
    const r = click([S("sword", 1), null, S("stone", 1), S("stone", 1)], null, 0, "shift", { hotbar: 2, maxOf });
    expect(r.slots).toEqual([S("sword", 1), null, S("stone", 1), S("stone", 1)]);
  });
});

describe("putting the held stack back", () => {
  it("joins stacks, then fills empty slots, and says how many didn't fit", () => {
    expect(putBack([S("wood", 9), null], S("wood", 4), maxOf)).toEqual({ slots: [S("wood", 10), S("wood", 3)], left: 0 });
    expect(putBack([S("stone", 1)], S("wood", 4), maxOf)).toEqual({ slots: [S("stone", 1)], left: 4 });
    expect(putBack([null], null as Held, maxOf)).toEqual({ slots: [null], left: 0 });
  });
});

describe("hotbar selection", () => {
  it("steps and wraps round", () => {
    expect(stepSelection(0, 1, 9)).toBe(1);
    expect(stepSelection(8, 1, 9)).toBe(0);
    expect(stepSelection(0, -1, 9)).toBe(8);
    expect(stepSelection(3, -3, 9)).toBe(0);
  });
});

describe("crafting grid", () => {
  const unit = (i: string) => (i === "planks" ? 64 : 1);
  const maxOf = () => 9999;
  it("a cell counts once it has a whole piece of its item", () => {
    expect(gridCells([{ item: "planks", count: 64 }, { item: "planks", count: 30 }, null, { item: "stick", count: 1 }], unit)).toEqual(["planks", null, null, "stick"]);
  });
  it("taking the result uses one piece from each cell and puts the result on the mouse (or adds to the same item)", () => {
    const craft = [{ item: "planks", count: 128 }, { item: "planks", count: 64 }, null, { item: "stick", count: 3 }];
    const r = takeResult(craft, null, { item: "wood_pick", count: 1 }, unit, maxOf)!;
    expect(r.craft).toEqual([{ item: "planks", count: 64 }, null, null, { item: "stick", count: 2 }]);
    expect(r.held).toEqual({ item: "wood_pick", count: 1 });
    expect(takeResult(craft, { item: "stick", count: 1 }, { item: "wood_pick", count: 1 }, unit, maxOf)).toBeNull();
    expect(takeResult(craft, { item: "wood_pick", count: 1 }, { item: "wood_pick", count: 1 }, unit, maxOf)!.held).toEqual({ item: "wood_pick", count: 2 });
  });
});
