import type { PropDef } from "../Node";
import { Node2D } from "./Node2D";

const BIG = 10000000;

/** What the 2D game shows. Put it under the player to follow them. */
export class Camera2D extends Node2D {
  static override readonly typeName: string = "Camera2D";
  static override props: PropDef[] = [
    ...Node2D.props,
    { name: "current", kind: "boolean" },
    { name: "zoom", kind: "number" },
    { name: "smoothing", kind: "number" },
    { name: "limitLeft", kind: "number" },
    { name: "limitTop", kind: "number" },
    { name: "limitRight", kind: "number" },
    { name: "limitBottom", kind: "number" },
  ];

  current = false;
  /** 2 = everything twice as big. */
  zoom = 1;
  /** 0 = snap to target; higher = follow faster (try 5). */
  smoothing = 0;
  limitLeft = -BIG;
  limitTop = -BIG;
  limitRight = BIG;
  limitBottom = BIG;
  /** How far the view is pushed by shake() right now. */
  shakeOffset = { x: 0, y: 0 };
  private shakeStrength = 0;
  private shakeTime = 0;
  private shakeLeft = 0;
  /** Where the camera is actually looking while smoothing. */
  smoothedCenter: { x: number; y: number } | null = null;

  override _engineStart(): void {
    this.smoothedCenter = this.globalPosition;
  }

  /** Shake the view by up to `strength` pixels, calming down over `seconds` (hits, explosions). */
  shake(strength = 6, seconds = 0.3): void {
    this.shakeStrength = Math.max(this.shakeLeft > 0 ? this.shakeStrength * (this.shakeLeft / this.shakeTime) : 0, strength);
    this.shakeTime = Math.max(seconds, 0.0001);
    this.shakeLeft = this.shakeTime;
  }

  isShaking(): boolean {
    return this.shakeLeft > 0;
  }

  override _engineProcess(delta: number): void {
    this.shakeLeft = Math.max(0, this.shakeLeft - delta);
    const s = this.shakeLeft > 0 ? this.shakeStrength * (this.shakeLeft / this.shakeTime) : 0;
    this.shakeOffset = s > 0 ? { x: (Math.random() * 2 - 1) * s, y: (Math.random() * 2 - 1) * s } : { x: 0, y: 0 };
    if (this.smoothing <= 0 || !this.smoothedCenter) {
      this.smoothedCenter = null;
      return;
    }
    const target = this.globalPosition;
    const t = 1 - Math.exp(-this.smoothing * delta);
    this.smoothedCenter.x += (target.x - this.smoothedCenter.x) * t;
    this.smoothedCenter.y += (target.y - this.smoothedCenter.y) * t;
  }
}

/** The world rectangle a 2D camera shows for a screen of viewW × viewH game pixels. */
export function camera2dView(cam: Camera2D, viewW: number, viewH: number) {
  const zoom = cam.zoom > 0 ? cam.zoom : 1;
  const w = viewW / zoom;
  const h = viewH / zoom;
  const c = cam.smoothing > 0 && cam.smoothedCenter ? cam.smoothedCenter : cam.globalPosition;
  const clamp = (v: number, lo: number, hi: number, size: number) =>
    hi - lo <= size ? (lo + hi) / 2 : Math.min(hi - size / 2, Math.max(lo + size / 2, v));
  const cx = clamp(c.x, cam.limitLeft, cam.limitRight, w) + cam.shakeOffset.x;
  const cy = clamp(c.y, cam.limitTop, cam.limitBottom, h) + cam.shakeOffset.y;
  return { left: cx - w / 2, right: cx + w / 2, top: cy - h / 2, bottom: cy + h / 2 };
}
