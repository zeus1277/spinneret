import type * as THREE from "three";
import type { PropDef } from "../Node";
import { Node3D } from "./Node3D";
import { loadModel } from "../resources";

/** Shows a 3D model file (.glb / .gltf — what Blender exports). */
export class ModelInstance3D extends Node3D {
  static override readonly typeName: string = "ModelInstance3D";
  static override props: PropDef[] = [...Node3D.props, { name: "model", kind: "file", options: [".glb", ".gltf"] }];

  /** Resolves when the current model has finished loading (or failed). */
  loaded: Promise<void> = Promise.resolve();
  private _model = "";
  private content: THREE.Object3D | null = null;
  private loadId = 0;

  get model(): string {
    return this._model;
  }

  set model(path: string) {
    path = path ?? "";
    if (path === this._model) return;
    this._model = path;
    const id = ++this.loadId;
    this.setContent(null);
    if (!path) {
      this.loaded = Promise.resolve();
      return;
    }
    this.loaded = loadModel(path).then(
      (obj) => {
        if (id === this.loadId) this.setContent(obj);
      },
      (error) => {
        if (id === this.loadId) console.error(`Failed to load model "${path}"`, error);
      },
    );
  }

  private setContent(obj: THREE.Object3D | null) {
    if (this.content) this.object3d.remove(this.content);
    this.content = obj;
    if (obj) this.object3d.add(obj);
  }
}
