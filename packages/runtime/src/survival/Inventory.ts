import { Node, type PropDef } from "../Node";
import { Signal } from "../Signal";
import { Items } from "./items";

export type Slot = { item: string; count: number } | null;

/** "wood: 5, stone: 2" → [["wood", 5], ["stone", 2]] */
function parseList(text: string): [string, number][] {
  return text
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const [id, n] = part.split(":").map((s) => s.trim());
      return [id, n === undefined ? 1 : Math.max(0, Math.floor(Number(n) || 0))] as [string, number];
    })
    .filter(([id, n]) => id && n > 0);
}

/**
 * A bag of item stacks in numbered slots: the player's backpack, a chest, a furnace's output. Items stack up to
 * their `maxStack` (see Items). `changed` fires whenever the contents change, so a HUD can redraw.
 */
export class Inventory extends Node {
  static override readonly typeName: string = "Inventory";
  static override props: PropDef[] = [
    { name: "size", kind: "number" },
    { name: "startWith", kind: "string" },
  ];

  /** How many slots. */
  get size(): number {
    return this._slots.length;
  }
  set size(n: number) {
    const size = Math.max(0, Math.floor(Number(n) || 0));
    if (size === this._slots.length) return;
    this._slots = Array.from({ length: size }, (_, i) => this._slots[i] ?? null);
    this.changed.emit();
  }
  /** Items it starts with when the game starts, written like "wood: 5, stone: 2". */
  startWith = "";
  readonly changed = new Signal<[]>();
  private _slots: Slot[] = Array(20).fill(null);

  /** The slots, in order: each is { item, count } or null. */
  get slots(): Slot[] {
    return this._slots.map((s) => (s ? { ...s } : null));
  }

  /** Put items in. Returns how many didn't fit (0 when everything did). */
  add(item: string, count = 1): number {
    let left = Math.max(0, Math.floor(count));
    const max = Items.get(item).maxStack;
    for (const s of this._slots) {
      if (!left) break;
      if (s && s.item === item && s.count < max) {
        const n = Math.min(left, max - s.count);
        s.count += n;
        left -= n;
      }
    }
    for (let i = 0; i < this._slots.length && left; i++) {
      if (this._slots[i]) continue;
      const n = Math.min(left, max);
      this._slots[i] = { item, count: n };
      left -= n;
    }
    if (left !== Math.floor(count)) this.changed.emit();
    return left;
  }

  /** Take items out, but only if there are enough. True when they were taken. */
  remove(item: string, count = 1): boolean {
    let left = Math.floor(count);
    if (left <= 0) return true;
    if (this.count(item) < left) return false;
    for (let i = this._slots.length - 1; i >= 0 && left; i--) {
      const s = this._slots[i];
      if (!s || s.item !== item) continue;
      const n = Math.min(left, s.count);
      s.count -= n;
      left -= n;
      if (!s.count) this._slots[i] = null;
    }
    this.changed.emit();
    return true;
  }

  /** How many of an item it holds. */
  count(item: string): number {
    return this._slots.reduce((n, s) => n + (s && s.item === item ? s.count : 0), 0);
  }

  has(item: string, count = 1): boolean {
    return this.count(item) >= count;
  }

  /** No empty slot left (a stack might still have room). */
  isFull(): boolean {
    return this._slots.every((s) => s !== null);
  }

  /** Move a slot's stack to another slot: merges with the same item (up to the stack limit) or swaps. */
  moveSlot(from: number, to: number): void {
    const a = this._slots[from], b = this._slots[to];
    if (from === to || a === undefined || b === undefined || !a) return;
    if (b && b.item === a.item) {
      const n = Math.min(a.count, Items.get(a.item).maxStack - b.count);
      b.count += n;
      a.count -= n;
      if (!a.count) this._slots[from] = null;
    } else {
      this._slots[to] = a;
      this._slots[from] = b;
    }
    this.changed.emit();
  }

  /** Put a stack (or null for empty) straight into one slot, replacing what was there. Kept to the item's stack limit. */
  setSlot(index: number, slot: Slot): void {
    if (!Number.isInteger(index) || index < 0 || index >= this._slots.length) return;
    const n = slot ? Math.min(Math.floor(slot.count), Items.get(slot.item).maxStack) : 0;
    this._slots[index] = slot && n > 0 ? { item: slot.item, count: n } : null;
    this.changed.emit();
  }

  clear(): void {
    this._slots = this._slots.map(() => null);
    this.changed.emit();
  }

  /** The contents as plain data, for SaveData. */
  toJSON(): { size: number; slots: Slot[] } {
    return { size: this.size, slots: this.slots };
  }

  /** Put back contents saved with toJSON. */
  load(data: { size?: number; slots?: Slot[] }): void {
    if (typeof data?.size === "number") this.size = data.size;
    const slots = Array.isArray(data?.slots) ? data.slots : [];
    this._slots = this._slots.map((_, i) => {
      const s = slots[i];
      return s && typeof s.item === "string" && s.count > 0 ? { item: s.item, count: Math.floor(s.count) } : null;
    });
    this.changed.emit();
  }

  override _engineStart(): void {
    for (const [item, n] of parseList(this.startWith)) this.add(item, n);
  }
}
