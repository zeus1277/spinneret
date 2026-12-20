import { StaticBody2D, TileMapLayer } from "@engine/runtime";

/** Takes up its cell on the Ground layer, so nothing can be built there and animals walk around it. */
export default class Occupy extends StaticBody2D {
  _ready() {
    const ground = this.getNode<TileMapLayer>("../Ground")!;
    const c = ground.globalToMap(this.globalPosition);
    ground.occupy(c.x, c.y, this);
  }
}
