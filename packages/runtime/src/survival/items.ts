/** One kind of item: wood, an iron sword. `maxStack` is how many fit in one inventory slot. */
export type ItemDef = { id: string; name: string; maxStack: number; [extra: string]: unknown };

const defs = new Map<string, ItemDef>();

/**
 * The game's list of items. Define them once (an autoload's start is a good place); items nobody defined
 * still work, with their id as the name and stacks of 99.
 */
export const Items = {
  define(def: { id: string; name?: string; maxStack?: number; [extra: string]: unknown }): ItemDef {
    const d: ItemDef = { ...def, id: def.id, name: def.name ?? def.id, maxStack: Math.max(1, Math.floor(def.maxStack ?? 99)) };
    defs.set(d.id, d);
    return d;
  },
  get(id: string): ItemDef {
    return defs.get(id) ?? { id, name: id, maxStack: 99 };
  },
  all(): ItemDef[] {
    return [...defs.values()];
  },
  /** Forget every definition. */
  clear(): void {
    defs.clear();
  },
};
