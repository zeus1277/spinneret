import { MeshInstance3D } from "@engine/runtime";

/** Spins the cube around its vertical axis. */
export default class Spin extends MeshInstance3D {
  speed = 1; // radians per second

  _process(delta: number) {
    this.rotation.y += this.speed * delta;
  }
}
