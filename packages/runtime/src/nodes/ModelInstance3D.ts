import * as THREE from "three";
import type { PropDef } from "../Node";
import { Node3D } from "./Node3D";
import { loadModel } from "../resources";
import { Signal } from "../Signal";

/** Shows a 3D model file (.glb / .gltf — what Blender exports). */
export class ModelInstance3D extends Node3D {
  static override readonly typeName: string = "ModelInstance3D";
  static override props: PropDef[] = [
    ...Node3D.props,
    { name: "model", kind: "file", options: [".glb", ".gltf"] },
    { name: "animation", kind: "animation" },
    { name: "autoplay", kind: "boolean" },
    { name: "loop", kind: "boolean" },
    { name: "speedScale", kind: "number" },
    { name: "castShadow", kind: "boolean" },
    { name: "receiveShadow", kind: "boolean" },
  ];

  private _cast = true;
  private _receive = true;
  get castShadow(): boolean {
    return this._cast;
  }
  set castShadow(on: boolean) {
    this._cast = !!on;
    this.applyShadows();
  }
  get receiveShadow(): boolean {
    return this._receive;
  }
  set receiveShadow(on: boolean) {
    this._receive = !!on;
    this.applyShadows();
  }
  private applyShadows() {
    this.content?.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = this._cast;
        o.receiveShadow = this._receive;
      }
    });
  }

  /** Which animation clip (Blender action) to play. */
  animation = "";
  autoplay = false;
  loop = true;
  speedScale = 1;
  readonly animationFinished = new Signal<[string]>();

  private mixer: THREE.AnimationMixer | null = null;
  private action: THREE.AnimationAction | null = null;
  private _playing = false;

  /** Resolves when the current model has finished loading (or failed). */
  loaded: Promise<void> = Promise.resolve();
  private _model = "";
  private content: THREE.Object3D | null = null;
  private loadId = 0;

  get model(): string {
    return this._model;
  }

  set model(path: string) {
    path = path ?? "";
    if (path === this._model) return;
    this._model = path;
    const id = ++this.loadId;
    this.setContent(null);
    if (!path) {
      this.loaded = Promise.resolve();
      return;
    }
    this.loaded = loadModel(path).then(
      (obj) => {
        if (id === this.loadId) this.setContent(obj);
      },
      (error) => {
        if (id === this.loadId) console.error(`Failed to load model "${path}"`, error);
      },
    );
  }

  private setContent(obj: THREE.Object3D | null) {
    if (this.content) this.object3d.remove(this.content);
    this.mixer?.stopAllAction();
    this.mixer = null;
    this.action = null;
    this.content = obj;
    if (!obj) return;
    this.object3d.add(obj);
    this.applyShadows();
    this.mixer = new THREE.AnimationMixer(obj);
    this.mixer.addEventListener("finished", (e) => {
      if (e.action !== this.action) return;
      this._playing = false;
      this.animationFinished.emit(this.animation);
    });
    if (this._playing) this.startClip(this.animation, 0);
  }

  animationNames(): string[] {
    return (this.content?.animations ?? []).map((c) => c.name);
  }

  isPlaying(): boolean {
    return this._playing;
  }

  /** Play a clip, cross-fading from the current one over `fade` seconds. */
  play(name?: string, fade = 0.2): void {
    const n = name ?? this.animation;
    if (!n) return;
    if (n === this.animation && this._playing) return;
    this.animation = n;
    this._playing = true;
    this.startClip(n, fade);
  }

  stop(): void {
    this._playing = false;
    this.action?.stop();
    this.action = null;
  }

  private startClip(name: string, fade: number) {
    if (!this.mixer || !this.content) return; // starts once the model has loaded
    const clip = THREE.AnimationClip.findByName(this.content.animations, name);
    if (!clip) {
      console.warn(`Model "${this._model}" has no animation "${name}" (it has: ${this.animationNames().join(", ") || "none"})`);
      this._playing = false;
      return;
    }
    const next = this.mixer.clipAction(clip);
    next.reset();
    next.setLoop(this.loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    next.clampWhenFinished = !this.loop;
    next.play();
    if (this.action && this.action !== next && fade > 0) this.action.crossFadeTo(next, fade, false);
    else if (this.action && this.action !== next) this.action.stop();
    this.action = next;
  }

  override _engineStart(): void {
    if (this.autoplay && this.animation) this.play(this.animation, 0);
  }

  override _engineProcess(delta: number): void {
    this.mixer?.update(delta * this.speedScale);
  }
}
