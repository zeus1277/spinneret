import { describe, it, expect, beforeEach } from "vitest";
import { Items, Inventory, createNode, SceneTree, Node } from "../src/index";

beforeEach(() => {
  Items.clear();
  Items.define({ id: "wood", name: "Wood", maxStack: 10 });
  Items.define({ id: "sword", maxStack: 1 });
});

describe("Items", () => {
  it("defines items; unknown items get sensible defaults", () => {
    expect(Items.get("wood")).toMatchObject({ id: "wood", name: "Wood", maxStack: 10 });
    expect(Items.get("stone")).toMatchObject({ id: "stone", name: "stone", maxStack: 99 });
    expect(Items.all().map((i) => i.id)).toEqual(["wood", "sword"]);
  });
});

describe("Inventory", () => {
  it("stacks up to each item's limit, then uses new slots, and says what didn't fit", () => {
    const inv = new Inventory();
    inv.size = 3;
    expect(inv.add("wood", 25)).toBe(0);
    expect(inv.slots).toEqual([{ item: "wood", count: 10 }, { item: "wood", count: 10 }, { item: "wood", count: 5 }]);
    expect(inv.add("wood", 8)).toBe(3); // 5 more fit in the last stack
    expect(inv.add("sword")).toBe(1); // full
    expect(inv.count("wood")).toBe(30);
    expect(inv.isFull()).toBe(true);
  });

  it("remove takes only when there's enough; has and count", () => {
    const inv = new Inventory();
    inv.add("wood", 12);
    expect(inv.has("wood", 12)).toBe(true);
    expect(inv.remove("wood", 20)).toBe(false);
    expect(inv.count("wood")).toBe(12);
    expect(inv.remove("wood", 11)).toBe(true);
    expect(inv.count("wood")).toBe(1);
    expect(inv.remove("wood", 1)).toBe(true);
    expect(inv.slots.every((s) => s === null)).toBe(true);
  });

  it("changed fires when something changes, not when nothing does", () => {
    const inv = new Inventory();
    let n = 0;
    inv.changed.connect(() => n++);
    inv.add("wood", 2);
    inv.remove("wood", 5);
    inv.remove("wood", 2);
    expect(n).toBe(2);
  });

  it("moves between slots (swap, or merge the same item)", () => {
    const inv = new Inventory();
    inv.add("wood", 4);
    inv.add("sword");
    inv.moveSlot(0, 3);
    expect(inv.slots[0]).toBeNull();
    expect(inv.slots[3]).toEqual({ item: "wood", count: 4 });
    inv.moveSlot(1, 3); // swap
    expect(inv.slots[3]).toEqual({ item: "sword", count: 1 });
    expect(inv.slots[1]).toEqual({ item: "wood", count: 4 });
  });

  it("saves and loads", () => {
    const inv = new Inventory();
    inv.add("wood", 3);
    const copy = new Inventory();
    copy.load(JSON.parse(JSON.stringify(inv.toJSON())));
    expect(copy.count("wood")).toBe(3);
    expect(copy.size).toBe(inv.size);
  });

  it("starts with the items written in the Inspector", () => {
    const root = new Node();
    const inv = createNode("Inventory") as Inventory;
    inv.startWith = "wood: 5, stone:2";
    root.addChild(inv);
    const tree = new SceneTree(root, { mode: "play" });
    tree.start();
    expect([inv.count("wood"), inv.count("stone")]).toEqual([5, 2]);
  });
});

describe("Inventory.setSlot", () => {
  it("sets a slot, keeps to the stack limit, empties with null or 0, ignores slots that don't exist", () => {
    const bag = new Inventory();
    bag.size = 3;
    let fired = 0;
    bag.changed.connect(() => fired++);
    bag.setSlot(1, { item: "wood", count: 4 });
    expect(bag.slots[1]).toEqual({ item: "wood", count: 4 });
    bag.setSlot(0, { item: "wood", count: 50 });
    expect(bag.slots[0]).toEqual({ item: "wood", count: 10 });
    bag.setSlot(1, null);
    bag.setSlot(0, { item: "wood", count: 0 });
    expect(bag.slots).toEqual([null, null, null]);
    bag.setSlot(9, { item: "wood", count: 1 });
    bag.setSlot(-1, { item: "wood", count: 1 });
    expect(bag.slots).toEqual([null, null, null]);
    expect(fired).toBe(4);
  });
});
