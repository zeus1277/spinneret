import { Node, type PropDef } from "../Node";
import { Signal } from "../Signal";
import type { Inventory } from "./Inventory";
import { Recipes } from "./recipes";

type Job = { id: string; into: Inventory; left: number; total: number };

/**
 * Something that crafts over time, like a furnace, kiln or workbench. `start` takes a recipe's inputs right away;
 * after the recipe's time the outputs go into the inventory (and wait there if it's full). Several jobs queue up.
 */
export class CraftingStation extends Node {
  static override readonly typeName: string = "CraftingStation";
  static override props: PropDef[] = [{ name: "station", kind: "string" }];

  /** Which recipes it makes: those with this station ("furnace"). */
  station = "workbench";
  readonly started = new Signal<[id: string]>();
  readonly crafted = new Signal<[id: string]>();
  private jobs: Job[] = [];
  private waiting: { id: string; into: Inventory; outputs: [string, number][] }[] = [];

  /** Start a recipe, taking its inputs from `from`; the outputs go to `into` (or back to `from`). */
  start(id: string, from: Inventory, into: Inventory = from): boolean {
    const r = Recipes.get(id);
    if (!r || r.station !== this.station) return false;
    if (!Object.entries(r.inputs).every(([item, n]) => from.has(item, n))) return false;
    for (const [item, n] of Object.entries(r.inputs)) from.remove(item, n);
    this.jobs.push({ id, into, left: r.time, total: r.time });
    if (this.jobs.length === 1) this.started.emit(id);
    return true;
  }

  /** Something is being made. */
  get busy(): boolean {
    return this.jobs.length > 0;
  }
  /** The recipe being made now, or null. */
  get current(): string | null {
    return this.jobs[0]?.id ?? null;
  }
  /** How far the current job is, 0 to 1. */
  get progress(): number {
    const j = this.jobs[0];
    return !j ? 0 : j.total <= 0 ? 1 : 1 - j.left / j.total;
  }
  /** Jobs waiting behind the current one. */
  get queued(): number {
    return Math.max(0, this.jobs.length - 1);
  }

  /** Stop everything; inputs already taken are not given back. */
  cancel(): void {
    this.jobs = [];
  }

  override _engineProcess(delta: number): void {
    // Results that didn't fit before: try again.
    this.waiting = this.waiting.filter((w) => {
      w.outputs = w.outputs.map(([item, n]) => [item, w.into.add(item, n)] as [string, number]).filter(([, n]) => n > 0);
      if (w.outputs.length) return true;
      this.crafted.emit(w.id);
      return false;
    });
    let dt = delta;
    while (this.jobs.length && dt >= 0) {
      const j = this.jobs[0];
      const used = Math.min(j.left, dt);
      j.left -= used;
      dt -= used;
      if (j.left > 1e-9) break;
      this.jobs.shift();
      const r = Recipes.get(j.id);
      const outputs = Object.entries(r?.outputs ?? {})
        .map(([item, n]) => [item, j.into.add(item, n)] as [string, number])
        .filter(([, n]) => n > 0);
      if (outputs.length) this.waiting.push({ id: j.id, into: j.into, outputs });
      else this.crafted.emit(j.id);
      if (this.jobs.length) this.started.emit(this.jobs[0].id);
      if (dt <= 0) break;
    }
  }
}
