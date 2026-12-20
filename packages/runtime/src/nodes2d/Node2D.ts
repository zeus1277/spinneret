import * as THREE from "three";
import { Input } from "../input/Input";
import { Node, type PropDef } from "../Node";
import { Vec2 } from "./Vec2";

const tmp = new THREE.Vector3();

/**
 * Base for everything in 2D (like Godot's Node2D). Units are pixels and y points down.
 * Uses a three.js object under the hood, drawn by the 2D pass with an orthographic camera.
 */
export class Node2D extends Node {
  static override readonly typeName: string = "Node2D";
  static override props: PropDef[] = [
    { name: "position", kind: "vector2" },
    { name: "rotationDegrees", kind: "number" },
    { name: "scale", kind: "vector2" },
    { name: "zIndex", kind: "number" },
    { name: "ySort", kind: "boolean" },
    { name: "visible", kind: "boolean" },
  ];

  readonly object3d = new THREE.Object3D();
  readonly position = new Vec2(this.object3d.position);
  readonly scale = new Vec2(this.object3d.scale);
  /** Higher draws on top. */
  zIndex = 0;
  /** Draw children lower on screen in front (top-down games). */
  ySort = false;
  /**
   * How many pixels its picture is raised, for height in isometric/top-down games (standing on a cliff, a bridge).
   * Only the drawing moves: its position, and so its collisions, stay on the ground. Sorting uses it to break ties.
   */
  elevation = 0;

  constructor() {
    super();
    this.object3d.userData.node = this;
  }

  /** Rotation in radians (clockwise on screen). */
  get rotation(): number {
    return this.object3d.rotation.z;
  }
  set rotation(r: number) {
    this.object3d.rotation.z = r;
  }
  get rotationDegrees(): number {
    return (this.object3d.rotation.z * 180) / Math.PI;
  }
  set rotationDegrees(d: number) {
    this.object3d.rotation.z = ((Number(d) || 0) * Math.PI) / 180;
  }
  get visible(): boolean {
    return this.object3d.visible;
  }
  set visible(v: boolean) {
    this.object3d.visible = !!v;
  }

  /** Visible only if every 2D parent is visible too. */
  /** Where the mouse is in the world (camera and screen scaling taken into account). */
  getGlobalMousePosition(): { x: number; y: number } {
    return Input.mouseWorldPosition;
  }

  /** Where the mouse is relative to this node (its position, rotation and scale undone). */
  getLocalMousePosition(): { x: number; y: number } {
    const p = Input.mouseWorldPosition;
    this.object3d.updateWorldMatrix(true, false);
    const v = new THREE.Vector3(p.x, p.y, 0).applyMatrix4(new THREE.Matrix4().copy(this.object3d.matrixWorld).invert());
    return { x: v.x, y: v.y };
  }

  isVisibleInTree(): boolean {
    for (let o: THREE.Object3D | null = this.object3d; o; o = o.parent) if (!o.visible) return false;
    return true;
  }

  /** Position in the whole world, not relative to the parent. */
  get globalPosition(): { x: number; y: number } {
    this.object3d.updateWorldMatrix(true, false);
    this.object3d.getWorldPosition(tmp);
    return { x: tmp.x, y: tmp.y };
  }
  set globalPosition(p: { x: number; y: number }) {
    const parent = this.object3d.parent;
    tmp.set(p.x, p.y, 0);
    if (parent) {
      parent.updateWorldMatrix(true, false);
      parent.worldToLocal(tmp);
    }
    this.position.set(tmp.x, tmp.y);
  }

  /** Hook under the nearest 2D parent (2D and 3D never mix transforms). */
  override attachTree(): void {
    let p = this.parent;
    while (p && !(p instanceof Node2D)) p = p.parent;
    if (p) p.object3d.add(this.object3d);
    else this.object3d.removeFromParent();
  }

  override detachTree(): void {
    this.object3d.removeFromParent();
  }
}

/** How far a node's picture is raised: its elevation plus its 2D parents'. */
export function elevationOf(n: Node): number {
  let e = 0;
  for (let p: Node | null = n; p; p = p.parent) if (p instanceof Node2D) e += Number(p.elevation) || 0;
  return e;
}
