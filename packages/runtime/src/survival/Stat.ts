import { Node, type PropDef } from "../Node";
import { Signal } from "../Signal";

/**
 * A number that stays between 0 and a maximum: health, hunger, stamina, oxygen. `regen` changes it every second
 * (negative drains it, like hunger). `emptied` and `filled` fire once each time it reaches 0 or the maximum.
 */
export class Stat extends Node {
  static override readonly typeName: string = "Stat";
  static override props: PropDef[] = [
    { name: "max", kind: "number" },
    { name: "value", kind: "number" },
    { name: "regen", kind: "number" },
  ];

  /** Per second: positive fills it back up, negative drains it. */
  regen = 0;
  readonly changed = new Signal<[value: number]>();
  readonly emptied = new Signal<[]>();
  readonly filled = new Signal<[]>();
  private _max = 100;
  private _value = 100;

  get max(): number {
    return this._max;
  }
  set max(n: number) {
    this._max = Math.max(0, Number(n) || 0);
    if (this._value > this._max) this.value = this._max;
  }

  get value(): number {
    return this._value;
  }
  set value(n: number) {
    const v = Math.min(this._max, Math.max(0, Number.isFinite(Number(n)) ? Number(n) : 0));
    if (v === this._value) return;
    const was = this._value;
    this._value = v;
    this.changed.emit(v);
    if (v === 0 && was > 0) this.emptied.emit();
    if (v === this._max && was < this._max) this.filled.emit();
  }

  /** value / max, 0 to 1: handy for a ProgressBar. */
  get fraction(): number {
    return this._max > 0 ? this._value / this._max : 0;
  }
  get isEmpty(): boolean {
    return this._value <= 0;
  }

  override _engineProcess(delta: number): void {
    if (this.regen) this.value = this._value + this.regen * delta;
  }
}
