import * as THREE from "three";
import type { PropDef } from "../Node";
import { Node2D } from "./Node2D";
import { loadTexture } from "../textures";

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
  ];

  centered = true;
  flipH = false;
  flipV = false;
  /** Tint color multiplied with the image ("#ffffff" = unchanged). */
  modulate = "#ffffff";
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
    return this.centered || !this.textureObject ? { x: -w / 2, y: -h / 2, w, h } : { x: 0, y: 0, w, h };
  }

  /** Is a world point on this sprite? (Used for clicking in the editor.) */
  containsPoint(x: number, y: number): boolean {
    this.object3d.updateWorldMatrix(true, false);
    tmp.set(x, y, 0).applyMatrix4(inv.copy(this.object3d.matrixWorld).invert());
    const r = this.localRect();
    return tmp.x >= r.x && tmp.x <= r.x + r.w && tmp.y >= r.y && tmp.y <= r.y + r.h;
  }
}
