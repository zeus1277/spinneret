import { Area2D, CharacterBody2D, TileMapLayer } from "@engine/runtime";

/**
 * Stairs between the ground and the Plateau. While you're on them nothing blocks you; when you step off,
 * you're up (elevation, bumps into the plateau's edge) or down (bumps into the cliff) depending on where you are.
 */
export default class Stairs extends Area2D {
  height = 16;

  _ready() {
    const plateau = this.getNode<TileMapLayer>("../Plateau")!;
    this.bodyEntered.connect((body) => {
      if (!(body instanceof CharacterBody2D)) return;
      body.collisionMask = 0;
      body.elevation = this.height / 2;
    });
    this.bodyExited.connect((body) => {
      if (!(body instanceof CharacterBody2D)) return;
      const c = plateau.globalToMap(body.globalPosition);
      const up = plateau.getCell(c.x, c.y) >= 0;
      body.elevation = up ? this.height : 0;
      body.collisionMask = up ? 2 : 1;
    });
  }
}
