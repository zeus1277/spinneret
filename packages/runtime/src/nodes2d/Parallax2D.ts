import type { PropDef } from "../Node";
import type { Node } from "../Node";
import { Node2D } from "./Node2D";

type View = { left: number; right: number; top: number; bottom: number };

/**
 * A background layer that scrolls at its own speed as the camera moves.
 * scrollScale 1 = moves with the world, 0.5 = half as fast (looks far away), 0 = fixed to the screen.
 * repeatSize (width, height of one tile of the picture; 0 = don't repeat) makes it go on forever.
 * Its own position is where it starts.
 */
export class Parallax2D extends Node2D {
  static override readonly typeName: string = "Parallax2D";
  static override props: PropDef[] = [
    ...Node2D.props,
    { name: "scrollScale", kind: "vector2" },
    { name: "repeatSize", kind: "vector2" },
    { name: "autoscroll", kind: "vector2" },
  ];

  scrollScale: number[] = [0.5, 0.5];
  repeatSize: number[] = [0, 0];
  /** Pixels per second it drifts by itself (clouds, a scrolling shooter). */
  autoscroll: number[] = [0, 0];
  /** How many copies are drawn across and down to cover the screen (set while playing). */
  copies = { x: 1, y: 1 };
  private start: { x: number; y: number } | null = null;
  private drift = { x: 0, y: 0 };

  override _engineStart(): void {
    this.start = { x: this.position.x, y: this.position.y };
    this.drift = { x: 0, y: 0 };
  }

  override _engineProcess(delta: number): void {
    this.drift.x += (this.autoscroll[0] ?? 0) * delta;
    this.drift.y += (this.autoscroll[1] ?? 0) * delta;
  }

  /** Called by the Viewport every frame with what the camera shows. */
  followView(view: View): void {
    if (!this.start) return; // not playing: leave it where it was placed
    // Measured from the screen's top-left corner, so a camera at (0, 0) shows the layer where it was placed.
    const axis = (i: 0 | 1, start: number, screen: number, lo: number, hi: number) => {
      let p = start + this.drift[i === 0 ? "x" : "y"] + screen * (1 - (this.scrollScale[i] ?? 1));
      const size = this.repeatSize[i] ?? 0;
      if (size <= 0) return { p, n: 1 };
      p += Math.floor((lo - p) / size) * size; // the copy that starts at or just before the screen edge
      return { p, n: Math.max(1, Math.ceil((hi - p) / size)) };
    };
    const x = axis(0, this.start.x, view.left, view.left, view.right);
    const y = axis(1, this.start.y, view.top, view.top, view.bottom);
    this.position.set(x.p, y.p);
    this.copies = { x: x.n, y: y.n };
  }
}

/** Where to draw extra copies of a sprite that sits inside a repeating Parallax2D (always includes {0,0}). */
export function parallaxCopies(node: Node): { x: number; y: number }[] {
  for (let p: Node | null = node.parent; p; p = p.parent) {
    if (p instanceof Parallax2D) {
      if (p.copies.x <= 1 && p.copies.y <= 1) break;
      const out: { x: number; y: number }[] = [];
      for (let j = 0; j < p.copies.y; j++)
        for (let i = 0; i < p.copies.x; i++) out.push({ x: i * (p.repeatSize[0] ?? 0), y: j * (p.repeatSize[1] ?? 0) });
      return out;
    }
  }
  return [{ x: 0, y: 0 }];
}
