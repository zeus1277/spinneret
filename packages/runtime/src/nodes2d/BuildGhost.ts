import type { PropDef } from "../Node";
import { Sprite2D } from "./Sprite2D";
import { TileMapLayer } from "../tiles/TileMapLayer";
import { Input } from "../input/Input";

/**
 * A see-through preview for building: it snaps to the cell under the mouse on a TileMapLayer (square or isometric)
 * and turns green where something can be built, red where it can't. Read `cell` and `valid` to place things.
 */
export class BuildGhost extends Sprite2D {
  static override readonly typeName: string = "BuildGhost";
  static override props: PropDef[] = [
    ...Sprite2D.props,
    { name: "map", kind: "string" },
    { name: "needsGround", kind: "boolean" },
    { name: "followMouse", kind: "boolean" },
    { name: "validColor", kind: "color" },
    { name: "blockedColor", kind: "color" },
  ];

  /** Path to the TileMapLayer whose grid it snaps to, e.g. "../Ground". */
  map = "";
  /** Only cells with a tile on that map count as buildable. */
  needsGround = true;
  /** Follow the mouse. Off = move it yourself with moveTo(cell) (gamepad, keyboard). */
  followMouse = true;
  validColor = "#7cff8a";
  blockedColor = "#ff5a5a";
  /** The cell it's over (null when there's no map). */
  cell: { x: number; y: number } | null = null;
  /** True when the cell is free to build on. */
  valid = false;
  /** Your own extra rule, e.g. (cell) => player is close enough. */
  canPlace: ((cell: { x: number; y: number }) => boolean) | null = null;

  constructor() {
    super();
    this.opacity = 0.6;
  }

  /** The TileMapLayer it snaps to, or null. */
  targetMap(): TileMapLayer | null {
    const m = this.map ? this.getNode(this.map) : null;
    return m instanceof TileMapLayer ? m : null;
  }

  /** Put it on a cell yourself (with followMouse off). */
  moveTo(cell: { x: number; y: number }): void {
    this.cell = { x: cell.x, y: cell.y };
    this.refresh();
  }

  override _engineProcess(delta: number): void {
    super._engineProcess?.(delta);
    const m = this.targetMap();
    if (!m) {
      this.cell = null;
      this.refresh();
      return;
    }
    if (this.followMouse) this.cell = m.globalToMap(Input.mouseWorldPosition);
    this.refresh();
  }

  private refresh(): void {
    const m = this.targetMap();
    if (!m || !this.cell) {
      this.valid = false;
      this.visible = false;
      return;
    }
    // Off the ground (outside the map) there's nothing to show.
    this.visible = !this.needsGround || m.getCell(this.cell.x, this.cell.y) >= 0;
    this.globalPosition = m.mapToGlobal(this.cell);
    this.valid = m.isCellFree(this.cell.x, this.cell.y, { needsGround: this.needsGround }) && (this.canPlace?.(this.cell) ?? true);
    this.modulate = this.valid ? this.validColor : this.blockedColor;
  }
}
