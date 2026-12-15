import { Area2D, Node, Sprite2D } from "@engine/runtime";

/** Spins, and disappears when the player touches it. */
export default class Coin extends Area2D {
  private sprite: Sprite2D | null = null;
  private time = Math.random();
  private baseY = 0;

  _ready() {
    this.sprite = this.getNode<Sprite2D>("Sprite");
    this.baseY = this.position.y;
    this.bodyEntered.connect((body) => {
      if (body.name !== "Player") return;
      this.getNode<Node & { addCoin(): void }>("../../HUD")?.addCoin();
      this.queueFree();
    });
  }

  _process(delta: number) {
    this.time += delta;
    if (this.sprite) this.sprite.frame = Math.floor(this.time * 8) % 4;
    this.position.y = this.baseY + Math.round(Math.sin(this.time * 3) * 2);
  }
}
