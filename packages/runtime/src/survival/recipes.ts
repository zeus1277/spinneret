import { Inventory } from "./Inventory";

export type Recipe = {
  id: string;
  /** What it uses: { wood: 2 }. */
  inputs: Record<string, number>;
  /** What it makes: { plank: 4 }. */
  outputs: Record<string, number>;
  /** Which CraftingStation makes it ("furnace"); empty = by hand. */
  station: string;
  /** Seconds a station takes (by hand it's instant). */
  time: number;
  /** A crafting-grid recipe (made with addShaped or addShapeless): matched by matchGrid, not by craft/available. */
  grid?: GridRecipe;
};

/** A crafting-grid recipe: a shape (rows of characters, each a key into `key`; space = empty) or a list of items. */
export type GridRecipe =
  | { kind: "shaped"; shape: string[]; key: Record<string, string>; output: { item: string; count: number } }
  | { kind: "shapeless"; items: string[]; output: { item: string; count: number } };

type Cells = (string | null | undefined)[];

/** The filled part of a grid, as rows of item names (null = empty), cut to the smallest box around what's in it. */
function trim(cells: Cells, width: number): (string | null)[][] {
  const height = Math.ceil(cells.length / width);
  let x0 = width, x1 = -1, y0 = height, y1 = -1;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (cells[y * width + x]) {
        x0 = Math.min(x0, x); x1 = Math.max(x1, x);
        y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
  const out: (string | null)[][] = [];
  for (let y = y0; y <= y1; y++) {
    const row: (string | null)[] = [];
    for (let x = x0; x <= x1; x++) row.push(cells[y * width + x] || null);
    out.push(row);
  }
  return out;
}
function shapeMatches(r: Extract<GridRecipe, { kind: "shaped" }>, got: (string | null)[][], mirror: boolean): boolean {
  const want = trim(r.shape.flatMap((row) => [...row.padEnd(Math.max(...r.shape.map((s) => s.length)))].map((c) => (c === " " || c === "." ? null : r.key[c] ?? null))), Math.max(...r.shape.map((s) => s.length)));
  if (want.length !== got.length || want[0]?.length !== got[0]?.length) return false;
  for (let y = 0; y < want.length; y++)
    for (let x = 0; x < want[y].length; x++) {
      const g = got[y][mirror ? want[y].length - 1 - x : x];
      if ((want[y][x] ?? null) !== (g ?? null)) return false;
    }
  return true;
}

const recipes = new Map<string, Recipe>();

/** Would the outputs fit once the inputs are gone? Tried on a copy, so nothing changes. */
function fits(r: Recipe, inv: Inventory): boolean {
  const copy = new Inventory();
  copy.load(inv.toJSON());
  for (const [item, n] of Object.entries(r.inputs)) if (!copy.remove(item, n)) return false;
  for (const [item, n] of Object.entries(r.outputs)) if (copy.add(item, n) > 0) return false;
  return true;
}

/** The game's crafting recipes. Craft by hand with `craft`, or over time at a CraftingStation. */
export const Recipes = {
  add(r: { id: string; inputs: Record<string, number>; outputs: Record<string, number>; station?: string; time?: number }): Recipe {
    const recipe: Recipe = { id: r.id, inputs: { ...r.inputs }, outputs: { ...r.outputs }, station: r.station ?? "", time: Math.max(0, r.time ?? 0) };
    recipes.set(recipe.id, recipe);
    return recipe;
  },
  /**
   * A crafting-grid recipe with a shape, like Minecraft's: `shape` is rows of characters, each standing for an item
   * in `key` (a space is an empty cell). It matches anywhere in the grid, and mirrored. E.g. a pickaxe:
   * `addShaped({ id: "pick", shape: ["###", " | ", " | "], key: { "#": "planks", "|": "stick" }, output: { item: "wood_pick", count: 1 } })`.
   */
  addShaped(r: { id: string; shape: string[]; key: Record<string, string>; output: { item: string; count?: number }; station?: string }): Recipe {
    const out = { item: r.output.item, count: Math.max(1, r.output.count ?? 1) };
    const grid: GridRecipe = { kind: "shaped", shape: [...r.shape], key: { ...r.key }, output: out };
    const recipe: Recipe = { id: r.id, inputs: {}, outputs: { [out.item]: out.count }, station: r.station ?? "", time: 0, grid };
    recipes.set(recipe.id, recipe);
    return recipe;
  },
  /** A crafting-grid recipe without a shape: these items (one per cell, in any cells) make the output. */
  addShapeless(r: { id: string; items: string[]; output: { item: string; count?: number }; station?: string }): Recipe {
    const out = { item: r.output.item, count: Math.max(1, r.output.count ?? 1) };
    const grid: GridRecipe = { kind: "shapeless", items: [...r.items], output: out };
    const recipe: Recipe = { id: r.id, inputs: {}, outputs: { [out.item]: out.count }, station: r.station ?? "", time: 0, grid };
    recipes.set(recipe.id, recipe);
    return recipe;
  },
  /**
   * What a crafting grid makes: `cells` are the items in its cells, row by row (null or "" = empty), `width` how
   * many across (2 or 3). The recipe and its output, or null. `station` limits it to that station's recipes
   * ("" = recipes anyone can make; a 3 × 3 table usually passes "" too).
   */
  matchGrid(cells: (string | null | undefined)[], width: number, station = ""): { recipe: Recipe; output: { item: string; count: number } } | null {
    const got = trim(cells, width);
    if (!got.length) return null;
    const filled = cells.filter((c) => !!c) as string[];
    for (const r of recipes.values()) {
      const g = r.grid;
      if (!g || (r.station && r.station !== station)) continue;
      if (g.kind === "shaped") {
        if (shapeMatches(g, got, false) || shapeMatches(g, got, true)) return { recipe: r, output: { ...g.output } };
      } else if (g.items.length === filled.length) {
        const left = [...g.items];
        if (filled.every((c) => {
          const i = left.indexOf(c);
          return i >= 0 && (left.splice(i, 1), true);
        })) return { recipe: r, output: { ...g.output } };
      }
    }
    return null;
  },
  get(id: string): Recipe | null {
    return recipes.get(id) ?? null;
  },
  all(): Recipe[] {
    return [...recipes.values()];
  },
  clear(): void {
    recipes.clear();
  },
  /** The inventory has the inputs, and the outputs would fit. */
  canCraft(id: string, inv: Inventory): boolean {
    const r = recipes.get(id);
    return !!r && !r.grid && Object.entries(r.inputs).every(([item, n]) => inv.has(item, n)) && fits(r, inv);
  },
  /** Craft right now: takes the inputs, gives the outputs. False (and nothing changes) if it can't. */
  craft(id: string, inv: Inventory): boolean {
    const r = recipes.get(id);
    if (!r || !Recipes.canCraft(id, inv)) return false;
    for (const [item, n] of Object.entries(r.inputs)) inv.remove(item, n);
    for (const [item, n] of Object.entries(r.outputs)) inv.add(item, n);
    return true;
  },
  /** Recipes you could craft right now: by hand, or at a station ("furnace"). */
  available(inv: Inventory, station = ""): Recipe[] {
    return [...recipes.values()].filter((r) => r.station === station && Recipes.canCraft(r.id, inv));
  },
};
