import { Node, type PropDef } from "../Node";
import { Signal } from "../Signal";

/** Counts down and fires `timeout`, like Godot's Timer. Stops counting while the game is paused (if pausable). */
export class Timer extends Node {
  static override readonly typeName: string = "Timer";
  static override props: PropDef[] = [
    { name: "waitTime", kind: "number" },
    { name: "oneShot", kind: "boolean" },
    { name: "autostart", kind: "boolean" },
  ];

  /** Seconds between timeouts. */
  waitTime = 1;
  /** Fire once and stop (otherwise it repeats). */
  oneShot = false;
  /** Start counting when the game starts. */
  autostart = false;
  readonly timeout = new Signal<[]>();
  private left = 0;
  private running = false;

  get timeLeft(): number {
    return this.running ? this.left : 0;
  }

  /** Start (or restart) counting down; optionally with a different time. */
  start(seconds?: number): void {
    if (seconds !== undefined) this.waitTime = seconds;
    this.left = this.waitTime;
    this.running = true;
  }

  stop(): void {
    this.running = false;
  }

  isStopped(): boolean {
    return !this.running;
  }

  override _engineStart(): void {
    if (this.autostart) this.start();
  }

  override _engineProcess(delta: number): void {
    if (!this.running) return;
    this.left -= delta;
    if (this.left > 1e-9) return;
    if (this.oneShot) this.running = false;
    else this.left += Math.max(this.waitTime, 1e-3);
    this.timeout.emit();
  }
}
