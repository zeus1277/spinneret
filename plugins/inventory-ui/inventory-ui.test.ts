/** The Hotbar and InventoryScreen nodes, without drawing (the screen is checked in a browser). */
import { describe, it, expect, beforeEach } from "vitest";
import { Items, Inventory, Node, Input } from "@engine/runtime";
import { Hotbar, InventoryScreen } from "./main";

function setup(creative = false) {
  Items.clear();
  Items.define({ id: "wood", maxStack: 10 });
  Items.define({ id: "stone", maxStack: 10 });
  const root = new Node();
  root.name = "Main";
  const bag = new Inventory();
  bag.name = "Bag";
  bag.size = 5;
  const bar = new Hotbar();
  bar.name = "Hotbar";
  bar.inventory = "../Bag";
  bar.slots = 3;
  const screen = new InventoryScreen();
  screen.name = "Screen";
  screen.inventory = "../Bag";
  screen.hotbar = "../Hotbar";
  screen.creative = creative;
  for (const n of [bag, bar, screen]) root.addChild(n);
  return { bag, bar, screen };
}

describe("Hotbar", () => {
  beforeEach(() => Input.setActions({}));
  it("picks a slot with the number keys and the wheel, and tells you what's held", () => {
    const { bag, bar } = setup();
    bag.setSlot(1, { item: "wood", count: 3 });
    const seen: number[] = [];
    bar.selectedChanged.connect((i: number) => seen.push(i));
    expect(bar.selected).toBe(0);
    expect(bar.held()).toBe("");
    bar.handleKey("Digit2");
    expect(bar.selected).toBe(1);
    expect(bar.held()).toBe("wood");
    bar.handleKey("Digit9"); // past the last slot: ignored
    expect(bar.selected).toBe(1);
    bar.handleWheel(1);
    expect(bar.selected).toBe(2);
    bar.handleWheel(1);
    expect(bar.selected).toBe(0);
    bar.handleWheel(-1);
    expect(bar.selected).toBe(2);
    expect(seen).toEqual([1, 2, 0, 2]);
  });
  it("keys and wheel can be turned off", () => {
    const { bar } = setup();
    bar.useKeys = false;
    bar.useWheel = false;
    bar.handleKey("Digit3");
    bar.handleWheel(1);
    expect(bar.selected).toBe(0);
  });
});

describe("InventoryScreen", () => {
  it("opens and closes; clicks change the inventory; closing puts the held stack back", () => {
    const { bag, screen } = setup();
    bag.setSlot(0, { item: "wood", count: 4 });
    const events: string[] = [];
    screen.opened.connect(() => events.push("opened"));
    screen.closed.connect(() => events.push("closed"));
    expect(screen.isOpen).toBe(false);
    screen.toggle();
    expect(screen.isOpen).toBe(true);
    screen.click(0, "left");
    expect(screen.held).toEqual({ item: "wood", count: 4 });
    expect(bag.slots[0]).toBe(null);
    screen.click(4, "right");
    expect(bag.slots[4]).toEqual({ item: "wood", count: 1 });
    screen.close();
    expect(screen.held).toBe(null);
    expect(bag.count("wood")).toBe(4);
    expect(events).toEqual(["opened", "closed"]);
  });
  it("what doesn't fit when closing is dropped (the game decides what a drop is)", () => {
    const { bag, screen } = setup();
    for (let i = 0; i < 5; i++) bag.setSlot(i, { item: "stone", count: 10 });
    const drops: [string, number][] = [];
    screen.dropped.connect((item: string, n: number) => drops.push([item, n]));
    screen.open();
    screen.held = { item: "wood", count: 3 };
    screen.close();
    expect(drops).toEqual([["wood", 3]]);
    screen.open();
    screen.held = { item: "wood", count: 2 };
    screen.dropHeld();
    expect(drops).toEqual([["wood", 3], ["wood", 2]]);
    expect(screen.held).toBe(null);
  });
  it("shift-click uses the hotbar's size to know where the bag starts", () => {
    const { bag, screen } = setup();
    bag.setSlot(0, { item: "wood", count: 2 });
    screen.open();
    screen.click(0, "shift");
    expect(bag.slots).toEqual([null, null, null, { item: "wood", count: 2 }, null]);
  });
  it("creative gives full stacks; survival gives nothing", () => {
    let { bag, screen } = setup(true);
    screen.give("stone");
    expect(bag.count("stone")).toBe(10);
    screen.pick("wood");
    expect(screen.held).toEqual({ item: "wood", count: 10 });
    ({ bag, screen } = setup(false));
    screen.give("stone");
    screen.pick("wood");
    expect(bag.count("stone")).toBe(0);
    expect(screen.held).toBe(null);
  });
});

describe("the toggle key", () => {
  it("opens and closes with its action, even with no page to draw on", () => {
    const { screen } = setup();
    Input.setActions({ inventory: ["KeyE"] });
    Input.pressAction("inventory");
    screen._engineProcess();
    expect(screen.isOpen).toBe(true);
    screen._engineProcess(); // still held: no change
    expect(screen.isOpen).toBe(true);
    Input.releaseAction("inventory");
    screen._engineProcess();
    Input.pressAction("inventory");
    screen._engineProcess();
    expect(screen.isOpen).toBe(false);
    Input.releaseAction("inventory");
  });
});
