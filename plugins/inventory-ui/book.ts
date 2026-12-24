/**
 * The recipe book: every recipe the game has, what you can make right now first, and one click to lay a recipe
 * into the crafting grid from your inventory. Pure functions over slots, so they're easy to test.
 */
import type { Recipe, Slot } from "@engine/runtime";
import { putBack } from "./slots";

export type BookEntry = {
  id: string;
  /** What it makes. */
  item: string;
  count: number;
  /** "grid": made in the crafting grid; "station": made at a station (workbench, mill…). */
  kind: "grid" | "station";
  station: string;
  /** Cells across × down it needs in the grid ([0, 0] for station recipes). */
  size: [number, number];
  /** What it takes in all (in the items' own units). */
  needs: Record<string, number>;
  /** What you're short of. */
  missing: Record<string, number>;
  /** It fits the crafting grid that's open (always true for station recipes). */
  fits: boolean;
  /** You have everything and (for grid recipes) it fits the open grid. */
  craftable: boolean;
};

/** A grid recipe's size: [across, down]. Shapeless recipes are laid out in rows of the grid, so they count by cells. */
export function recipeSize(r: Recipe): [number, number] {
  const g = r.grid;
  if (!g) return [0, 0];
  if (g.kind === "shaped") return [Math.max(...g.shape.map((s) => s.length)), g.shape.length];
  return [Math.min(3, g.items.length), Math.ceil(g.items.length / 3)];
}

/** The recipe laid into a `size` × `size` grid, from the top left (null if it doesn't fit). */
export function layout(r: Recipe, size: number): (string | null)[] | null {
  const g = r.grid;
  if (!g) return null;
  const cells: (string | null)[] = Array.from({ length: size * size }, () => null);
  if (g.kind === "shaped") {
    const [w, h] = recipeSize(r);
    if (w > size || h > size) return null;
    g.shape.forEach((row, y) => [...row].forEach((c, x) => (cells[y * size + x] = c === " " || c === "." ? null : g.key[c] ?? null)));
    return cells;
  }
  if (g.items.length > size * size) return null;
  g.items.forEach((it, i) => (cells[i] = it));
  return cells;
}

/** How much of each item one go of the recipe takes, in the items' own units. */
function needsOf(r: Recipe, unit: (item: string) => number): Record<string, number> {
  if (!r.grid) return { ...r.inputs };
  const need: Record<string, number> = {};
  for (const c of layout(r, 3) ?? (r.grid.kind === "shapeless" ? r.grid.items : [])) if (c) need[c] = (need[c] ?? 0) + unit(c);
  return need;
}

function countAll(...lists: Slot[][]): Record<string, number> {
  const have: Record<string, number> = {};
  for (const l of lists) for (const s of l) if (s) have[s.item] = (have[s.item] ?? 0) + s.count;
  return have;
}

/**
 * Every recipe as a book entry for this inventory and open grid (`gridSize` 2 or 3; 0 = none open), filtered by
 * `query` (matches what it makes, by name or id). Craftable first; then grid recipes that fit, then ones that need a
 * bigger grid, then station recipes; each group by name.
 */
export function bookEntries(recipes: Recipe[], slots: Slot[], craft: Slot[], gridSize: number, query: string, unit: (item: string) => number, nameOf: (item: string) => string): BookEntry[] {
  const have = countAll(slots, craft);
  const q = query.trim().toLowerCase();
  const out: BookEntry[] = [];
  for (const r of recipes) {
    const [item, count] = Object.entries(r.outputs)[0] ?? ["", 0];
    if (!item) continue;
    if (q && !nameOf(item).toLowerCase().includes(q) && !item.toLowerCase().includes(q)) continue;
    const needs = needsOf(r, unit);
    const missing: Record<string, number> = {};
    for (const [it, n] of Object.entries(needs)) if ((have[it] ?? 0) < n) missing[it] = n - (have[it] ?? 0);
    const kind = r.grid ? "grid" : "station";
    const size = recipeSize(r);
    const fits = kind === "station" || (gridSize > 0 && !!layout(r, gridSize));
    out.push({ id: r.id, item, count: count * (r.grid ? unit(item) : 1), kind, station: r.station, size, needs, missing, fits, craftable: fits && kind === "grid" && !Object.keys(missing).length });
  }
  const group = (e: BookEntry) => (e.craftable ? 0 : e.kind === "grid" ? (e.fits ? 1 : 2) : 3);
  return out.sort((a, b) => group(a) - group(b) || nameOf(a.item).localeCompare(nameOf(b.item)));
}

/** Take up to `n` of an item out of the slots (from the last stack first, like Minecraft). Returns how many came. */
function takeFrom(slots: Slot[], item: string, n: number): number {
  let got = 0;
  for (let i = slots.length - 1; i >= 0 && got < n; i--) {
    const s = slots[i];
    if (!s || s.item !== item) continue;
    const t = Math.min(s.count, n - got);
    got += t;
    slots[i] = s.count - t > 0 ? { item, count: s.count - t } : null;
  }
  return got;
}

/**
 * Lay a recipe into the crafting grid from the inventory. What was in the grid goes back into the inventory first.
 * `all`: as many sets as you have (up to a full stack per cell), else one. Null (and nothing changes) if you don't
 * have enough, it doesn't fit the grid, or what was in the grid can't go back.
 */
export function fillGrid(r: Recipe, slots: Slot[], craft: Slot[], size: number, all: boolean, unit: (item: string) => number, maxOf: (item: string) => number): { slots: Slot[]; craft: Slot[] } | null {
  const cells = layout(r, size);
  if (!cells) return null;
  let bag = slots.map((s) => (s ? { ...s } : null));
  for (const c of craft) {
    if (!c) continue;
    const back = putBack(bag, c, maxOf);
    if (back.left) return null;
    bag = back.slots;
  }
  const need = needsOf(r, unit);
  const have = countAll(bag);
  let sets = Infinity;
  for (const [it, n] of Object.entries(need)) sets = Math.min(sets, Math.floor((have[it] ?? 0) / n));
  if (!Number.isFinite(sets) || sets < 1) return null;
  if (!all) sets = 1;
  for (const c of cells) if (c) sets = Math.min(sets, Math.floor(maxOf(c) / unit(c)));
  const out: Slot[] = cells.map((c) => {
    if (!c) return null;
    const n = sets * unit(c);
    takeFrom(bag, c, n);
    return { item: c, count: n };
  });
  return { slots: bag, craft: out };
}
