import type { PropDef } from "../Node";
import { Node } from "../Node";
import { Node3D } from "./Node3D";
import { getAudioBackend, whenAudioReady, type Voice } from "../audio/audio";
import { resolveResourceUrl } from "../resources";
import type * as THREE from "three";

const AUDIO_PROPS: PropDef[] = [
  { name: "stream", kind: "file", options: [".mp3", ".ogg", ".wav"] },
  { name: "volume", kind: "number" },
  { name: "loop", kind: "boolean" },
  { name: "autoplay", kind: "boolean" },
];

/** Shared playback logic for AudioPlayer and AudioPlayer3D. */
class Playback {
  stream = "";
  private _volume = 1;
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
    this.voice?.setVolume(this._volume);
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
      this.voice.setBuffer(buffer);
      this.voice.setLoop(this._loop);
      this.voice.setVolume(this._volume);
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
