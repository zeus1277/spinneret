import { StaticBody2D } from "@engine/runtime";

/** A platform that goes up and down forever. Stand on it to ride (and jump up through it: it's one-way). */
export default class Lift extends StaticBody2D {
  travel = 48; // pixels up
  seconds = 2;

  _ready() {
    const bottom = this.position.y;
    this.tween()
      .to(this.position, { y: bottom - this.travel }, this.seconds, "inOutQuad")
      .delay(0.5)
      .to(this.position, { y: bottom }, this.seconds, "inOutQuad")
      .delay(0.5)
      .loop();
  }
}
