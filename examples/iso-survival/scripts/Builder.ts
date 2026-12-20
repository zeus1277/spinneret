import { BuildGhost, Input, TileMapLayer, Node2D } from "@engine/runtime";

/** Click to build a wooden wall where the ghost is green; right-click to take one down. */
export default class Builder extends BuildGhost {
  wallTile = 5;
  reach = 90;

  _ready() {
    const walls = this.getNode<TileMapLayer>("../Walls")!;
    const plateau = this.getNode<TileMapLayer>("../Plateau")!;
    const player = this.getNode<Node2D>("../Player")!;
    this.canPlace = (cell) => {
      const at = this.targetMap()!.mapToGlobal(cell);
      const near = Math.hypot(at.x - player.globalPosition.x, at.y - player.globalPosition.y) < this.reach;
      const playerCell = this.targetMap()!.globalToMap(player.globalPosition);
      const onPlayer = playerCell.x === cell.x && playerCell.y === cell.y;
      return near && !onPlayer && walls.getCell(cell.x, cell.y) < 0 && plateau.getCell(cell.x, cell.y) < 0;
    };
  }

  _process() {
    const walls = this.getNode<TileMapLayer>("../Walls")!;
    if (Input.isActionJustPressed("build") && this.valid && this.cell) walls.setCell(this.cell.x, this.cell.y, this.wallTile);
    if (Input.isActionJustPressed("remove") && this.cell && walls.getCell(this.cell.x, this.cell.y) === this.wallTile) {
      walls.eraseCell(this.cell.x, this.cell.y); // only walls you built; stones stay
    }
  }
}
