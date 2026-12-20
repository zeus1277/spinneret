import { CharacterBody2D, TileMapLayer, AStarGrid2D, Sprite2D } from "@engine/runtime";

/** Wanders to random spots nearby, finding its way around water, stones, trees and the walls you build. */
export default class Animal extends CharacterBody2D {
  speed = 28;
  grid: AStarGrid2D | null = null;
  path: { x: number; y: number }[] = [];
  rest = 0.5;

  _ready() {
    const ground = this.getNode<TileMapLayer>("../Ground")!;
    const blockers = [this.getNode<TileMapLayer>("../Walls")!, this.getNode<TileMapLayer>("../Plateau")!];
    this.grid = AStarGrid2D.fromTileMap(ground, { needsGround: true, blockers });
  }

  _physicsProcess(delta: number) {
    const grid = this.grid;
    if (!grid) return;
    if (!this.path.length && (this.rest -= delta) <= 0) {
      const here = grid.cellAt(this.globalPosition);
      const goal = { x: here.x + Math.round(Math.random() * 8 - 4), y: here.y + Math.round(Math.random() * 8 - 4) };
      this.path = grid.findCellPath(here, goal, { allowPartial: true }).slice(1).map((c) => grid.cellCenter(c));
      this.rest = 1 + Math.random() * 2;
    }
    const next = this.path[0];
    if (!next) {
      this.velocity = { x: 0, y: 0 };
    } else {
      const dx = next.x - this.globalPosition.x;
      const dy = next.y - this.globalPosition.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 2) this.path.shift();
      else {
        this.velocity = { x: (dx / dist) * this.speed, y: (dy / dist) * this.speed };
        if (Math.abs(dx) > 0.5) this.getNode<Sprite2D>("Sprite")!.flipH = dx < 0;
      }
    }
    this.moveAndSlide(delta);
  }
}
