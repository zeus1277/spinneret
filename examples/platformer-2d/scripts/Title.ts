import { Node2D, Button, Label, Input, Game } from "@engine/runtime";
import type Global from "./Global";

/** The title screen: shows the best time and starts the level. */
export default class Title extends Node2D {
  private starting = false;

  _ready() {
    const best = Game.autoload<Global>("Global")?.best ?? 0;
    const label = this.getNode<Label>("Best");
    if (label) label.text = best ? `Best time: ${best.toFixed(1)}s` : "Collect every coin as fast as you can!";
    this.getNode<Button>("Play")?.pressed.connect(() => this.start());
    this.getNode<Button>("Night")?.pressed.connect(() => this.start("scenes/night.scene.json"));
  }

  _process() {
    if (Input.isActionJustPressed("ui_accept")) this.start();
  }

  private start(scene = "scenes/main.scene.json") {
    if (this.starting) return;
    this.starting = true;
    void Game.changeScene(scene, { fade: 0.5 });
  }
}
