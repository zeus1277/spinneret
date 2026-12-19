import * as THREE from "three";
import type { PropDef } from "../Node";
import { Node3D } from "../nodes/Node3D";
import { Signal } from "../Signal";
import { loadTexture } from "../textures";
import { ParticleSim, type EmitterSettings } from "./sim";
import { particleMaterial, softDot, writeInstances } from "./render";
import { EMITTER_PROPS } from "./Particles2D";

/** Particles in 3D (sparks, smoke, magic): camera-facing quads, sized in world units. */
export class Particles3D extends Node3D {
  static override readonly typeName: string = "Particles3D";
  static override props: PropDef[] = [
    ...Node3D.props,
    ...EMITTER_PROPS,
    { name: "direction", kind: "vector3" },
    { name: "gravity", kind: "vector3" },
    { name: "texture", kind: "file", options: [".png", ".jpg", ".webp"] },
    { name: "localCoords", kind: "boolean" },
  ];

  emitting = true;
  amount = 24;
  lifetime = 1.5;
  oneShot = false;
  explosiveness = 0;
  direction = new THREE.Vector3(0, 1, 0);
  spread = 30;
  speedMin = 1;
  speedMax = 2;
  gravity = new THREE.Vector3(0, -2, 0);
  damping = 0;
  radius = 0;
  size = 0.15;
  scaleStart = 1;
  scaleEnd = 0.3;
  colorStart = "#ffffff";
  colorEnd = "#ffffff";
  fadeOut = true;
  blend: "normal" | "add" = "add";
  localCoords = false;
  angleMin = 0;
  angleMax = 0;
  spinMin = 0;
  spinMax = 0;
  hframes = 1;
  vframes = 1;
  animate = true;
  readonly finished = new Signal<[]>();

  readonly sim = new ParticleSim(3);
  private mesh: THREE.InstancedMesh;
  private _texture = "";
  private driven = false;
  private lastFrame = 0;
  private finishedSent = false;
  private previewPause = 0;

  constructor() {
    super();
    const mat = particleMaterial(softDot());
    mat.depthTest = true;
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, 1);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    // Draw (and, in the editor, preview) right before rendering, facing whichever camera is looking.
    this.mesh.onBeforeRender = (_r, _s, camera) => this.prepareDraw(camera);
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
    const origin = this.localCoords ? [0, 0, 0] : [w.matrixWorld.elements[12], w.matrixWorld.elements[13], w.matrixWorld.elements[14]];
    const dir = this.direction.clone();
    if (!this.localCoords) dir.transformDirection(w.matrixWorld);
    else dir.normalize();
    this.sim.update(dt, { ...(this as unknown as EmitterSettings), gravity: this.gravity.toArray() }, this.emitting, origin, dir.toArray());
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

  private prepareDraw(camera: THREE.Camera): void {
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    const dt = this.lastFrame ? Math.min((now - this.lastFrame) / 1000, 0.1) : 0;
    this.lastFrame = now;
    if (!this.driven && dt > 0) {
      this.step(dt);
      if (this.sim.finished && (this.previewPause += dt) > 0.5) {
        this.previewPause = 0;
        this.sim.restart();
      }
    }
    const face = new THREE.Quaternion();
    camera.getWorldQuaternion(face);
    writeInstances(this.mesh, this.sim, this, this.localCoords ? null : this.object3d, face);
  }
}
