import * as THREE from "three";
import type { PropDef } from "../Node";
import { Node2D } from "../nodes2d/Node2D";
import { loadTileSet, tileUV, N, E, S, W, type LoadedTileSet } from "./TileSet";

export const CHUNK = 16;
type Cell = { tile: number; terrain: number };
const key = (x: number, y: number) => `${x},${y}`;
const chunkKey = (x: number, y: number) => `${Math.floor(x / CHUNK)},${Math.floor(y / CHUNK)}`;

/**
 * A grid of tiles from a TileSet (like Godot's TileMapLayer). Paint it in the 2D view, or from a script:
 * `layer.setCell(x, y, tileIndex)`, `layer.setTerrain(x, y, terrainIndex)` (auto-tiles), `layer.eraseCell(x, y)`.
 */
export class TileMapLayer extends Node2D {
  static override readonly typeName: string = "TileMapLayer";
  static override props: PropDef[] = [
    ...Node2D.props,
    { name: "tileSet", kind: "file", options: [".tileset.json"] },
    { name: "cells", kind: "cells" },
    { name: "collisionLayer", kind: "layers" },
    { name: "collisionMask", kind: "layers" },
    { name: "castShadows", kind: "boolean" },
  ];
  /** Layers the solid tiles are on, and the layers they collide with (bit flags). */
  collisionLayer = 1;
  collisionMask = 1;

  /** Meshes for each 16×16 block of cells (drawn Pixi-tilemap style: one draw per block). */
  readonly chunkGroup = new THREE.Group();
  /** The loaded tileset (null until loaded). */
  loadedTileSet: LoadedTileSet | null = null;
  loaded: Promise<void> = Promise.resolve();
  /** Goes up on every change (physics uses it to rebuild collisions). */
  version = 0;

  private _tileSet = "";
  private map = new Map<string, Cell>();
  private dirty = new Set<string>();
  private chunks = new Map<string, THREE.Mesh>();
  private material: THREE.MeshBasicMaterial | null = null;

  constructor() {
    super();
    this.object3d.add(this.chunkGroup);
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
      this.dirty.add(chunkKey(x, y));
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
      this.dirty.add(chunkKey(x, y));
    }
  }

  localToMap(p: { x: number; y: number }) {
    const [tw, th] = this.tileSize;
    return { x: Math.floor(p.x / tw), y: Math.floor(p.y / th) };
  }
  /** The cell under a point in world (global) coordinates. */
  globalToMap(p: { x: number; y: number }) {
    this.object3d.updateWorldMatrix(true, false);
    const v = new THREE.Vector3(p.x, p.y, 0).applyMatrix4(new THREE.Matrix4().copy(this.object3d.matrixWorld).invert());
    return this.localToMap(v);
  }
  mapToLocal(c: { x: number; y: number }) {
    const [tw, th] = this.tileSize;
    return { x: c.x * tw + tw / 2, y: c.y * th + th / 2 };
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
    this.dirty.add(chunkKey(x, y));
    this.version++;
  }
  private markAllDirty() {
    for (const k of this.chunks.keys()) this.dirty.add(k);
    for (const k of this.map.keys()) {
      const [x, y] = k.split(",").map(Number);
      this.dirty.add(chunkKey(x, y));
    }
    this.version++;
  }

  /** Rebuild the meshes of blocks that changed. Returns which blocks were rebuilt. */
  updateMeshes(): string[] {
    if (!this.loadedTileSet || !this.material || this.dirty.size === 0) return [];
    const rebuilt = [...this.dirty];
    this.dirty.clear();
    const ts = this.loadedTileSet;
    const [tw, th] = ts.data.tileSize;
    const byChunk = new Map<string, [number, number, number][]>();
    for (const ck of rebuilt) byChunk.set(ck, []);
    for (const [k, c] of this.map) {
      if (c.tile < 0) continue;
      const [x, y] = k.split(",").map(Number);
      byChunk.get(chunkKey(x, y))?.push([x, y, c.tile]);
    }
    // A tiny inset keeps neighbouring tiles' pixels from bleeding in at the edges.
    const img = ts.texture.image as { width: number; height: number };
    const eu = 0.01 / img.width;
    const ev = 0.01 / img.height;
    for (const ck of rebuilt) {
      const cells = byChunk.get(ck)!;
      const old = this.chunks.get(ck);
      if (old) {
        old.geometry.dispose();
        this.chunkGroup.remove(old);
        this.chunks.delete(ck);
      }
      if (!cells.length) continue;
      const pos = new Float32Array(cells.length * 12);
      const uv = new Float32Array(cells.length * 8);
      const idx = new Uint32Array(cells.length * 6);
      cells.forEach(([x, y, tile], i) => {
        const x0 = x * tw;
        const y0 = y * th;
        const x1 = x0 + tw;
        const y1 = y0 + th;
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
      this.chunks.set(ck, mesh);
      this.chunkGroup.add(mesh);
    }
    return rebuilt;
  }

  /** The batcher sets this so tilemaps and sprites draw in the right order. */
  /** The sprite batcher calls this before drawing. */
  prepareDraw(): void {
    this.updateMeshes();
  }

  setRenderOrder(order: number): void {
    for (const m of this.chunks.values()) m.renderOrder = order;
  }
}
