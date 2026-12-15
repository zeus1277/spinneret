import * as THREE from "three";
import type { PropDef } from "../Node";
import { Node3D } from "./Node3D";

/** The camera the game is seen through. Mark one as `current`. */
export class Camera3D extends Node3D {
  static override readonly typeName: string = "Camera3D";
  static override props: PropDef[] = [
    ...Node3D.props,
    { name: "fov", kind: "number" },
    { name: "current", kind: "boolean" },
  ];

  readonly camera: THREE.PerspectiveCamera;
  current = false;

  constructor() {
    const cam = new THREE.PerspectiveCamera(75, 16 / 9, 0.05, 2000);
    super(cam);
    this.camera = cam;
  }

  get fov(): number {
    return this.camera.fov;
  }
  set fov(v: number) {
    this.camera.fov = v;
    this.camera.updateProjectionMatrix();
  }
}
