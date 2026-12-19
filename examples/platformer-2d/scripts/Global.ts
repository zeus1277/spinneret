import { Node, SaveData } from "@engine/runtime";

/**
 * Always loaded (Project Settings → Autoload), so it survives scene changes.
 * Keeps the best time, saved between plays with SaveData.
 */
export default class Global extends Node {
  /** Fastest time to collect every coin, in seconds (0 = never finished). */
  best = 0;

  _ready() {
    this.best = SaveData.get("best", 0);
  }

  /** Returns true if this run is a new best. */
  finishRun(seconds: number): boolean {
    if (this.best && seconds >= this.best) return false;
    this.best = seconds;
    SaveData.set("best", seconds);
    return true;
  }
}
