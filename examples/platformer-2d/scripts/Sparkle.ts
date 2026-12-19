import { Particles2D } from "@engine/runtime";

/** A one-shot burst (scenes/sparkle.scene.json) that removes itself when it's done. */
export default class Sparkle extends Particles2D {
  _ready() {
    this.finished.connect(() => this.queueFree());
  }
}
