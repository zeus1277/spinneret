import { describe, it, expect, beforeEach } from "vitest";
import { Items, Inventory, Recipes, CraftingStation, Node, SceneTree } from "../src/index";

beforeEach(() => {
  Items.clear();
  Recipes.clear();
  Recipes.add({ id: "planks", inputs: { wood: 1 }, outputs: { plank: 4 } });
  Recipes.add({ id: "iron", inputs: { ore: 2, coal: 1 }, outputs: { iron: 1 }, station: "furnace", time: 2 });
});

describe("Recipes", () => {
  it("crafts when the inputs are there, taking them and giving the outputs", () => {
    const inv = new Inventory();
    inv.add("wood", 2);
    expect(Recipes.canCraft("planks", inv)).toBe(true);
    expect(Recipes.craft("planks", inv)).toBe(true);
    expect([inv.count("wood"), inv.count("plank")]).toEqual([1, 4]);
    expect(Recipes.craft("iron", inv)).toBe(false);
    expect(Recipes.craft("nothing", inv)).toBe(false);
  });

  it("won't craft when the result doesn't fit, and takes nothing", () => {
    Items.define({ id: "plank", maxStack: 4 });
    const inv = new Inventory();
    inv.size = 2;
    inv.add("wood", 2); // slot 1: wood ×2 (one stays after crafting)
    inv.add("stone", 1); // slot 2: stone, so there's no room for planks
    expect(Recipes.craft("planks", inv)).toBe(false);
    expect([inv.count("wood"), inv.count("plank")]).toEqual([2, 0]);
    inv.remove("stone", 1);
    expect(Recipes.craft("planks", inv)).toBe(true);
  });

  it("available lists what you can make right now, by station", () => {
    const inv = new Inventory();
    inv.add("wood", 1);
    inv.add("ore", 2);
    inv.add("coal", 1);
    expect(Recipes.available(inv).map((r) => r.id)).toEqual(["planks"]);
    expect(Recipes.available(inv, "furnace").map((r) => r.id)).toEqual(["iron"]);
    expect(Recipes.get("iron")).toMatchObject({ station: "furnace", time: 2 });
  });
});

describe("CraftingStation", () => {
  function setup() {
    const root = new Node();
    const furnace = new CraftingStation();
    furnace.station = "furnace";
    const bag = new Inventory();
    root.addChild(furnace);
    root.addChild(bag);
    const tree = new SceneTree(root, { mode: "play" });
    tree.start();
    return { tree, furnace, bag };
  }

  it("takes the inputs now and gives the result after the recipe's time", () => {
    const { tree, furnace, bag } = setup();
    bag.add("ore", 4);
    bag.add("coal", 2);
    const done: string[] = [];
    furnace.crafted.connect((id) => done.push(id));
    expect(furnace.start("iron", bag)).toBe(true);
    expect(furnace.start("iron", bag)).toBe(true); // queued
    expect(bag.count("ore")).toBe(0);
    expect(furnace.busy).toBe(true);
    tree.tick(1);
    expect(furnace.progress).toBeCloseTo(0.5);
    tree.tick(1.01);
    expect(bag.count("iron")).toBe(1);
    expect(furnace.queued).toBe(0); // the second job is now the current one
    tree.tick(2.01);
    expect(bag.count("iron")).toBe(2);
    expect(done).toEqual(["iron", "iron"]);
    expect(furnace.busy).toBe(false);
  });

  it("refuses recipes for other stations, or without the inputs", () => {
    const { furnace, bag } = setup();
    bag.add("wood", 5);
    expect(furnace.start("planks", bag)).toBe(false);
    expect(furnace.start("iron", bag)).toBe(false);
    expect(bag.count("wood")).toBe(5);
  });

  it("holds the result until there's room", () => {
    const { tree, furnace, bag } = setup();
    bag.size = 2;
    bag.add("ore", 2);
    bag.add("coal", 1);
    furnace.start("iron", bag);
    bag.add("dirt", 99);
    bag.add("rock", 99); // full
    tree.tick(2.01);
    expect(bag.count("iron")).toBe(0);
    bag.remove("rock", 99);
    tree.tick(0.1);
    expect(bag.count("iron")).toBe(1);
  });
});

describe("crafting grid recipes (shaped, like Minecraft)", () => {
  const g = (rows: string[], key: Record<string, string>) => rows.flatMap((r) => [...r].map((c) => (c === "." ? null : key[c])));
  beforeEach(() => {
    Recipes.clear();
    Recipes.addShaped({ id: "pickaxe", shape: ["###", " | ", " | "], key: { "#": "planks", "|": "stick" }, output: { item: "wood_pick", count: 1 } });
    Recipes.addShaped({ id: "sticks", shape: ["#", "#"], key: { "#": "planks" }, output: { item: "stick", count: 4 } });
    Recipes.addShaped({ id: "axe", shape: ["##", "#|", " |"], key: { "#": "planks", "|": "stick" }, output: { item: "wood_axe", count: 1 } });
    Recipes.addShaped({ id: "table", shape: ["##", "##"], key: { "#": "planks" }, output: { item: "crafting_table", count: 1 } });
    Recipes.addShapeless({ id: "planks", items: ["wood"], output: { item: "planks", count: 4 } });
  });

  it("matches a shape anywhere in the grid, and mirrored", () => {
    const pick = g(["###", ".|.", ".|."], { "#": "planks", "|": "stick" });
    expect(Recipes.matchGrid(pick, 3)?.output).toEqual({ item: "wood_pick", count: 1 });
    // sticks in the right-hand column of a 3 × 3 grid
    expect(Recipes.matchGrid(g(["..#", "..#", "..."], { "#": "planks" }), 3)?.recipe.id).toBe("sticks");
    // the axe facing the other way
    expect(Recipes.matchGrid(g(["##.", "|#.", "|.."], { "#": "planks", "|": "stick" }), 3)?.recipe.id).toBe("axe");
    // and in a 2 × 2 grid
    expect(Recipes.matchGrid(g(["##", "##"], { "#": "planks" }), 2)?.recipe.id).toBe("table");
  });

  it("anything extra or missing, and it doesn't match", () => {
    expect(Recipes.matchGrid(g(["###", ".|.", "#|."], { "#": "planks", "|": "stick" }), 3)).toBeNull();
    expect(Recipes.matchGrid(g(["##.", ".|.", ".|."], { "#": "planks", "|": "stick" }), 3)).toBeNull();
    expect(Recipes.matchGrid(g(["...", "...", "..."], {}), 3)).toBeNull();
  });

  it("shapeless recipes take their items in any cells", () => {
    expect(Recipes.matchGrid(g(["...", ".w.", "..."], { w: "wood" }), 3)?.output).toEqual({ item: "planks", count: 4 });
    expect(Recipes.matchGrid(g(["w.", ".."], { w: "wood" }), 2)?.recipe.id).toBe("planks");
    expect(Recipes.matchGrid(g(["ww", ".."], { w: "wood" }), 2)).toBeNull();
  });

  it("grid recipes don't get in the way of the others", () => {
    expect(Recipes.all().every((r) => r.grid)).toBe(true);
    expect(Recipes.available(new Inventory())).toEqual([]);
  });
});
