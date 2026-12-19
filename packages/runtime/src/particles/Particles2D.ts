import * as THREE from "three";
import type { PropDef } from "../Node";
import { Node2D } from "../nodes2d/Node2D";
import { Signal } from "../Signal";
import { loadTexture } from "../textures";
import { ParticleSim, type EmitterSettings } from "./sim";
import { particleMaterial, softDot, writeInstances } from "./render";

/** Settings shared by 2D and 3D emitters, in the order the Inspector shows them. */
export const EMITTER_PROPS: PropDef[] = [
  { name: "emitting", kind: "boolean" },
  { name: "amount", kind: "number" },
  { name: "lifetime", kind: "number" },
  { name: "oneShot", kind: "boolean" },
  { name: "explosiveness", kind: "number" },
  { name: "spread", kind: "number" },
  { name: "speedMin", kind: "number" },
  { name: "speedMax", kind: "number" },
  { name: "damping", kind: "number" },
  { name: "radius", kind: "number" },
  { name: "size", kind: "number" },
  { name: "scaleStart", kind: "number" },
  { name: "scaleEnd", kind: "number" },
  { name: "colorStart", kind: "color" },
  { name: "colorEnd", kind: "color" },
  { name: "fadeOut", kind: "boolean" },
  { name: "blend", kind: "enum", options: ["normal", "add"] },
  { name: "angleMin", kind: "number" },
  { name: "angleMax", kind: "number" },
  { name: "spinMin", kind: "number" },
  { name: "spinMax", kind: "number" },
  { name: "hframes", kind: "number" },
  { name: "vframes", kind: "number" },
  { name: "animate", kind: "boolean" },
];

/**
 * Sparks, dust, smoke, confetti: many small particles from one emitter, like Godot's GPUParticles2D.
 * Particles live in the world (they stay behind when the emitter moves) unless `localCoords` is on.
 */
export class Particles2D extends Node2D {
  static override readonly typeName: string = "Particles2D";
  static override props: PropDef[] = [
    ...Node2D.props,
    ...EMITTER_PROPS,
    { name: "direction", kind: "vector2" },
    { name: "gravity", kind: "vector2" },
    { name: "texture", kind: "file", options: [".png", ".jpg", ".webp"] },
    { name: "localCoords", kind: "boolean" },
  ];

  emitting = true;
  amount = 16;
  lifetime = 1;
  oneShot = false;
  explosiveness = 0;
  direction: number[] = [0, -1];
  spread = 45;
  speedMin = 40;
  speedMax = 80;
  gravity: number[] = [0, 98];
  damping = 0;
  radius = 0;
  /** Particle size in pixels (before scale). */
  size = 4;
  scaleStart = 1;
  scaleEnd = 0.5;
  colorStart = "#ffffff";
  colorEnd = "#ffffff";
  fadeOut = true;
  blend: "normal" | "add" = "normal";
  localCoords = false;
  angleMin = 0;
  angleMax = 0;
  spinMin = 0;
  spinMax = 0;
  /** Flipbook: the texture is a grid of hframes × vframes frames. */
  hframes = 1;
  vframes = 1;
  /** Play the flipbook once over each particle's life (otherwise each particle picks a random frame). */
  animate = true;
  /** A one-shot emitter has finished (every particle is gone). */
  readonly finished = new Signal<[]>();

  readonly sim = new ParticleSim(2);
  private mesh: THREE.InstancedMesh;
  private _texture = "";
  private driven = false;
  private lastFrame = 0;
  private finishedSent = false;
  private previewPause = 0;

  constructor() {
    super();
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), particleMaterial(softDot()), 1);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.object3d.add(this.mesh);
  }

  get texture(): string {
    return this._texture;
  }
  set texture(path: string) {
    this._texture = path ?? "";
    const m = this.mesh.material as THREE.ShaderMaterial;
    if (!this._texture) {
      m.uniforms.map.value = softDot();
      return;
    }
    const want = this._texture;
    loadTexture(want).then(
      (t) => this._texture === want && (m.uniforms.map.value = t),
      (e) => console.error(`Particles "${this.name}": couldn't load ${want}`, e),
    );
  }

  restart(): void {
    this.sim.restart();
    this.emitting = true;
    this.finishedSent = false;
  }

  aliveCount(): number {
    let n = 0;
    for (const l of this.sim.life) if (l >= 0) n++;
    return n;
  }

  private step(dt: number): void {
    const w = this.object3d;
    w.updateWorldMatrix(true, false);
    const origin = this.localCoords ? [0, 0] : [w.matrixWorld.elements[12], w.matrixWorld.elements[13]];
    let [dx, dy] = this.direction;
    if (!this.localCoords) {
      // Turn the direction with the emitter.
      const e = w.matrixWorld.elements;
      [dx, dy] = [e[0] * dx + e[4] * dy, e[1] * dx + e[5] * dy];
    }
    const len = Math.hypot(dx, dy) || 1;
    this.sim.update(dt, this as unknown as EmitterSettings, this.emitting, origin, [dx / len, dy / len]);
  }

  override _engineProcess(delta: number): void {
    this.driven = true;
    this.step(delta);
    if (this.sim.finished && !this.finishedSent) {
      this.finishedSent = true;
      this.emitting = false;
      this.finished.emit();
    }
  }

  /** Called by the sprite batcher each frame before drawing. In the editor (no game running) it also previews. */
  prepareDraw(): void {
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    const dt = this.lastFrame ? Math.min((now - this.lastFrame) / 1000, 0.1) : 0;
    this.lastFrame = now;
    if (!this.driven && dt > 0) {
      this.step(dt);
      // Preview one-shots on a loop, with a short pause.
      if (this.sim.finished && (this.previewPause += dt) > 0.5) {
        this.previewPause = 0;
        this.sim.restart();
      }
    }
    writeInstances(this.mesh, this.sim, this, this.localCoords ? null : this.object3d);
  }

  setRenderOrder(order: number): void {
    this.mesh.renderOrder = order;
  }
}
