/**
 * Block World: an endless isometric world of blocks on stacked levels. You dig, place, and go down into caves.
 * Put the player (and anything else that walks around) inside the BlockWorld node: it sorts them with the blocks,
 * draws only the chunks near the node it follows, and shows one level at a time (the levels above are cut away).
 * Underground it gets dark, and torches light the way.
 *
 * This file is yours to change once the plugin is in your project: see help/block-world.md.
 */
import { Node2D, TileMapLayer, CanvasModulate, PointLight2D, Signal, definePlugin, type Node, type PropDef } from "@engine/runtime";
import { BlockData, CHUNK, useDefaultBlocks, type Generator, type SavedWorld } from "./world";

export class BlockWorld extends Node2D {
  static override readonly typeName: string = "BlockWorld";
  static override props: PropDef[] = [
    ...Node2D.props.filter((p) => p.name !== "ySort"),
    { name: "seed", kind: "string" },
    { name: "follow", kind: "string" },
    { name: "viewRadius", kind: "number" },
    { name: "startLevel", kind: "number" },
    { name: "deepest", kind: "number" },
    { name: "tileSetPath", kind: "file", options: [".tileset.json"] },
    { name: "undergroundColor", kind: "color" },
    { name: "standardBlocks", kind: "boolean" },
  ];

  /** The same seed always makes the same world. */
  seed = "my world";
  /** The node the world is drawn around (usually the player), as a path from here: "Player". */
  follow = "Player";
  /** How many chunks (16 × 16 cells) around it are drawn. */
  viewRadius = 2;
  /** The level the game starts on (0 = the surface). */
  startLevel = 0;
  /** How many levels down you can dig. */
  deepest = 8;
  tileSetPath = "plugins/block-world/assets/blocks.tileset.json";
  /** The tint underground, where only lights show the way. */
  undergroundColor = "#0b0b14";
  /** Use the standard blocks and world (grass, water, trees, stone, caves, ore). Off: define your own. */
  standardBlocks = true;

  /** A block broke: cell, level, the block, and the item it dropped. */
  readonly blockBroken = new Signal<[x: number, y: number, level: number, block: string, drop: string]>();
  /** The level being shown changed. */
  readonly levelChanged = new Signal<[level: number]>();

  data: BlockData;
  private floorLayer: TileMapLayer | null = null;
  private blockLayer: TileMapLayer | null = null;
  private dark: CanvasModulate | null = null;
  private lights = new Map<string, PointLight2D>();
  private shown = new Set<string>();
  private centre = "";
  private _level = 0;
  private started = false;

  constructor() {
    super();
    this.ySort = true; // walkers inside are drawn in front of or behind blocks by where they stand
    this.data = new BlockData(this.seed);
  }

  /** The level shown (0 = the surface, 1 = one level down, …). */
  get level(): number {
    return this._level;
  }

  override _engineStart(): void {
    this.data = this.makeData();
    this._level = Math.max(0, Math.floor(this.startLevel));
    const layer = (name: string, edges: boolean) => {
      const l = new TileMapLayer();
      l.name = name;
      l.shape = "isometric";
      l.cellSize = [32, 16];
      l.tileSet = this.tileSetPath;
      if (edges) l.edgeLayer = 1; // the edge of what's drawn is a wall: you can't walk off the world
      return l;
    };
    this.dark = new CanvasModulate();
    this.dark.name = "Dark";
    this.floorLayer = layer("Floor", true);
    this.blockLayer = layer("Blocks", false);
    // First in line, so underground darkness wins over a DayNightCycle elsewhere.
    this.addChild(this.dark, 0);
    this.addChild(this.floorLayer, 1);
    this.addChild(this.blockLayer, 2);
    this.started = true;
    this.updateDarkness();
    this.refresh(true);
  }

  private makeData(): BlockData {
    const d = new BlockData(this.seed);
    if (this.standardBlocks) useDefaultBlocks(d);
    return d;
  }

  override _engineProcess(): void {
    if (this.started) this.refresh(false);
  }

  private followed(): Node2D | null {
    const n = this.follow ? this.getNode(this.follow) : null;
    return n instanceof Node2D ? n : null;
  }

  /** Draw the chunks around the followed node; forget the far ones (changes are kept). */
  private refresh(force: boolean) {
    if (!this.floorLayer) return;
    const f = this.followed();
    const c = f ? this.cellAt(f.globalPosition) : { x: 0, y: 0 };
    const cx = Math.floor(c.x / CHUNK), cy = Math.floor(c.y / CHUNK);
    const key = `${cx},${cy},${this._level}`;
    if (!force && key === this.centre) return;
    this.centre = key;
    const want = new Set<string>();
    const r = Math.max(0, Math.floor(this.viewRadius));
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) want.add(`${cx + i},${cy + j},${this._level}`);
    for (const k of this.shown) if (!want.has(k)) this.erase(k);
    for (const k of want) if (!this.shown.has(k)) this.paint(k);
    this.data.unloadExcept(want);
  }

  private paint(key: string) {
    this.shown.add(key);
    for (const cell of this.data.chunkCells(key)) this.drawCell(cell.x, cell.y); // lights come with their blocks
  }

  private erase(key: string) {
    const [cx, cy] = key.split(",").map(Number);
    for (let j = 0; j < CHUNK; j++)
      for (let i = 0; i < CHUNK; i++) {
        this.floorLayer!.eraseCell(cx * CHUNK + i, cy * CHUNK + j);
        this.blockLayer!.eraseCell(cx * CHUNK + i, cy * CHUNK + j);
        this.removeLight(cx * CHUNK + i, cy * CHUNK + j);
      }
    this.shown.delete(key);
  }

  private drawCell(x: number, y: number) {
    if (!this.floorLayer || !this.shown.has(this.data.chunkKeyOf(x, y, this._level))) return;
    const f = this.data.getFloor(x, y, this._level);
    const b = this.data.getBlock(x, y, this._level);
    const fd = f ? this.data.block(f) : null, bd = b ? this.data.block(b) : null;
    if (fd) this.floorLayer!.setCell(x, y, fd.tile);
    else this.floorLayer!.eraseCell(x, y);
    if (bd) this.blockLayer!.setCell(x, y, bd.tile);
    else this.blockLayer!.eraseCell(x, y);
    this.removeLight(x, y);
    if (bd?.light) this.addLight(x, y, bd.light);
  }

  private addLight(x: number, y: number, range: number) {
    const light = new PointLight2D();
    light.name = `Light ${x},${y}`;
    light.color = "#ffc87a";
    light.range = range;
    const at = this.floorLayer!.mapToGlobal({ x, y });
    light.position.set(at.x - this.globalPosition.x, at.y - this.globalPosition.y - 10);
    this.addChild(light);
    this.lights.set(`${x},${y}`, light);
  }

  private removeLight(x: number, y: number) {
    const l = this.lights.get(`${x},${y}`);
    if (l) {
      l.queueFree();
      this.lights.delete(`${x},${y}`);
    }
  }

  private clearAll() {
    for (const k of [...this.shown]) this.erase(k);
  }

  private updateDarkness() {
    if (this.dark) {
      this.dark.color = this.undergroundColor;
      this.dark.enabled = this._level > 0;
    }
  }

  // ---------------- for scripts ----------------

  /** The cell at a position in the world ({ x, y } in pixels). */
  cellAt(pos: { x: number; y: number }): { x: number; y: number } {
    return this.floorLayer ? this.floorLayer.globalToMap(pos) : { x: 0, y: 0 };
  }
  /** The middle of a cell, in world pixels. */
  cellCenter(cell: { x: number; y: number }): { x: number; y: number } {
    return this.floorLayer ? this.floorLayer.mapToGlobal(cell) : { x: 0, y: 0 };
  }
  /** The block in a cell (on the level shown, or another), or null. */
  getBlock(x: number, y: number, level = this._level): string | null {
    return this.data.getBlock(x, y, level);
  }
  getFloor(x: number, y: number, level = this._level): string | null {
    return this.data.getFloor(x, y, level);
  }
  /** Hit the block in a cell on the level shown. Returns the item it drops once it breaks, else null. */
  hit(x: number, y: number, power = 1): string | null {
    const block = this.data.getBlock(x, y, this._level);
    const drop = this.data.hit(x, y, this._level, power);
    if (drop === null) return null;
    this.drawCell(x, y);
    this.blockBroken.emit(x, y, this._level, block ?? "", drop);
    return drop;
  }
  /** How broken the block in a cell is, 0 to 1. */
  damageAt(x: number, y: number): number {
    return this.data.damageAt(x, y, this._level);
  }
  /** Put a block (like "torch" or "wood_wall") on an open cell of the level shown. */
  place(x: number, y: number, block: string): boolean {
    if (!this.data.place(x, y, this._level, block)) return false;
    this.drawCell(x, y);
    return true;
  }
  /** Replace a cell's block outright (null empties it), on any level. */
  setBlock(x: number, y: number, block: string | null, level = this._level): void {
    this.data.setBlock(x, y, level, block);
    if (level === this._level) this.drawCell(x, y);
  }
  /** Open a hole down to the next level (with a ladder below). False if something's in the way. */
  digDown(x: number, y: number): boolean {
    if (this._level >= this.deepest) return false;
    if (!this.data.digDown(x, y, this._level)) return false;
    this.drawCell(x, y);
    return true;
  }
  /** Standing here, could you climb down (a hole) or up (a ladder)? */
  isHole(x: number, y: number): boolean {
    return this.data.getFloor(x, y, this._level) === "hole";
  }
  isLadder(x: number, y: number): boolean {
    return this.data.getFloor(x, y, this._level) === "ladder";
  }
  /** Show another level (the player keeps standing where it is). */
  moveToLevel(level: number): void {
    const l = Math.max(0, Math.min(this.deepest, Math.floor(level)));
    if (l === this._level) return;
    this.clearAll();
    this._level = l;
    this.updateDarkness();
    this.refresh(true);
    this.levelChanged.emit(l);
  }
  /** Add or change a kind of block. Floors are `layer: "floor"`. */
  defineBlock(def: Parameters<BlockData["defineBlock"]>[0]) {
    return this.data.defineBlock(def);
  }
  /** Make the world your own way: fn(x, y, level) returns { floor, block }. Takes effect for chunks not made yet. */
  setGenerator(fn: Generator): void {
    this.data.generator = fn;
    if (this.started) {
      this.data.unloadExcept(new Set());
      this.clearAll();
      this.refresh(true);
    }
  }
  /** Everything that was changed, as plain data for SaveData. */
  save(): SavedWorld & { level: number } {
    return { ...this.data.save(), level: this._level };
  }
  /** Put back what save() gave. */
  load(saved: SavedWorld & { level?: number }): void {
    this.data.load(saved);
    this.clearAll();
    if (typeof saved.level === "number") this._level = saved.level;
    this.updateDarkness();
    this.refresh(true);
  }
}

export default definePlugin({ nodes: [BlockWorld as never] });
