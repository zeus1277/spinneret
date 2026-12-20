import * as THREE from "three";
import type { PropDef } from "../Node";
import { Node2D } from "./Node2D";

export type TextLook = { text: string; fontSize: number; color: string; outlineColor: string; outlineSize: number };
/** Turns text into a picture. `image` is null where there's no canvas (tests, servers). */
export type TextRasterizer = (look: TextLook) => { image: HTMLCanvasElement | OffscreenCanvas | null; width: number; height: number };

/** Draws at this many pixels per world pixel, so text stays sharp when the camera zooms a little. */
const RES = 2;
const FONT = (size: number) => `bold ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;

const canvasRasterizer: TextRasterizer = (o) => {
  const lines = o.text.split("\n");
  const lineH = Math.ceil(o.fontSize * 1.2);
  const pad = Math.ceil(o.outlineSize) + 1;
  const make = (w: number, h: number) =>
    typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(w, h) : typeof document !== "undefined" ? Object.assign(document.createElement("canvas"), { width: w, height: h }) : null;
  const probe = make(1, 1);
  const ctx0 = probe?.getContext("2d") as CanvasRenderingContext2D | null | undefined;
  if (!probe || !ctx0) return { image: null, width: Math.ceil(o.text.length * o.fontSize * 0.6) + pad * 2, height: lineH * lines.length + pad * 2 };
  ctx0.font = FONT(o.fontSize);
  const width = Math.ceil(Math.max(1, ...lines.map((l) => ctx0.measureText(l).width))) + pad * 2;
  const height = lineH * lines.length + pad * 2;
  const canvas = make(width * RES, height * RES)!;
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
  ctx.scale(RES, RES);
  ctx.font = FONT(o.fontSize);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  lines.forEach((line, i) => {
    const y = pad + lineH * (i + 0.5);
    if (o.outlineSize > 0) {
      ctx.strokeStyle = o.outlineColor;
      ctx.lineWidth = o.outlineSize * 2;
      ctx.strokeText(line, width / 2, y);
    }
    ctx.fillStyle = o.color;
    ctx.fillText(line, width / 2, y);
  });
  return { image: canvas, width, height };
};

let rasterizer: TextRasterizer | null = null;
/** Swap how text is drawn (tests). Pass null for the default canvas drawing. */
export function setTextRasterizer(r: TextRasterizer | null): void {
  rasterizer = r;
}

/** Text that lives in the 2D world and moves with the camera: damage numbers, signs, names over heads. For menus and HUDs use Label. */
export class Label2D extends Node2D {
  static override readonly typeName: string = "Label2D";
  static override props: PropDef[] = [
    ...Node2D.props,
    { name: "text", kind: "string" },
    { name: "fontSize", kind: "number" },
    { name: "color", kind: "color" },
    { name: "outlineColor", kind: "color" },
    { name: "outlineSize", kind: "number" },
    { name: "align", kind: "enum", options: ["center", "left", "right"] },
    { name: "opacity", kind: "number" },
  ];

  text = "Text";
  fontSize = 16;
  color = "#ffffff";
  outlineColor = "#000000";
  /** Pixels of outline around each letter (0 = none). Makes text readable over busy backgrounds. */
  outlineSize = 0;
  /** Which part of the text sits on the node's position. */
  align: "center" | "left" | "right" = "center";
  /** 1 = solid, 0 = invisible. */
  opacity = 1;
  /** Size of the text in world pixels (after it's been drawn). */
  size = { width: 0, height: 0 };

  private drawnKey = "";
  private texture: THREE.Texture | null = null;
  // DoubleSide: the mesh is flipped (y points down in 2D), which turns its front face away.
  private readonly material = new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
  private readonly mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.material);

  constructor() {
    super();
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    this.object3d.add(this.mesh);
  }

  /** Where the middle of the text is drawn, relative to the node. */
  textOffset(): { x: number; y: number } {
    const half = this.size.width / 2;
    return { x: this.align === "left" ? half : this.align === "right" ? -half : 0, y: 0 };
  }

  prepareDraw(): void {
    const look: TextLook = {
      text: String(this.text ?? ""),
      fontSize: Math.max(1, Number(this.fontSize) || 16),
      color: this.color,
      outlineColor: this.outlineColor,
      outlineSize: Math.max(0, Number(this.outlineSize) || 0),
    };
    const key = JSON.stringify(look);
    if (key !== this.drawnKey) {
      this.drawnKey = key;
      const r = (rasterizer ?? canvasRasterizer)(look);
      this.size = { width: r.width, height: r.height };
      this.texture?.dispose();
      this.texture = null;
      if (r.image) {
        const t = new THREE.CanvasTexture(r.image as HTMLCanvasElement);
        t.colorSpace = THREE.SRGBColorSpace;
        this.texture = t;
      }
      this.material.map = this.texture;
      this.material.needsUpdate = true;
    }
    const a = Number(this.opacity);
    this.material.opacity = Number.isFinite(a) ? Math.min(1, Math.max(0, a)) : 1;
    const o = this.textOffset();
    this.mesh.position.set(o.x, o.y, 0);
    // y points down in 2D, so the picture is flipped back upright.
    this.mesh.scale.set(this.size.width || 1, -(this.size.height || 1), 1);
    this.mesh.visible = !!this.texture && look.text.length > 0;
  }

  setRenderOrder(order: number): void {
    this.mesh.renderOrder = order;
  }
}
