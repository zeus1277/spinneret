import * as THREE from "three";
import { CollisionShape2D, LightOccluder2D, Node2D, Sprite2D, TileMapLayer, type Node } from "@engine/runtime";

/** Where the 2D editor camera looks: world point at the center of the view, and pixels per world unit. */
export type View2D = { centerX: number; centerY: number; zoom: number };

export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 64;

export function screenToWorld(v: View2D, w: number, h: number, sx: number, sy: number) {
  return { x: v.centerX + (sx - w / 2) / v.zoom, y: v.centerY + (sy - h / 2) / v.zoom };
}

export function worldToScreen(v: View2D, w: number, h: number, x: number, y: number) {
  return { x: (x - v.centerX) * v.zoom + w / 2, y: (y - v.centerY) * v.zoom + h / 2 };
}

/** Zoom by `factor`, keeping the world point under (sx, sy) where it is. */
export function zoomAt(v: View2D, w: number, h: number, sx: number, sy: number, factor: number): View2D {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.zoom * factor));
  const p = screenToWorld(v, w, h, sx, sy);
  return { zoom, centerX: p.x - (sx - w / 2) / zoom, centerY: p.y - (sy - h / 2) / zoom };
}

export function snapAngle(deg: number, step = 15): number {
  return Math.round(deg / step) * step || 0;
}

/** All 2D nodes in draw order (bottom first), like the sprite batcher. */
export function nodes2dInDrawOrder(root: Node): Node2D[] {
  const out: { n: Node2D; z: number; i: number }[] = [];
  let i = 0;
  const visit = (n: Node, z: number) => {
    if (n instanceof Node2D) {
      if (!n.visible) return;
      z += n.zIndex;
      out.push({ n, z, i: i++ });
    }
    for (const c of n.children) visit(c, z);
  };
  visit(root, 0);
  out.sort((a, b) => a.z - b.z || a.i - b.i);
  return out.map((e) => e.n);
}

const tmp = new THREE.Vector3();
const inv = new THREE.Matrix4();

function shapeContains(s: CollisionShape2D | LightOccluder2D, x: number, y: number): boolean {
  s.object3d.updateWorldMatrix(true, false);
  tmp.set(x, y, 0).applyMatrix4(inv.copy(s.object3d.matrixWorld).invert());
  const [w, h] = s.shape.size;
  if (s.shape.kind === "circle") return Math.hypot(tmp.x, tmp.y) <= w / 2;
  return Math.abs(tmp.x) <= w / 2 && Math.abs(tmp.y) <= h / 2;
}

/** The node a click at world (x, y) should select: the one drawn on top. */
export function pickTopmost(root: Node, x: number, y: number, zoom: number): Node2D | null {
  const list = nodes2dInDrawOrder(root).reverse();
  const markerRadius = 6 / zoom;
  for (const n of list) {
    if (n instanceof Sprite2D && n.containsPoint(x, y)) return n;
    if ((n instanceof CollisionShape2D || n instanceof LightOccluder2D) && shapeContains(n, x, y)) return n;
    if (n instanceof TileMapLayer) {
      const c = n.localToMap(mapLocal(n, x, y));
      if (n.getCell(c.x, c.y) >= 0 || n.getTerrain(c.x, c.y) >= 0) return n;
    }
  }
  for (const n of list) {
    if (n === root || n instanceof Sprite2D || n instanceof CollisionShape2D || n instanceof TileMapLayer) continue;
    const g = n.globalPosition;
    if (Math.hypot(g.x - x, g.y - y) <= markerRadius) return n;
  }
  return null;
}

const mapInv = new THREE.Matrix4();
const mapPt = new THREE.Vector3();
/** A world point in a node's local space (for tilemaps: then localToMap gives the cell). */
export function mapLocal(n: Node2D, x: number, y: number) {
  n.object3d.updateWorldMatrix(true, false);
  mapPt.set(x, y, 0).applyMatrix4(mapInv.copy(n.object3d.matrixWorld).invert());
  return { x: mapPt.x, y: mapPt.y };
}
