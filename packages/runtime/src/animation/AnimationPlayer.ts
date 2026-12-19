import { Node, type PropDef } from "../Node";
import { Signal } from "../Signal";
import { getPropValue, propsOf, setPropValue } from "../scene";
import { sampleTrack, type AnimationLibrary } from "./Animation";

/**
 * Plays keyframed animations of any node property (position, modulate, frame, visible…), like Godot's AnimationPlayer.
 * Track paths are relative to this node's parent, so "Sprite" is a sibling.
 */
export class AnimationPlayer extends Node {
  static override readonly typeName: string = "AnimationPlayer";
  static override props: PropDef[] = [
    { name: "animations", kind: "animations" },
    { name: "autoplay", kind: "animation" },
    { name: "speedScale", kind: "number" },
  ];

  animations: AnimationLibrary = {};
  autoplay = "";
  speedScale = 1;
  readonly animationFinished = new Signal<[string]>();

  private _current = "";
  private _time = 0;
  private _playing = false;
  private warned = new Set<string>();

  get currentAnimation(): string {
    return this._current;
  }
  get currentTime(): number {
    return this._time;
  }

  animationNames(): string[] {
    return Object.keys(this.animations);
  }

  isPlaying(): boolean {
    return this._playing;
  }

  /** Play an animation from the start (or resume the current one). */
  play(name?: string): void {
    const n = name ?? this._current;
    if (!this.animations[n]) {
      if (n && !this.warned.has(n)) {
        this.warned.add(n);
        console.warn(`AnimationPlayer "${this.name}" has no animation "${n}"`);
      }
      return;
    }
    if (n !== this._current || !this._playing) {
      if (n !== this._current || this._time >= this.animations[n].length) this._time = 0;
      this._current = n;
    }
    this._playing = true;
    this.apply(n, this._time);
  }

  pause(): void {
    this._playing = false;
  }

  /** Stop; with reset, jump back to the first frame. */
  stop(reset = false): void {
    this._playing = false;
    if (reset && this._current) {
      this._time = 0;
      this.apply(this._current, 0);
    }
  }

  seek(time: number, apply = false): void {
    const a = this.animations[this._current];
    this._time = a ? Math.max(0, Math.min(time, a.length)) : time;
    if (apply && a) this.apply(this._current, this._time);
  }

  /** Set every track's property to its value at `time`. */
  apply(name: string, time: number): void {
    const a = this.animations[name];
    const base = this.parent;
    if (!a || !base) return;
    for (const tr of a.tracks) {
      const target = base.getNode(tr.path);
      const def = target && propsOf(target).find((d) => d.name === tr.prop);
      if (!target || !def) continue;
      const v = sampleTrack(tr, time);
      if (v !== undefined) setPropValue(target, def, v);
    }
  }

  /** The current value of a track's property (the editor uses this when keying). */
  static readTrackValue(target: Node, prop: string): unknown {
    const def = propsOf(target).find((d) => d.name === prop);
    return def ? getPropValue(target, def) : undefined;
  }

  override _engineStart(): void {
    if (this.autoplay) {
      this._current = this.autoplay;
      this._time = 0;
      this.play(this.autoplay);
    }
  }

  override _engineProcess(delta: number): void {
    const a = this.animations[this._current];
    if (!this._playing || !a) return;
    this._time += delta * this.speedScale;
    const len = Math.max(a.length, 1e-6);
    if (this._time >= len) {
      if (a.loop) this._time %= len;
      else {
        this._time = a.length;
        this._playing = false;
        this.apply(this._current, this._time);
        this.animationFinished.emit(this._current);
        return;
      }
    }
    this.apply(this._current, this._time);
  }
}
