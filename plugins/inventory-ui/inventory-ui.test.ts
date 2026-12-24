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

describe("crafting grid in the inventory screen", () => {
  it("lay planks in the 2 × 2 grid, take the result, and leftovers go back when it closes", async () => {
    const { Recipes } = await import("@engine/runtime");
    const { bag, screen } = setup();
    Items.define({ id: "planks", maxStack: 9999, craftUnit: 64 });
    Items.define({ id: "table", maxStack: 64 });
    Recipes.clear();
    Recipes.addShaped({ id: "table", shape: ["##", "##"], key: { "#": "planks" }, output: { item: "table", count: 1 } });
    bag.setSlot(3, { item: "planks", count: 300 });
    screen.open();
    expect(screen.craft).toHaveLength(4);
    screen.click(3, "left"); // pick up the planks
    for (const k of [0, 1, 2, 3]) {
      screen.clickCraft(k, "right"); // one at a time… (1 plank each: not a whole piece yet)
    }
    expect(screen.craftResult()).toBeNull();
    // put 64 in each cell
    screen.craft = [0, 1, 2, 3].map(() => ({ item: "planks", count: 64 }));
    expect(screen.craftResult()).toEqual({ item: "table", count: 1 });
    screen.held = null;
    screen.takeCraft();
    expect(screen.held).toEqual({ item: "table", count: 1 });
    expect(screen.craft.every((c) => c === null)).toBe(true);
    screen.craft[0] = { item: "planks", count: 10 };
    screen.close();
    expect(bag.count("planks")).toBe(10);
    expect(bag.count("table")).toBe(1);
  });

  it("the recipe book lists what you can make first and fills the grid in one click", async () => {
    const { Recipes } = await import("@engine/runtime");
    const { bag, screen } = setup();
    Items.define({ id: "planks", name: "Planks", maxStack: 64 });
    Items.define({ id: "stick", name: "Stick", maxStack: 64 });
    Items.define({ id: "pick", name: "Wooden pick", maxStack: 1 });
    Recipes.clear();
    Recipes.addShaped({ id: "sticks", shape: ["#", "#"], key: { "#": "planks" }, output: { item: "stick", count: 4 } });
    Recipes.addShaped({ id: "pick", shape: ["###", " | ", " | "], key: { "#": "planks", "|": "stick" }, output: { item: "pick" } });
    Recipes.add({ id: "fence", inputs: { planks: 4 }, outputs: { wood: 1 }, station: "workbench" });
    bag.setSlot(0, { item: "planks", count: 5 });
    expect(screen.recipeBookOpen).toBe(false);
    screen.toggleRecipeBook();
    expect(screen.recipeBookOpen).toBe(true);
    screen.open();
    expect(screen.recipeList().map((e) => [e.id, e.craftable])).toEqual([["sticks", true], ["pick", false], ["fence", false]]);
    expect(screen.recipeList()[1].fits).toBe(false); // the pick needs the crafting table
    expect(screen.fillRecipe("pick")).toBe(false);
    expect(screen.fillRecipe("sticks")).toBe(true);
    expect(screen.craft).toEqual([{ item: "planks", count: 1 }, null, { item: "planks", count: 1 }, null]);
    expect(bag.count("planks")).toBe(3);
    screen.takeCraft(true);
    expect(bag.count("stick")).toBe(4);
    screen.close();
    // at a crafting table the pick can be filled too
    bag.add("planks", 3);
    screen.openCrafting(3);
    expect(screen.recipeList("pick")[0]).toMatchObject({ id: "pick", craftable: true });
    expect(screen.fillRecipe("pick")).toBe(true);
    expect(screen.craftResult()).toEqual({ item: "pick", count: 1 });
    screen.close();
  });

  it("a crafting table opens a 3 × 3 grid", () => {
    const { screen } = setup();
    screen.openCrafting(3);
    expect(screen.craft).toHaveLength(9);
  });
});

describe("PauseMenu", () => {
  it("pauses and resumes the game, and keeps its settings in range (saved for next time)", async () => {
    const { Game, SaveData } = await import("@engine/runtime");
    const { PauseMenu } = await import("./main");
    const menu = new PauseMenu();
    const seen: unknown[] = [];
    menu.settingsChanged.connect((s) => seen.push(s));
    menu.open();
    expect(menu.isOpen).toBe(true);
    menu.setSettings({ volume: 3, sensitivity: 0, viewDistance: 7.4 });
    expect(menu.settings).toEqual({ volume: 1, sensitivity: 1, viewDistance: 7 });
    menu.setSettings({ sensitivity: 2.5 });
    expect(SaveData.get("settings", {})).toEqual({ volume: 1, sensitivity: 2.5, viewDistance: 7 });
    expect(seen).toHaveLength(2);
    menu.close();
    expect(menu.isOpen).toBe(false);
    expect(Game.paused).toBe(false);
  });
});
