import { Panel, Label, AudioPlayer, Game } from "@engine/runtime";
import type Global from "./Global";

/** Shows coins and time; when every coin is collected, saves the time and goes back to the title. */
export default class Hud extends Panel {
  private coins = 0;
  private total = 0;
  private time = 0;
  private done = false;
  private leaveIn = 0;

  _ready() {
    this.total = Game.getNodesInGroup("coins").length;
    this.refresh();
  }

  _process(delta: number) {
    if (!this.done) {
      this.time += delta;
      this.refresh();
    } else if ((this.leaveIn -= delta) <= 0 && this.leaveIn > -1) {
      this.leaveIn = -1;
      void Game.changeScene("scenes/title.scene.json", { fade: 0.8 });
    }
  }

  addCoin() {
    this.coins++;
    this.getNode<AudioPlayer>("CoinSound")?.play();
    if (this.coins >= this.total && !this.done) {
      this.done = true;
      this.leaveIn = 2.5;
      const record = Game.autoload<Global>("Global")?.finishRun(this.time);
      const label = this.getNode<Label>("Score");
      if (label) label.text = `All coins in ${this.time.toFixed(1)}s${record ? " — new best! 🎉" : ""}`;
      return;
    }
    this.refresh();
  }

  private refresh() {
    const label = this.getNode<Label>("Score");
    if (label) label.text = `Coins: ${this.coins} / ${this.total}   ⏱ ${this.time.toFixed(1)}s`;
  }
}
