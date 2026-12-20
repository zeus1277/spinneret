import { CharacterBody2D, Input, Sprite2D } from "@engine/runtime";

/** Walks in 8 directions. Its position is at its feet (the sprite has an Offset), so Y Sort puts it behind walls and trees. */
export default class Player extends CharacterBody2D {
  speed = 70;

  _physicsProcess(delta: number) {
    const x = Input.getAxis("move_left", "move_right");
    const y = Input.getAxis("move_forward", "move_back");
    const len = Math.hypot(x, y) || 1;
    // Isometric screens look squashed vertically, so up/down moves a little slower.
    this.velocity = { x: (x / len) * this.speed, y: (y / len) * this.speed * 0.6 };
    if (x) this.getNode<Sprite2D>("Sprite")!.flipH = x < 0;
    this.moveAndSlide(delta);
  }
}
