/**
 * The rules for clicking slots in an inventory screen, like Minecraft's. Pure functions: they take the slots and the
 * stack in your hand and give back new ones, so the screen just draws the result.
 */
import type { Slot } from "@engine/runtime";

/** The stack you're holding on the mouse (null when your hand is empty). */
export type Held = { item: string; count: number } | null;
export type How = "left" | "right" | "shift";
export type Options = { hotbar: number; maxOf: (item: string) => number };

const copy = (slots: Slot[]): Slot[] => slots.map((s) => (s ? { ...s } : null));

/** What happens when you click slot `i`. */
export function click(slots: Slot[], held: Held, i: number, how: How, o: Options): { slots: Slot[]; held: Held } {
  const out = copy(slots);
  let hand: Held = held ? { ...held } : null;
  if (i < 0 || i >= out.length) return { slots: out, held: hand };
  const s = out[i];
  if (how === "shift") {
    if (!s) return { slots: out, held: hand };
    // from the hotbar into the bag, or the other way
    const range = i < o.hotbar ? [o.hotbar, out.length] : [0, Math.min(o.hotbar, out.length)];
    const left = fill(out, s, range[0], range[1], o.maxOf);
    out[i] = left ? { item: s.item, count: left } : null;
    return { slots: out, held: hand };
  }
  if (how === "left") {
    if (!hand) return s ? { slots: (out[i] = null, out), held: s } : { slots: out, held: null };
    if (!s) return { slots: (out[i] = hand, out), held: null };
    if (s.item === hand.item) {
      const n = Math.min(hand.count, o.maxOf(s.item) - s.count);
      s.count += Math.max(0, n);
      hand.count -= Math.max(0, n);
      return { slots: out, held: hand.count > 0 ? hand : null };
    }
    out[i] = hand;
    return { slots: out, held: s };
  }
  // right: pick up half, or put one down
  if (!hand) {
    if (!s) return { slots: out, held: null };
    const take = Math.ceil(s.count / 2);
    out[i] = s.count - take > 0 ? { item: s.item, count: s.count - take } : null;
    return { slots: out, held: { item: s.item, count: take } };
  }
  if (!s) out[i] = { item: hand.item, count: 1 };
  else if (s.item === hand.item && s.count < o.maxOf(s.item)) s.count++;
  else return { slots: out, held: hand };
  hand.count--;
  return { slots: out, held: hand.count > 0 ? hand : null };
}

/** Put `stack` into slots [from, to): join matching stacks first, then empty slots. Returns how many didn't fit. */
function fill(slots: Slot[], stack: { item: string; count: number }, from: number, to: number, maxOf: (item: string) => number): number {
  let left = stack.count;
  const max = maxOf(stack.item);
  for (let k = from; k < to && left; k++) {
    const t = slots[k];
    if (t && t.item === stack.item && t.count < max) {
      const n = Math.min(left, max - t.count);
      t.count += n;
      left -= n;
    }
  }
  for (let k = from; k < to && left; k++) {
    if (slots[k]) continue;
    const n = Math.min(left, max);
    slots[k] = { item: stack.item, count: n };
    left -= n;
  }
  return left;
}

/** Put the stack in your hand back into the slots (when the screen closes). `left` is what didn't fit. */
export function putBack(slots: Slot[], held: Held, maxOf: (item: string) => number): { slots: Slot[]; left: number } {
  const out = copy(slots);
  if (!held) return { slots: out, left: 0 };
  return { slots: out, left: fill(out, { ...held }, 0, out.length, maxOf) };
}

/** Step the hotbar's selected slot by `delta`, wrapping round. */
export function stepSelection(current: number, delta: number, size: number): number {
  if (size <= 0) return 0;
  return (((current + delta) % size) + size) % size;
}

/**
 * The crafting grid. Each filled cell counts as one piece of its item: `unit(item)` of it (1 for most items, a
 * whole block's worth for voxel materials). A cell with less than that counts as empty.
 */
export function gridCells(craft: Slot[], unit: (item: string) => number): (string | null)[] {
  return craft.map((s) => (s && s.count >= unit(s.item) ? s.item : null));
}

/**
 * Take what the grid makes (`out`, already counted in the item's own units) onto the mouse: one piece comes off
 * each filled cell. Nothing happens (null) if the mouse holds something else, or too much to add it to.
 */
export function takeResult(craft: Slot[], held: Held, out: { item: string; count: number }, unit: (item: string) => number, maxOf: (item: string) => number): { craft: Slot[]; held: Held } | null {
  if (held && (held.item !== out.item || held.count + out.count > maxOf(out.item))) return null;
  const next = craft.map((s) => {
    if (!s || s.count < unit(s.item)) return s ? { ...s } : null;
    const left = s.count - unit(s.item);
    return left > 0 ? { item: s.item, count: left } : null;
  });
  return { craft: next, held: held ? { item: held.item, count: held.count + out.count } : { ...out } };
}
