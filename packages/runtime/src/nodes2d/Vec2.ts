/** An {x, y} that writes straight through to something else (e.g. a three.js position). */
export class Vec2 {
  constructor(private target: { x: number; y: number }) {}
  get x() {
    return this.target.x;
  }
  set x(v: number) {
    this.target.x = v;
  }
  get y() {
    return this.target.y;
  }
  set y(v: number) {
    this.target.y = v;
  }
  set(x: number, y: number): this {
    this.target.x = x;
    this.target.y = y;
    return this;
  }
  copy(v: { x: number; y: number }): this {
    return this.set(v.x, v.y);
  }
  toArray(): [number, number] {
    return [this.target.x, this.target.y];
  }
  /** A plain copy you can keep without it changing. */
  clone(): { x: number; y: number } {
    return { x: this.target.x, y: this.target.y };
  }
  length(): number {
    return Math.hypot(this.target.x, this.target.y);
  }
}
