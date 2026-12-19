import type * as THREE from "three";
import { loadJSON } from "../resources";
import { loadTexture } from "../textures";

/**
 * A .tileset.json: which image the tiles come from, how big a tile is, which tiles are solid,
 * and terrains for auto-tiling. A terrain maps a 4-bit "which sides connect" mask (N=1, E=2, S=4, W=8)
 * to the tile to use.
 */
export type TileSetData = {
  texture: string;
  tileSize: [number, number];
  tiles: Record<string, { solid?: boolean; oneWay?: boolean }>;
  terrains: { name: string; color: string; tiles: Record<string, number> }[];
};

export type LoadedTileSet = {
  data: TileSetData;
  texture: THREE.Texture;
  columns: number;
  rows: number;
};

export async function loadTileSet(path: string): Promise<LoadedTileSet> {
  const data = await loadJSON<TileSetData>(path);
  data.tiles ??= {};
  data.terrains ??= [];
  const texture = await loadTexture(data.texture);
  const img = texture.image as { width: number; height: number };
  const [tw, th] = data.tileSize;
  return { data, texture, columns: Math.max(1, Math.floor(img.width / tw)), rows: Math.max(1, Math.floor(img.height / th)) };
}

/** Where tile `index` sits in the image (0..1, top-left origin). */
export function tileUV(ts: LoadedTileSet, index: number) {
  const img = ts.texture.image as { width: number; height: number };
  const [tw, th] = ts.data.tileSize;
  const col = index % ts.columns;
  const row = Math.floor(index / ts.columns);
  return { u0: (col * tw) / img.width, v0: (row * th) / img.height, u1: ((col + 1) * tw) / img.width, v1: ((row + 1) * th) / img.height };
}

export const N = 1;
export const E = 2;
export const S = 4;
export const W = 8;
