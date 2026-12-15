import { Area2D, Node } from "@engine/runtime";

/** Bobs up and down (its sprite spins on its own), and disappears when the player touches it. */
export default class Coin extends Area2D {
  private time = Math.random();
  private baseY = 0;

  _ready() {
    this.baseY = this.position.y;
    this.bodyEntered.connect((body) => {
      if (body.name !== "Player") return;
      this.getNode<Node & { addCoin(): void }>("../../HUD")?.addCoin();
      this.queueFree();
    });
  }

  _process(delta: number) {
    this.time += delta;
    this.position.y = this.baseY + Math.round(Math.sin(this.time * 3) * 2);
  }
}
