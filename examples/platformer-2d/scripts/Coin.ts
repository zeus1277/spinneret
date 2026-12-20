import { Area2D, Node, Node2D, Label2D, Game } from "@engine/runtime";

/** Disappears in a burst of sparkles when the player touches it (the Bob AnimationPlayer makes it float). */
export default class Coin extends Area2D {
  _ready() {
    this.bodyEntered.connect((body) => {
      if (body.name !== "Player") return;
      (body as Node & { flash?(): void }).flash?.();
      this.getNode<Node & { addCoin(): void }>("../../HUD")?.addCoin();
      void this.sparkle();
      this.popText("+1");
      this.queueFree();
    });
  }

  /** A "+1" that floats up and fades (added to the scene, so it outlives the coin). */
  private popText(text: string) {
    const scene = Game.currentScene;
    if (!scene) return;
    const label = new Label2D();
    label.text = text;
    label.fontSize = 9;
    label.color = "#ffe066";
    label.outlineSize = 2;
    const { x, y } = this.globalPosition;
    label.position.set(x, y - 8);
    scene.addChild(label);
    label
      .tween()
      .to(label.position, { y: y - 28 }, 0.7, "outQuad")
      .parallel()
      .to(label, { opacity: 0 }, 0.7, "inQuad")
      .call(() => label.queueFree());
  }

  private async sparkle() {
    const { x, y } = this.globalPosition;
    const fx = (await Game.instantiate("scenes/sparkle.scene.json")) as Node2D;
    fx.position.set(x, y);
    Game.currentScene?.addChild(fx);
  }
}
