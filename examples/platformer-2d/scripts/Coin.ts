import { Area2D, Node, Node2D, Game } from "@engine/runtime";

/** Disappears in a burst of sparkles when the player touches it (the Bob AnimationPlayer makes it float). */
export default class Coin extends Area2D {
  _ready() {
    this.bodyEntered.connect((body) => {
      if (body.name !== "Player") return;
      this.getNode<Node & { addCoin(): void }>("../../HUD")?.addCoin();
      void this.sparkle();
      this.queueFree();
    });
  }

  private async sparkle() {
    const { x, y } = this.globalPosition;
    const fx = (await Game.instantiate("scenes/sparkle.scene.json")) as Node2D;
    fx.position.set(x, y);
    Game.currentScene?.addChild(fx);
  }
}
