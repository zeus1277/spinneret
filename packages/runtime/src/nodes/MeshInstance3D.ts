import * as THREE from "three";
import type { PropDef } from "../Node";
import { Node3D } from "./Node3D";

export type MeshShape = { kind: "box" | "sphere" | "plane"; size: number };

function buildGeometry(shape: MeshShape): THREE.BufferGeometry {
  const s = shape.size;
  switch (shape.kind) {
    case "sphere":
      return new THREE.SphereGeometry(s / 2, 32, 16);
    case "plane":
      return new THREE.PlaneGeometry(s, s).rotateX(-Math.PI / 2);
    default:
      return new THREE.BoxGeometry(s, s, s);
  }
}

/** Shows a simple shape (box, sphere, plane) with a color. */
export class MeshInstance3D extends Node3D {
  static override readonly typeName: string = "MeshInstance3D";
  static override props: PropDef[] = [
    ...Node3D.props,
    { name: "mesh", kind: "mesh", options: ["box", "sphere", "plane"] },
    { name: "color", kind: "color" },
    { name: "castShadow", kind: "boolean" },
    { name: "receiveShadow", kind: "boolean" },
  ];

  readonly meshObject: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private _mesh: MeshShape = { kind: "box", size: 1 };

  constructor() {
    const mesh = new THREE.Mesh(
      buildGeometry({ kind: "box", size: 1 }),
      new THREE.MeshStandardMaterial({ color: "#cccccc" }),
    );
    super(mesh);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.meshObject = mesh;
  }

  get castShadow(): boolean {
    return this.meshObject.castShadow;
  }
  set castShadow(on: boolean) {
    this.meshObject.castShadow = !!on;
  }
  get receiveShadow(): boolean {
    return this.meshObject.receiveShadow;
  }
  set receiveShadow(on: boolean) {
    this.meshObject.receiveShadow = !!on;
  }

  get mesh(): MeshShape {
    return { ...this._mesh };
  }
  set mesh(shape: MeshShape) {
    this._mesh = { ...shape };
    this.meshObject.geometry.dispose();
    this.meshObject.geometry = buildGeometry(this._mesh);
  }

  get color(): string {
    return "#" + this.meshObject.material.color.getHexString();
  }
  set color(c: string) {
    this.meshObject.material.color.set(c);
  }
}
