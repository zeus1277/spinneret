import * as THREE from "three";
import type { Node } from "../Node";
import { CollisionShape2D } from "../nodes2d/CollisionShape2D";

export type Outline = { points: { x: number; y: number }[]; oneWay: boolean };

/** Numbers for the F3 debug overlay. */
export function debugStats(root: Node): { nodes: number } {
  let nodes = 0;
  const visit = (n: Node) => {
    nodes++;
    n.children.forEach(visit);
  };
  visit(root);
  return { nodes };
}

const v = new THREE.Vector3();

/** Every CollisionShape2D as a closed loop of world-space points (for drawing them while debugging). */
export function collisionOutlines(root: Node): Outline[] {
  const out: Outline[] = [];
  const visit = (n: Node) => {
    if (n instanceof CollisionShape2D) {
      const { kind, size } = n.shape;
      const local: [number, number][] = [];
      if (kind === "rect") {
        const [hw, hh] = [size[0] / 2, size[1] / 2];
        local.push([-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]);
      } else {
        const r = size[0] / 2;
        const straight = kind === "capsule" ? Math.max(0, size[1] / 2 - r) : 0;
        const steps = 24;
        for (let i = 0; i < steps; i++) {
          const a = (i / steps) * Math.PI * 2;
          const cy = Math.sin(a) >= 0 ? straight : -straight; // bottom half shifted down, top half up
          local.push([Math.cos(a) * r, Math.sin(a) * r + cy]);
        }
      }
      n.object3d.updateWorldMatrix(true, false);
      out.push({
        points: local.map(([x, y]) => {
          v.set(x, y, 0).applyMatrix4(n.object3d.matrixWorld);
          return { x: v.x, y: v.y };
        }),
        oneWay: n.oneWay,
      });
    }
    n.children.forEach(visit);
  };
  visit(root);
  return out;
}

/** Turns outlines into line segments drawn on top of a 2D scene. */
export class CollisionDebugLines {
  readonly object = new THREE.LineSegments(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, opacity: 0.9 }),
  );

  constructor() {
    this.object.renderOrder = 1e6;
    this.object.frustumCulled = false;
  }

  update(root: Node): void {
    const pos: number[] = [];
    const col: number[] = [];
    for (const o of collisionOutlines(root)) {
      const [r, g, b] = o.oneWay ? [0.35, 0.65, 1] : [0.3, 1, 0.5];
      o.points.forEach((p, i) => {
        const q = o.points[(i + 1) % o.points.length];
        pos.push(p.x, p.y, 0, q.x, q.y, 0);
        col.push(r, g, b, r, g, b);
      });
    }
    const g = this.object.geometry;
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  }

  dispose(): void {
    this.object.geometry.dispose();
    (this.object.material as THREE.Material).dispose();
  }
}
