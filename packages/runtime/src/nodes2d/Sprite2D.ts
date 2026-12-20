import * as THREE from "three";
import type { PropDef } from "../Node";
import { Node2D, elevationOf } from "./Node2D";
import { loadTexture } from "../textures";
import { loadShader, buildShaderMaterial, uniformValue, shaderVersion, shaderTime, type ParsedShader, type ShaderValue } from "../render2d/shader2d";

const tmp = new THREE.Vector3();
const inv = new THREE.Matrix4();
const PICK_BOX = 8;

/** Shows an image, or one frame of a sprite sheet (set hframes/vframes and pick a frame). */
export class Sprite2D extends Node2D {
  static override readonly typeName: string = "Sprite2D";
  static override props: PropDef[] = [
    ...Node2D.props,
    { name: "texture", kind: "file", options: [".png", ".jpg", ".jpeg", ".webp"] },
    { name: "centered", kind: "boolean" },
    { name: "flipH", kind: "boolean" },
    { name: "flipV", kind: "boolean" },
    { name: "hframes", kind: "number" },
    { name: "vframes", kind: "number" },
    { name: "frame", kind: "number" },
    { name: "modulate", kind: "color" },
    { name: "opacity", kind: "number" },
    { name: "offset", kind: "vector2" },
    { name: "shader", kind: "file", options: [".shader"] },
    { name: "shaderParams", kind: "shaderParams" },
  ];

  centered = true;
  flipH = false;
  flipV = false;
  /** Tint color multiplied with the image ("#ffffff" = unchanged). */
  modulate = "#ffffff";
  /** 1 = solid, 0 = invisible. */
  opacity = 1;
  private _offset: [number, number] = [0, 0];
  /** Moves the picture (not the node), in pixels. E.g. [0, -16] puts a character's feet on its position. */
  get offset(): [number, number] {
    return [...this._offset] as [number, number];
  }
  set offset(v: [number, number]) {
    this._offset = [Number(v?.[0]) || 0, Number(v?.[1]) || 0];
  }
  /** The loaded image (null until loaded). */
  textureObject: THREE.Texture | null = null;
  private _loaded: Promise<void> = Promise.resolve();
  /** Resolves when the image has loaded (or failed). */
  get loaded(): Promise<void> {
    return this._loaded;
  }
  set loaded(p: Promise<void>) {
    this._loaded = p;
  }

  private _texture = "";
  private _hframes = 1;
  private _vframes = 1;
  private _frame = 0;
  private loadId = 0;

  get texture(): string {
    return this._texture;
  }
  set texture(path: string) {
    path = path ?? "";
    if (path === this._texture) return;
    this._texture = path;
    const id = ++this.loadId;
    this.textureObject = null;
    if (!path) {
      this.loaded = Promise.resolve();
      return;
    }
    this.loaded = loadTexture(path).then(
      (t) => {
        if (id === this.loadId) this.textureObject = t;
      },
      (e) => {
        if (id === this.loadId) console.error(`Failed to load image "${path}"`, e);
      },
    );
  }

  get hframes() {
    return this._hframes;
  }
  set hframes(n: number) {
    this._hframes = Math.max(1, Math.floor(Number(n) || 1));
    this.frame = this._frame;
  }
  get vframes() {
    return this._vframes;
  }
  set vframes(n: number) {
    this._vframes = Math.max(1, Math.floor(Number(n) || 1));
    this.frame = this._frame;
  }
  get frame() {
    return this._frame;
  }
  set frame(n: number) {
    const last = this._hframes * this._vframes - 1;
    this._frame = Math.min(last, Math.max(0, Math.floor(Number(n) || 0)));
  }

  /** Size of one frame in pixels (0×0 until the image loads). */
  get frameSize(): { w: number; h: number } {
    const img = this.textureObject?.image as { width: number; height: number } | undefined;
    if (!img) return { w: 0, h: 0 };
    return { w: img.width / this._hframes, h: img.height / this._vframes };
  }

  /** Which part of the image the current frame uses (0..1, top-left origin). */
  frameUV(): { u0: number; v0: number; u1: number; v1: number } {
    const col = this._frame % this._hframes;
    const row = Math.floor(this._frame / this._hframes);
    return {
      u0: col / this._hframes,
      v0: row / this._vframes,
      u1: (col + 1) / this._hframes,
      v1: (row + 1) / this._vframes,
    };
  }

  /** The sprite's rectangle in its own space (before position/rotation/scale). */
  localRect(): { x: number; y: number; w: number; h: number } {
    let { w, h } = this.frameSize;
    if (!w || !h) w = h = PICK_BOX;
    const [ox, oy] = this._offset;
    return this.centered || !this.textureObject ? { x: -w / 2 + ox, y: -h / 2 + oy, w, h } : { x: ox, y: oy, w, h };
  }

  // ---- shader ----

  /** Values for the shader's uniforms that differ from the file's defaults (saved with the scene). */
  shaderParams: Record<string, ShaderValue | string> = {};
  /** Why the shader isn't being used (it didn't load or compile), or null. */
  shaderError: string | null = null;
  /** Resolves when the shader file has loaded. */
  shaderLoaded: Promise<void> = Promise.resolve();
  private _shader = "";
  private parsed: ParsedShader | null = null;
  private loadedVersion = -1;
  private shaderLoadId = 0;
  private shaderMesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;

  /** A .shader file that changes how this sprite looks (hit flash, outline, dissolve…). */
  get shader(): string {
    return this._shader;
  }
  set shader(path: string) {
    path = path ?? "";
    if (path === this._shader) return;
    this._shader = path;
    this.loadShaderFile();
  }

  private loadShaderFile() {
    const id = ++this.shaderLoadId;
    this.loadedVersion = shaderVersion();
    this.parsed = null;
    this.shaderError = null;
    this.disposeShaderMesh();
    if (!this._shader) {
      this.shaderLoaded = Promise.resolve();
      return;
    }
    const path = this._shader;
    this.shaderLoaded = loadShader(path).then((p) => {
      if (id !== this.shaderLoadId) return;
      this.parsed = p;
      if (p.error) this.shaderFailed(p.error);
    });
  }

  /** The shader's uniforms (empty until it loads). The Inspector lists these. */
  shaderUniforms(): import("../render2d/shader2d").UniformDef[] {
    return this.parsed?.uniforms ?? [];
  }

  /** True when the sprite is drawn with its shader (loaded, compiled, and the image is ready). */
  usesShader(): boolean {
    return !!this.parsed && !this.parsed.error && !this.shaderError && !!this.textureObject;
  }

  /** Change a shader uniform, e.g. setShaderParam("amount", 1). Pass undefined to go back to the file's default. */
  setShaderParam(name: string, value: ShaderValue | string | undefined): void {
    const next = { ...this.shaderParams };
    if (value === undefined) delete next[name];
    else next[name] = Array.isArray(value) ? [...value] : value;
    this.shaderParams = next;
  }

  /** A shader uniform's current value (the file's default if it was never set). */
  getShaderParam(name: string): ShaderValue | string | undefined {
    if (name in this.shaderParams) return this.shaderParams[name];
    return this.parsed?.uniforms.find((u) => u.name === name)?.default;
  }

  /** The engine calls this when the shader doesn't compile: the sprite goes back to its normal look. */
  shaderFailed(message: string): void {
    if (this.shaderError === message) return;
    this.shaderError = message;
    console.error(`Shader "${this._shader}" on ${this.name}: ${message}`);
  }

  /** Builds/updates the sprite's own mesh when it has a shader (the batcher calls it). */
  prepareDraw(): void {
    if (this._shader && this.loadedVersion !== shaderVersion()) this.loadShaderFile();
    if (!this.usesShader()) {
      if (this.shaderMesh) this.shaderMesh.visible = false;
      return;
    }
    const p = this.parsed!;
    if (!this.shaderMesh) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(12), 3));
      g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(8), 2));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      this.shaderMesh = new THREE.Mesh(g, buildShaderMaterial(p));
      this.shaderMesh.frustumCulled = false;
      this.object3d.add(this.shaderMesh);
    }
    const mesh = this.shaderMesh;
    const r = this.localRect();
    const { u0, v0, u1, v1 } = this.frameUV();
    const [ul, ur] = this.flipH ? [u1, u0] : [u0, u1];
    const [vt, vb] = this.flipV ? [1 - v1, 1 - v0] : [1 - v0, 1 - v1];
    const pos = mesh.geometry.getAttribute("position") as THREE.BufferAttribute;
    const uv = mesh.geometry.getAttribute("uv") as THREE.BufferAttribute;
    const xs = [r.x, r.x + r.w, r.x + r.w, r.x];
    const ys = [r.y, r.y, r.y + r.h, r.y + r.h];
    const us = [ul, ur, ur, ul];
    const vs = [vt, vt, vb, vb];
    for (let c = 0; c < 4; c++) {
      pos.setXYZ(c, xs[c], ys[c], 0);
      uv.setXY(c, us[c], vs[c]);
    }
    pos.needsUpdate = uv.needsUpdate = true;
    const u = mesh.material.uniforms;
    const img = this.textureObject!.image as { width: number; height: number };
    u.TEXTURE.value = this.textureObject;
    u.TIME.value = shaderTime();
    (u.TEXTURE_PIXEL_SIZE.value as THREE.Vector2).set(1 / (img.width || 1), 1 / (img.height || 1));
    // The current frame's area of the sheet, in the same UV space as UV (v counts up from the bottom).
    if (u.FRAME_RECT) (u.FRAME_RECT.value as THREE.Vector4).set(u0, 1 - v1, u1, 1 - v0);
    const c = new THREE.Color(this.modulate);
    (u.MODULATE.value as THREE.Vector4).set(c.r, c.g, c.b, Math.min(1, Math.max(0, Number(this.opacity) ?? 1)));
    for (const def of p.uniforms) if (u[def.name]) u[def.name].value = uniformValue(def, this.shaderParams[def.name]);
    mesh.position.y = -elevationOf(this); // raised, like batched sprites
    mesh.visible = true;
  }

  setRenderOrder(order: number): void {
    if (this.shaderMesh) this.shaderMesh.renderOrder = order;
  }

  /** The shader mesh (for the engine's compile check), or null. */
  get shaderObject(): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | null {
    return this.shaderMesh;
  }

  /** Leaving the tree (e.g. queueFree): give the GPU memory back. It's rebuilt if the sprite is added again. */
  override detachTree(): void {
    this.disposeShaderMesh();
    super.detachTree();
  }

  private disposeShaderMesh() {
    if (!this.shaderMesh) return;
    this.shaderMesh.removeFromParent();
    this.shaderMesh.geometry.dispose();
    this.shaderMesh.material.dispose();
    this.shaderMesh = null;
  }

  /** Is a world point on this sprite? (Used for clicking in the editor.) */
  containsPoint(x: number, y: number): boolean {
    this.object3d.updateWorldMatrix(true, false);
    tmp.set(x, y, 0).applyMatrix4(inv.copy(this.object3d.matrixWorld).invert());
    const r = this.localRect();
    return tmp.x >= r.x && tmp.x <= r.x + r.w && tmp.y >= r.y && tmp.y <= r.y + r.h;
  }
}
