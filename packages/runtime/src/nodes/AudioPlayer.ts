import type { PropDef } from "../Node";
import { Node } from "../Node";
import { Node3D } from "./Node3D";
import { getAudioBackend, whenAudioReady, busGain, onBusChange, type Voice } from "../audio/audio";
import { resolveResourceUrl } from "../resources";
import type * as THREE from "three";

const AUDIO_PROPS: PropDef[] = [
  { name: "stream", kind: "file", options: [".mp3", ".ogg", ".wav"] },
  { name: "volume", kind: "number" },
  { name: "loop", kind: "boolean" },
  { name: "autoplay", kind: "boolean" },
  { name: "bus", kind: "string" },
  { name: "pitch", kind: "number" },
  { name: "pitchRandom", kind: "number" },
];

/** Shared playback logic for AudioPlayer and AudioPlayer3D. */
class Playback {
  stream = "";
  /** Which volume group it belongs to: "music", "sfx" (default) or your own name. */
  bus = "sfx";
  /** Playback speed: 1 = normal, 2 = higher and faster, 0.5 = lower and slower. */
  pitch = 1;
  /** Each play picks a pitch up to this much higher or lower (0.1 = ±10%), so repeated sounds don't get boring. */
  pitchRandom = 0;
  private _volume = 1;
  private unlisten: (() => void) | null = null;
  private _loop = false;
  private voice: Voice | null = null;
  private wanted = 0; // bumps on every play/stop so stale async starts give up

  constructor(
    private positional: boolean,
    private object?: () => THREE.Object3D,
  ) {}

  get volume() {
    return this._volume;
  }
  set volume(v: number) {
    this._volume = Math.max(0, Number(v) || 0);
    this.applyVolume();
  }
  private applyVolume() {
    this.voice?.setVolume(this._volume * busGain(this.bus));
  }
  get loop() {
    return this._loop;
  }
  set loop(l: boolean) {
    this._loop = !!l;
    this.voice?.setLoop(this._loop);
  }
  get playing() {
    return this.voice?.isPlaying() ?? false;
  }

  async play() {
    const ticket = ++this.wanted;
    if (!this.stream) return;
    const backend = getAudioBackend();
    try {
      const buffer = await backend.load(resolveResourceUrl(this.stream));
      await whenAudioReady();
      if (ticket !== this.wanted) return;
      this.voice ??= backend.createVoice({ positional: this.positional, object: this.object?.() });
      this.unlisten ??= onBusChange(() => this.applyVolume());
      this.voice.setBuffer(buffer);
      this.voice.setLoop(this._loop);
      const spread = Math.max(0, this.pitchRandom);
      const rate = Math.max(0.05, (Number(this.pitch) || 1) * (1 + (Math.random() * 2 - 1) * spread));
      this.voice.setPlaybackRate?.(rate);
      this.applyVolume();
      this.voice.play();
    } catch (e) {
      console.error(`Couldn't play sound "${this.stream}"`, e);
    }
  }

  stop() {
    this.wanted++;
    this.voice?.stop();
  }
}

/**
 * Play a sound file once, without a node: `playSound("assets/coin.wav")`. Used by sound keys on animations too.
 */
export function playSound(stream: string, opts: { volume?: number; bus?: string; pitch?: number; pitchRandom?: number } = {}): void {
  if (!stream) return;
  const p = new Playback(false);
  p.stream = stream;
  if (opts.volume !== undefined) p.volume = opts.volume;
  if (opts.bus) p.bus = opts.bus;
  if (opts.pitch !== undefined) p.pitch = opts.pitch;
  if (opts.pitchRandom !== undefined) p.pitchRandom = opts.pitchRandom;
  void p.play();
}

/** Plays a sound or music track (not positional). `this.getNode("Jump").play()` */
export class AudioPlayer extends Node {
  static override readonly typeName: string = "AudioPlayer";
  static override props: PropDef[] = [...AUDIO_PROPS];
  autoplay = false;
  private sound = new Playback(false);

  get stream() {
    return this.sound.stream;
  }
  set stream(s: string) {
    this.sound.stream = s ?? "";
  }
  get volume() {
    return this.sound.volume;
  }
  set volume(v: number) {
    this.sound.volume = v;
  }
  get loop() {
    return this.sound.loop;
  }
  set loop(l: boolean) {
    this.sound.loop = l;
  }
  get bus() {
    return this.sound.bus;
  }
  set bus(b: string) {
    this.sound.bus = b || "sfx";
    this.sound.volume = this.sound.volume; // re-apply with the new bus
  }
  get pitch() {
    return this.sound.pitch;
  }
  set pitch(p: number) {
    this.sound.pitch = Number(p) || 1;
  }
  get pitchRandom() {
    return this.sound.pitchRandom;
  }
  set pitchRandom(p: number) {
    this.sound.pitchRandom = Math.max(0, Number(p) || 0);
  }
  get playing() {
    return this.sound.playing;
  }
  play(): void {
    void this.sound.play();
  }
  stop(): void {
    this.sound.stop();
  }
  override _engineStart(): void {
    if (this.autoplay) this.play();
  }
}

/** A sound that comes from a place in the world: louder when the camera is close. */
export class AudioPlayer3D extends Node3D {
  static override readonly typeName: string = "AudioPlayer3D";
  static override props: PropDef[] = [...Node3D.props, ...AUDIO_PROPS];
  autoplay = false;
  private sound = new Playback(true, () => this.object3d);

  get stream() {
    return this.sound.stream;
  }
  set stream(s: string) {
    this.sound.stream = s ?? "";
  }
  get volume() {
    return this.sound.volume;
  }
  set volume(v: number) {
    this.sound.volume = v;
  }
  get loop() {
    return this.sound.loop;
  }
  set loop(l: boolean) {
    this.sound.loop = l;
  }
  get bus() {
    return this.sound.bus;
  }
  set bus(b: string) {
    this.sound.bus = b || "sfx";
    this.sound.volume = this.sound.volume; // re-apply with the new bus
  }
  get pitch() {
    return this.sound.pitch;
  }
  set pitch(p: number) {
    this.sound.pitch = Number(p) || 1;
  }
  get pitchRandom() {
    return this.sound.pitchRandom;
  }
  set pitchRandom(p: number) {
    this.sound.pitchRandom = Math.max(0, Number(p) || 0);
  }
  get playing() {
    return this.sound.playing;
  }
  play(): void {
    void this.sound.play();
  }
  stop(): void {
    this.sound.stop();
  }
  override _engineStart(): void {
    if (this.autoplay) this.play();
  }
}
