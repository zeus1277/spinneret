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
};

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
    return !!r && Object.entries(r.inputs).every(([item, n]) => inv.has(item, n)) && fits(r, inv);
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
