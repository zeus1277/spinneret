import * as THREE from "three";
import type { PropDef } from "../Node";
import { Node3D } from "./Node3D";

/** A light bulb: shines in every direction up to `range`. */
export class OmniLight3D extends Node3D {
  static override readonly typeName: string = "OmniLight3D";
  static override props: PropDef[] = [
    ...Node3D.props,
    { name: "color", kind: "color" },
    { name: "intensity", kind: "number" },
    { name: "range", kind: "number" },
  ];

  readonly light: THREE.PointLight;

  constructor() {
    const light = new THREE.PointLight("#ffffff", 1, 10);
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
  get range(): number {
    return this.light.distance;
  }
  set range(v: number) {
    this.light.distance = v;
  }
}
