import type { PropDef } from "../Node";
import { Node2D } from "./Node2D";
import { Sprite2D } from "./Sprite2D";
import { Signal } from "../Signal";
import { loadJSON } from "../resources";
import { playSound } from "../nodes/AudioPlayer";

/** What the pixel editor exports next to a sprite sheet (name.sprite.json). */
export type SpriteFramesData = {
  texture: string;
  hframes: number;
  vframes: number;
  /** `sounds` plays a sound file when a frame (by its place in the animation, from 0) is shown. */
  animations: Record<string, { frames: number[]; fps: number; loop: boolean; sounds?: Record<number, string> }>;
};

/**
 * A sprite that plays named animations (idle, run, jump…) from a .sprite.json made in the pixel editor.
 * In a script: `this.getNode<AnimatedSprite2D>("Sprite")!.play("run")`.
 */
export class AnimatedSprite2D extends Sprite2D {
  static override readonly typeName: string = "AnimatedSprite2D";
  static override props: PropDef[] = [
    ...Node2D.props,
    { name: "spriteFrames", kind: "file", options: [".sprite.json"] },
    { name: "animation", kind: "animation" },
    { name: "autoplay", kind: "boolean" },
    { name: "speedScale", kind: "number" },
    { name: "centered", kind: "boolean" },
    { name: "flipH", kind: "boolean" },
    { name: "flipV", kind: "boolean" },
    { name: "modulate", kind: "color" },
    { name: "opacity", kind: "number" },
    { name: "offset", kind: "vector2" },
    { name: "shader", kind: "file", options: [".shader"] },
    { name: "shaderParams", kind: "shaderParams" },
  ];

  /** Fired when a non-looping animation reaches its last frame. */
  readonly animationFinished = new Signal<[string]>();
  /** Start playing `animation` when the game starts. */
  autoplay = false;
  /** 2 = twice as fast. */
  speedScale = 1;
  /** The loaded .sprite.json (null until loaded). */
  data: SpriteFramesData | null = null;

  private _spriteFrames = "";
  private _animation = "";
  private _playing = false;
  private index = 0;
  private time = 0;
  private warned = new Set<string>();
  private framesLoad: Promise<void> = Promise.resolve();

  override get loaded(): Promise<void> {
    return this.framesLoad.then(() => this.textureLoad);
  }
  override set loaded(p: Promise<void>) {
    this.textureLoad = p;
  }
  private textureLoad: Promise<void> = Promise.resolve();

  get spriteFrames(): string {
    return this._spriteFrames;
  }
  set spriteFrames(path: string) {
    path = path ?? "";
    if (path === this._spriteFrames) return;
    this._spriteFrames = path;
    this.reload();
  }

  /** Load (or re-load, after the art changed) the .sprite.json. */
  reload(): Promise<void> {
    const path = this._spriteFrames;
    this.data = null;
    if (!path) return (this.framesLoad = Promise.resolve());
    this.framesLoad = loadJSON<SpriteFramesData>(path).then(
      (data) => {
        if (path !== this._spriteFrames) return;
        this.data = data;
        this.hframes = data.hframes;
        this.vframes = data.vframes;
        this.texture = data.texture;
        if (!this.anim(this._animation)) this._animation = this.animationNames()[0] ?? "";
        this.index = 0;
        this.showFrame();
      },
      (e) => console.error(`Failed to load sprite frames "${path}"`, e),
    );
    return this.framesLoad;
  }

  get animation(): string {
    return this._animation;
  }
  set animation(name: string) {
    if (this.data && !this.anim(name)) {
      this.warnUnknown(name);
      return;
    }
    this._animation = name ?? "";
    this.index = 0;
    this.time = 0;
    this.showFrame();
  }

  get playing(): boolean {
    return this._playing;
  }

  isPlaying(): boolean {
    return this._playing;
  }

  animationNames(): string[] {
    return Object.keys(this.data?.animations ?? {});
  }

  /** Play an animation (or the current one). Playing the one already running doesn't restart it. */
  play(name?: string): void {
    if (name !== undefined && name !== this._animation) {
      if (this.data && !this.anim(name)) return this.warnUnknown(name);
      this._animation = name;
      this.index = 0;
      this.time = 0;
      this.showFrame();
      this.frameSound();
    } else if (this._playing) {
      return;
    } else {
      // Replaying a one-shot that already finished starts it over.
      const a = this.anim(this._animation);
      if (a && !a.loop && this.index >= a.frames.length - 1) {
        this.index = 0;
        this.time = 0;
        this.showFrame();
        this.frameSound();
      }
    }
    this._playing = true;
  }

  stop(): void {
    this._playing = false;
  }

  override _engineStart(): void {
    if (this.autoplay) this.play();
  }

  override _engineProcess(delta: number): void {
    const a = this.anim(this._animation);
    if (!this._playing || !a || a.frames.length === 0) return;
    const step = 1 / Math.max(0.001, a.fps * this.speedScale);
    this.time += delta;
    while (this.time + 1e-9 >= step && this._playing) {
      this.time -= step;
      if (this.index < a.frames.length - 1) {
        this.index++;
        this.frameSound();
      } else if (a.loop) {
        this.index = 0;
        this.frameSound();
      } else {
        this._playing = false;
        this.time = 0;
        this.animationFinished.emit(this._animation);
      }
    }
    this.showFrame();
  }

  /** The sound on the frame being shown, if it has one. */
  private frameSound() {
    const path = this.anim(this._animation)?.sounds?.[this.index];
    if (path) playSound(path);
  }

  private anim(name: string) {
    return this.data?.animations[name];
  }

  private showFrame() {
    const a = this.anim(this._animation);
    if (a && a.frames.length) this.frame = a.frames[Math.min(this.index, a.frames.length - 1)];
  }

  private warnUnknown(name: string) {
    if (this.warned.has(name)) return;
    this.warned.add(name);
    console.warn(`"${this.name}" has no animation called "${name}". It has: ${this.animationNames().join(", ") || "none"}.`);
  }
}
