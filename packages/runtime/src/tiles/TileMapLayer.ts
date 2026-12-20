import * as THREE from "three";
import type { PropDef } from "../Node";
import { Node2D, elevationOf } from "../nodes2d/Node2D";
import { loadTileSet, tileUV, N, E, S, W, type LoadedTileSet } from "./TileSet";

export const CHUNK = 16;
type Cell = { tile: number; terrain: number };
const key = (x: number, y: number) => `${x},${y}`;
const squareChunk = (x: number, y: number) => `${Math.floor(x / CHUNK)},${Math.floor(y / CHUNK)}`;
/** Iso blocks are bands of anti-diagonals (x + y), so drawing them in band order is back to front. */
const isoChunk = (x: number, y: number) => `d${Math.floor((x + y) / CHUNK)}`;

export type GridShape = "square" | "isometric";

/**
 * A grid of tiles from a TileSet (like Godot's TileMapLayer). Paint it in the 2D view, or from a script:
 * `layer.setCell(x, y, tileIndex)`, `layer.setTerrain(x, y, terrainIndex)` (auto-tiles), `layer.eraseCell(x, y)`.
 */
export class TileMapLayer extends Node2D {
  static override readonly typeName: string = "TileMapLayer";
  static override props: PropDef[] = [
    ...Node2D.props,
    { name: "tileSet", kind: "file", options: [".tileset.json"] },
    { name: "shape", kind: "enum", options: ["square", "isometric"] },
    { name: "cellSize", kind: "vector2" },
    { name: "cells", kind: "cells" },
    { name: "collisionLayer", kind: "layers" },
    { name: "collisionMask", kind: "layers" },
    { name: "castShadows", kind: "boolean" },
    { name: "blockBelow", kind: "boolean" },
    { name: "edgeLayer", kind: "layers" },
  ];
  /** Layers the solid tiles are on, and the layers they collide with (bit flags). */
  collisionLayer = 1;
  collisionMask = 1;

  /** Meshes for each 16×16 block of cells (drawn Pixi-tilemap style: one draw per block). */
  readonly chunkGroup = new THREE.Group();
  /** Under a Y Sort parent: one mesh per row (per anti-diagonal on iso maps), sorted with the sprites. */
  readonly rowGroup = new THREE.Group();
  /** The loaded tileset (null until loaded). */
  loadedTileSet: LoadedTileSet | null = null;
  loaded: Promise<void> = Promise.resolve();
  /** Goes up on every change (physics uses it to rebuild collisions). */
  version = 0;

  private _tileSet = "";
  private _shape: GridShape = "square";
  private _cellSize: [number, number] = [0, 0];

  /** square = a normal grid; isometric = diamonds, for isometric games. */
  get shape(): GridShape {
    return this._shape;
  }
  set shape(v: GridShape) {
    const next: GridShape = v === "isometric" ? "isometric" : "square";
    if (next === this._shape) return;
    for (const k of this.chunks.keys()) this.dirty.add(k);
    this._shape = next;
    this.markAllDirty();
  }

  /** Size of one grid cell in pixels; [0, 0] = the tile size. Iso maps usually use a 2:1 diamond, e.g. [32, 16]. */
  get cellSize(): [number, number] {
    return [...this._cellSize] as [number, number];
  }
  set cellSize(v: [number, number]) {
    this._cellSize = [Math.max(0, Number(v?.[0]) || 0), Math.max(0, Number(v?.[1]) || 0)];
    this.markAllDirty();
  }

  /** The cell size actually used: cellSize, or the tile size where cellSize is 0. */
  get cellPixelSize(): [number, number] {
    const [tw, th] = this.tileSize;
    return [this._cellSize[0] || tw, this._cellSize[1] || th];
  }

  private chunkKey(x: number, y: number): string {
    return this._shape === "isometric" ? isoChunk(x, y) : squareChunk(x, y);
  }
  private map = new Map<string, Cell>();
  private dirty = new Set<string>();
  private chunks = new Map<string, THREE.Mesh>();
  private material: THREE.MeshBasicMaterial | null = null;

  constructor() {
    super();
    this.object3d.add(this.chunkGroup);
    this.rowGroup.visible = false;
    this.object3d.add(this.rowGroup);
  }

  private _blockBelow = false;
  private _edgeLayer = 0;
  /** Every painted cell is solid (on Collision Layer), whatever its tile: a raised plateau, seen from the ground. */
  get blockBelow(): boolean {
    return this._blockBelow;
  }
  set blockBelow(v: boolean) {
    this._blockBelow = !!v;
    this.version++;
  }
  /** Layers that get an invisible wall around the outside of the painted area, so things up on it can't walk off. 0 = none. */
  get edgeLayer(): number {
    return this._edgeLayer;
  }
  set edgeLayer(v: number) {
    this._edgeLayer = Number(v) >>> 0;
    this.version++;
  }

  // ---------- occupancy (building) ----------
  private occupants = new Map<string, import("../Node").Node>();

  /** Mark a cell as taken by something (a placed wall, a chest). Freed nodes let go of their cell by themselves. */
  occupy(x: number, y: number, node: import("../Node").Node): void {
    this.occupants.set(key(x, y), node);
  }
  /** Free a cell. */
  vacate(x: number, y: number): void {
    this.occupants.delete(key(x, y));
  }
  /** What's on a cell (null if nothing, or if it has left the scene). */
  occupant(x: number, y: number): import("../Node").Node | null {
    const n = this.occupants.get(key(x, y));
    if (!n) return null;
    const top = (a: import("../Node").Node) => {
      let t = a;
      while (t.parent) t = t.parent;
      return t;
    };
    if (top(n) !== top(this)) {
      this.occupants.delete(key(x, y));
      return null;
    }
    return n;
  }
  /**
   * Can something be built here? The cell has a tile (unless needsGround is false), the tile isn't solid,
   * and nothing occupies it.
   */
  isCellFree(x: number, y: number, opts: { needsGround?: boolean } = {}): boolean {
    if ((opts.needsGround ?? true) && this.getCell(x, y) < 0) return false;
    if (this.isSolid(x, y)) return false;
    return !this.occupant(x, y);
  }

  // ---------- rows (for Y Sort) ----------
  private rowMode = false;
  private rows = new Map<number, THREE.Mesh>();
  private dirtyRows = new Set<number>();
  private rowHandles = new Map<number, { rowY: number; layer: TileMapLayer; prepareDraw(): void; setRenderOrder(o: number): void }>();

  /** Which row a cell is drawn in: its anti-diagonal on iso maps, its y on square ones. */
  private rowOf(x: number, y: number): number {
    return this._shape === "isometric" ? x + y : y;
  }

  /** The engine turns this on under a Y Sort parent. */
  setRowMode(on: boolean): void {
    if (on === this.rowMode) return;
    this.rowMode = on;
    this.markAllDirty();
  }

  /** One drawable per row with tiles, each with the y it sorts by (world y of the row's cell centres). */
  rowDrawables(): { rowY: number; layer: TileMapLayer; prepareDraw(): void; setRenderOrder(o: number): void }[] {
    const used = new Set<number>();
    for (const k of this.map.keys()) {
      const [x, y] = k.split(",").map(Number);
      used.add(this.rowOf(x, y));
    }
    const g = this.globalPosition;
    const out = [];
    for (const r of [...used].sort((a, b) => a - b)) {
      let h = this.rowHandles.get(r);
      if (!h) {
        h = {
          rowY: 0,
          layer: this,
          prepareDraw: () => this.prepareDraw(),
          setRenderOrder: (o: number) => {
            const m = this.rows.get(r);
            if (m) m.renderOrder = o;
          },
        };
        this.rowHandles.set(r, h);
      }
      const c = this._shape === "isometric" ? this.mapToLocal({ x: r, y: 0 }) : this.mapToLocal({ x: 0, y: r });
      h.rowY = g.y + c.y;
      out.push(h);
    }
    return out;
  }

  get tileSet(): string {
    return this._tileSet;
  }
  set tileSet(path: string) {
    path = path ?? "";
    if (path === this._tileSet) return;
    this._tileSet = path;
    this.load();
  }

  /** Re-read the tileset (after it was edited and saved). */
  reload(): Promise<void> {
    this.load();
    return this.loaded;
  }

  private load() {
    const path = this._tileSet;
    this.loadedTileSet = null;
    this.markAllDirty();
    if (!path) {
      this.loaded = Promise.resolve();
      return;
    }
    this.loaded = loadTileSet(path).then(
      (ts) => {
        if (path !== this._tileSet) return;
        this.loadedTileSet = ts;
        this.material?.dispose();
        this.material = new THREE.MeshBasicMaterial({ map: ts.texture, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
        // Terrain cells painted before the tileset arrived get their tiles now.
        for (const k of this.map.keys()) {
          const [x, y] = k.split(",").map(Number);
          if (this.map.get(k)!.terrain >= 0) this.retile(x, y);
        }
        this.markAllDirty();
      },
      (e) => console.error(`Failed to load tileset "${path}"`, e),
    );
  }

  /** Size of one tile in pixels. */
  get tileSize(): [number, number] {
    return this.loadedTileSet?.data.tileSize ?? [16, 16];
  }

  // ---------- cells ----------
  getCell(x: number, y: number): number {
    return this.map.get(key(x, y))?.tile ?? -1;
  }
  getTerrain(x: number, y: number): number {
    return this.map.get(key(x, y))?.terrain ?? -1;
  }
  setCell(x: number, y: number, tile: number): void {
    if (tile < 0) return this.eraseCell(x, y);
    const had = this.map.get(key(x, y));
    this.map.set(key(x, y), { tile, terrain: -1 });
    this.touch(x, y);
    if (had && had.terrain >= 0) this.retileAround(x, y);
  }
  /**
   * Paint rows of tile ids (a generated map) with the top-left at `origin`. -1 empties a cell. `tileFor` can turn
   * each value into a tile first: `paintGrid(noise, origin, (h) => (h < 0.35 ? 0 : 1))`.
   */
  paintGrid(grid: number[][], origin: { x: number; y: number } = { x: 0, y: 0 }, tileFor?: (value: number, x: number, y: number) => number): void {
    for (let y = 0; y < grid.length; y++)
      for (let x = 0; x < grid[y].length; x++) {
        const v = grid[y][x];
        const t = tileFor ? tileFor(v, origin.x + x, origin.y + y) : v;
        if (t < 0) this.eraseCell(origin.x + x, origin.y + y);
        else this.setCell(origin.x + x, origin.y + y, t);
      }
  }
  /** Rows of tile ids from an area of this layer (-1 = empty), e.g. an example to learn rules from. */
  readGrid(x: number, y: number, width: number, height: number): number[][] {
    const rows: number[][] = [];
    for (let j = 0; j < height; j++) {
      const row: number[] = [];
      for (let i = 0; i < width; i++) row.push(this.getCell(x + i, y + j));
      rows.push(row);
    }
    return rows;
  }
  eraseCell(x: number, y: number): void {
    const had = this.map.get(key(x, y));
    if (!had) return;
    this.map.delete(key(x, y));
    this.touch(x, y);
    if (had.terrain >= 0) this.retileAround(x, y);
  }
  /** Paint terrain: the right tile is chosen from the neighbours, and the neighbours update too. */
  setTerrain(x: number, y: number, terrain: number): void {
    this.map.set(key(x, y), { tile: -1, terrain });
    this.retile(x, y);
    this.retileAround(x, y);
  }
  getUsedCells(): [number, number][] {
    return [...this.map.keys()].map((k) => k.split(",").map(Number) as [number, number]);
  }
  clear(): void {
    for (const k of this.map.keys()) {
      const [x, y] = k.split(",").map(Number);
      this.dirty.add(this.chunkKey(x, y));
      this.dirtyRows.add(this.rowOf(x, y));
    }
    this.map.clear();
    this.version++;
  }
  /** A one-way tile: only blocks from above (set in the TileSet editor). */
  isOneWay(x: number, y: number): boolean {
    const t = this.getCell(x, y);
    return t >= 0 && !!this.loadedTileSet?.data.tiles[String(t)]?.oneWay;
  }

  /** Solid tiles block PointLight2D light (their outside edges cast shadows). */
  castShadows = false;

  /** Is this cell's tile marked solid in the tileset? */
  isSolid(x: number, y: number): boolean {
    const t = this.getCell(x, y);
    return t >= 0 && !!this.loadedTileSet?.data.tiles[String(t)]?.solid;
  }

  /** Saved form: [x, y, tile] or [x, y, tile, terrain]. */
  get cells(): number[][] {
    return [...this.map.entries()].map(([k, c]) => {
      const [x, y] = k.split(",").map(Number);
      return c.terrain >= 0 ? [x, y, c.tile, c.terrain] : [x, y, c.tile];
    });
  }
  set cells(list: number[][]) {
    this.clear();
    for (const [x, y, tile, terrain] of list ?? []) {
      this.map.set(key(x, y), { tile, terrain: terrain ?? -1 });
      this.dirty.add(this.chunkKey(x, y));
      this.dirtyRows.add(this.rowOf(x, y));
    }
  }

  /** The cell under a point in the layer's own space. */
  localToMap(p: { x: number; y: number }) {
    const [cw, ch] = this.cellPixelSize;
    if (this._shape === "isometric") {
      // Undo centre = ((x − y)·w/2, (x + y)·h/2); the diamond becomes a unit square around (x, y).
      const a = p.x / (cw / 2);
      const b = p.y / (ch / 2);
      return { x: Math.floor((a + b) / 2 + 0.5), y: Math.floor((b - a) / 2 + 0.5) };
    }
    return { x: Math.floor(p.x / cw), y: Math.floor(p.y / ch) };
  }
  /** The cell under a point in world (global) coordinates. */
  globalToMap(p: { x: number; y: number }) {
    this.object3d.updateWorldMatrix(true, false);
    const v = new THREE.Vector3(p.x, p.y, 0).applyMatrix4(new THREE.Matrix4().copy(this.object3d.matrixWorld).invert());
    return this.localToMap(v);
  }
  /** The centre of a cell in the layer's own space. */
  mapToLocal(c: { x: number; y: number }) {
    const [cw, ch] = this.cellPixelSize;
    if (this._shape === "isometric") return { x: ((c.x - c.y) * cw) / 2, y: ((c.x + c.y) * ch) / 2 };
    return { x: c.x * cw + cw / 2, y: c.y * ch + ch / 2 };
  }

  /** The centre of a cell in world coordinates. */
  mapToGlobal(c: { x: number; y: number }) {
    const l = this.mapToLocal(c);
    this.object3d.updateWorldMatrix(true, false);
    const v = new THREE.Vector3(l.x, l.y, 0).applyMatrix4(this.object3d.matrixWorld);
    return { x: v.x, y: v.y };
  }

  // ---------- auto-tiling ----------
  private mask(x: number, y: number, terrain: number) {
    const same = (dx: number, dy: number) => this.getTerrain(x + dx, y + dy) === terrain;
    return (same(0, -1) ? N : 0) | (same(1, 0) ? E : 0) | (same(0, 1) ? S : 0) | (same(-1, 0) ? W : 0);
  }
  private retile(x: number, y: number) {
    const c = this.map.get(key(x, y));
    if (!c || c.terrain < 0) return;
    const terrain = this.loadedTileSet?.data.terrains[c.terrain];
    if (!terrain) return this.touch(x, y);
    const m = this.mask(x, y, c.terrain);
    const tiles = terrain.tiles;
    const tile = tiles[String(m)] ?? tiles["15"] ?? Object.values(tiles)[0] ?? -1;
    c.tile = tile;
    this.touch(x, y);
  }
  private retileAround(x: number, y: number) {
    this.retile(x, y - 1);
    this.retile(x + 1, y);
    this.retile(x, y + 1);
    this.retile(x - 1, y);
  }

  // ---------- drawing ----------
  private touch(x: number, y: number) {
    this.dirty.add(this.chunkKey(x, y));
    this.dirtyRows?.add(this.rowOf(x, y));
    this.version++;
  }
  private markAllDirty() {
    for (const k of this.chunks.keys()) this.dirty.add(k);
    for (const r of this.rows?.keys() ?? []) this.dirtyRows.add(r);
    for (const k of this.map.keys()) {
      const [x, y] = k.split(",").map(Number);
      this.dirty.add(this.chunkKey(x, y));
      this.dirtyRows?.add(this.rowOf(x, y));
    }
    this.version++;
  }

  /** Rebuild the meshes of blocks (or rows, under Y Sort) that changed. Returns which were rebuilt. */
  updateMeshes(): string[] {
    if (!this.loadedTileSet || !this.material) return [];
    this.chunkGroup.visible = !this.rowMode;
    this.rowGroup.visible = this.rowMode;
    if (this.rowMode) return this.updateRows();
    if (this.dirty.size === 0) return [];
    const rebuilt = [...this.dirty];
    this.dirty.clear();
    const byChunk = new Map<string, [number, number, number][]>();
    for (const ck of rebuilt) byChunk.set(ck, []);
    for (const [k, c] of this.map) {
      if (c.tile < 0) continue;
      const [x, y] = k.split(",").map(Number);
      byChunk.get(this.chunkKey(x, y))?.push([x, y, c.tile]);
    }
    for (const ck of rebuilt) {
      const old = this.chunks.get(ck);
      if (old) {
        old.geometry.dispose();
        this.chunkGroup.remove(old);
        this.chunks.delete(ck);
      }
      const mesh = this.buildMesh(byChunk.get(ck)!);
      if (!mesh) continue;
      this.chunks.set(ck, mesh);
      this.chunkGroup.add(mesh);
    }
    return rebuilt;
  }

  private updateRows(): string[] {
    if (this.dirtyRows.size === 0) return [];
    const rebuilt = [...this.dirtyRows];
    this.dirtyRows.clear();
    const byRow = new Map<number, [number, number, number][]>();
    for (const r of rebuilt) byRow.set(r, []);
    for (const [k, c] of this.map) {
      if (c.tile < 0) continue;
      const [x, y] = k.split(",").map(Number);
      byRow.get(this.rowOf(x, y))?.push([x, y, c.tile]);
    }
    for (const r of rebuilt) {
      const old = this.rows.get(r);
      if (old) {
        old.geometry.dispose();
        this.rowGroup.remove(old);
        this.rows.delete(r);
      }
      const mesh = this.buildMesh(byRow.get(r)!);
      if (!mesh) continue;
      this.rows.set(r, mesh);
      this.rowGroup.add(mesh);
    }
    // Keep the group's children in row order (handy for debugging and tests).
    this.rowGroup.children.sort((a, b) => this.rowKeyOf(a as THREE.Mesh) - this.rowKeyOf(b as THREE.Mesh));
    return rebuilt.map(String);
  }

  private rowKeyOf(m: THREE.Mesh): number {
    for (const [r, mesh] of this.rows) if (mesh === m) return r;
    return 0;
  }

  /** One mesh for a set of cells: each tile image sits on the bottom of its cell, centred across. */
  private buildMesh(cells: [number, number, number][]): THREE.Mesh | null {
    if (!cells.length || !this.loadedTileSet || !this.material) return null;
    const ts = this.loadedTileSet;
    const [tw, th] = ts.data.tileSize;
    const [, ch] = this.cellPixelSize;
    if (this._shape === "isometric") cells.sort((a, b) => a[0] + a[1] - (b[0] + b[1]) || a[0] - b[0]); // back to front
    // A tiny inset keeps neighbouring tiles' pixels from bleeding in at the edges.
    const img = ts.texture.image as { width: number; height: number };
    const eu = 0.01 / img.width;
    const ev = 0.01 / img.height;
    const pos = new Float32Array(cells.length * 12);
    const uv = new Float32Array(cells.length * 8);
    const idx = new Uint32Array(cells.length * 6);
    cells.forEach(([x, y, tile], i) => {
      // Taller tiles (blocks, trees) rise upward from the cell's bottom.
      const c = this.mapToLocal({ x, y });
      const x0 = c.x - tw / 2;
      const x1 = x0 + tw;
      const y1 = c.y + ch / 2;
      const y0 = y1 - th;
      pos.set([x0, y0, 0, x1, y0, 0, x1, y1, 0, x0, y1, 0], i * 12);
      const { u0, v0, u1, v1 } = tileUV(ts, tile);
      const top = 1 - v0 - ev;
      const bottom = 1 - v1 + ev;
      uv.set([u0 + eu, top, u1 - eu, top, u1 - eu, bottom, u0 + eu, bottom], i * 8);
      idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    const mesh = new THREE.Mesh(g, this.material);
    mesh.frustumCulled = false;
    return mesh;
  }

  /** The sprite batcher calls this before drawing. */
  prepareDraw(): void {
    this.updateMeshes();
    // Elevation raises the picture only.
    const lift = elevationOf(this);
    this.chunkGroup.position.y = this.rowGroup.position.y = -lift;
  }

  setRenderOrder(order: number): void {
    for (const [k, m] of this.chunks) {
      // Iso bands draw back to front within the layer's slot.
      const band = k.startsWith("d") ? Number(k.slice(1)) : 0;
      m.renderOrder = order + (band + 1e5) / 1e7;
    }
  }
}
