import type { TileSetData } from "@engine/runtime";

/** Small, testable edits on a .tileset.json. They change `ts` in place. */

export function newTileSet(texture: string, tileW: number, tileH: number): TileSetData {
  return { texture, tileSize: [tileW, tileH], tiles: {}, terrains: [] };
}

/** The usual 16-tile terrain layout: a 4×4 block whose tile for mask m sits at column m%4, row m/4. */
export function blockTerrain(startIndex: number, columns: number): Record<string, number> {
  const out: Record<string, number> = {};
  for (let m = 0; m < 16; m++) out[String(m)] = startIndex + (m % 4) + Math.floor(m / 4) * columns;
  return out;
}

export function toggleSolid(ts: TileSetData, index: number): void {
  const k = String(index);
  if (ts.tiles[k]?.solid) delete ts.tiles[k];
  else ts.tiles[k] = { ...ts.tiles[k], solid: true };
}

/** One-way: only blocks from above (jump-through platforms). Turning it on also makes the tile solid. */
export function toggleOneWay(ts: TileSetData, index: number): void {
  const k = String(index);
  const t = ts.tiles[k] ?? {};
  if (t.oneWay) {
    const { oneWay: _, ...rest } = t;
    ts.tiles[k] = rest;
  } else ts.tiles[k] = { ...t, solid: true, oneWay: true };
}

const TERRAIN_COLORS = ["#5fb045", "#c49a62", "#4fa3e8", "#db5a5a", "#a76fe0", "#f5b971"];

export function addTerrain(ts: TileSetData, name: string): number {
  ts.terrains.push({ name, color: TERRAIN_COLORS[ts.terrains.length % TERRAIN_COLORS.length], tiles: {} });
  return ts.terrains.length - 1;
}

export function removeTerrain(ts: TileSetData, index: number): void {
  ts.terrains.splice(index, 1);
}

/** Which sides (N=1, E=2, S=4, W=8) a tile connects on in a terrain, or null if it isn't part of it. */
export function tileMask(ts: TileSetData, terrain: number, index: number): number | null {
  const entry = Object.entries(ts.terrains[terrain]?.tiles ?? {}).find(([, t]) => t === index);
  return entry ? Number(entry[0]) : null;
}

/** Make `index` the tile for `mask` in a terrain (or take it out with null). */
export function setTileMask(ts: TileSetData, terrain: number, index: number, mask: number | null): void {
  const t = ts.terrains[terrain];
  if (!t) return;
  for (const [m, tile] of Object.entries(t.tiles)) if (tile === index) delete t.tiles[m];
  if (mask !== null) t.tiles[String(mask)] = index;
}
