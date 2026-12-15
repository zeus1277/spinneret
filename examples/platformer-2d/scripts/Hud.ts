import { Panel, Label, AudioPlayer } from "@engine/runtime";

/** Shows how many coins you have. */
export default class Hud extends Panel {
  private coins = 0;
  private total = 0;

  _ready() {
    this.total = this.getNode("../Coins")?.children.length ?? 0;
    this.refresh();
  }

  addCoin() {
    this.coins++;
    this.getNode<AudioPlayer>("CoinSound")?.play();
    this.refresh();
  }

  private refresh() {
    const label = this.getNode<Label>("Score");
    if (!label) return;
    label.text = this.coins >= this.total ? `All ${this.total} coins! 🎉` : `Coins: ${this.coins} / ${this.total}`;
  }
}
