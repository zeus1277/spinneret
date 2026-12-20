import { PointLight2D } from "@engine/runtime";

/** A flickering torch light. */
export default class Torch extends PointLight2D {
  private base = 1;
  private time = Math.random() * 10;

  _ready() {
    this.base = this.energy;
  }

  _process(delta: number) {
    this.time += delta;
    this.energy = this.base * (0.92 + Math.sin(this.time * 13) * 0.04 + Math.random() * 0.08);
  }
}
