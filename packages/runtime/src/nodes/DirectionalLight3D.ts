import * as THREE from "three";
import type { PropDef } from "../Node";
import { Node3D } from "./Node3D";

/** Sun-like light shining in one direction (rotate the node to aim it). */
export class DirectionalLight3D extends Node3D {
  static override readonly typeName: string = "DirectionalLight3D";
  static override props: PropDef[] = [
    ...Node3D.props,
    { name: "color", kind: "color" },
    { name: "intensity", kind: "number" },
    { name: "shadows", kind: "boolean" },
  ];

  readonly light: THREE.DirectionalLight;

  constructor() {
    const light = new THREE.DirectionalLight("#ffffff", 1);
    // Light shines along the node's -Z like Godot; target follows the node.
    light.target.position.set(0, 0, -1);
    light.add(light.target);
    super(light);
    this.light = light;
  }

  get color(): string {
    return "#" + this.light.color.getHexString();
  }
  set color(c: string) {
    this.light.color.set(c);
  }
  get intensity(): number {
    return this.light.intensity;
  }
  set intensity(v: number) {
    this.light.intensity = v;
  }

  /** Cast shadows from this light (meshes need Cast Shadow on, which is the default). */
  get shadows(): boolean {
    return this.light.castShadow;
  }
  set shadows(on: boolean) {
    this.light.castShadow = !!on;
    if (on) {
      this.light.shadow.mapSize.set(2048, 2048);
      this.light.shadow.bias = -0.0005;
      this.light.shadow.normalBias = 0.02;
      const cam = this.light.shadow.camera;
      if (cam instanceof THREE.OrthographicCamera) {
        cam.left = cam.bottom = -20;
        cam.right = cam.top = 20;
        cam.far = 100;
        cam.updateProjectionMatrix();
      }
    }
  }
}
