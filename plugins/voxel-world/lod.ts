/**
 * The far land: past the chunks drawn in full, the land is drawn as one simple surface (a few metres per square)
 * out to the far distance, so mountains, coasts and forests show on the horizon instead of an empty edge.
 * It comes from the generator alone (the shape the world will have), so it costs very little.
 */
import * as THREE from "three";
import { VOXEL } from "./grid";
import { BIOMES, SEA } from "./worldgen";

/** How tall the trees stand in each wooded biome (metres), so forests read as forests from afar. */
const CANOPY: Record<number, number> = {
  [BIOMES.forest]: 6,
  [BIOMES.birch_forest]: 6,
  [BIOMES.dark_forest]: 7,
  [BIOMES.taiga]: 8,
  [BIOMES.jungle]: 10,
};

type Gen = { columnAt(x: number, z: number): { top: number; biome: number } };

/** The colour of the ground seen from afar, by biome (forests darker for their trees). */
function farColor(biome: number, topM: number, colors: string[], mat: Record<string, number>): THREE.Color {
  const c = (name: string) => new THREE.Color(colors[mat[name]] ?? "#7a9a5a");
  switch (biome) {
    case BIOMES.ocean:
    case BIOMES.river:
      return c("water");
    case BIOMES.beach:
    case BIOMES.desert:
      return c("sand");
    case BIOMES.snowy_plains:
    case BIOMES.snowy_peaks:
      return c("snow");
    case BIOMES.mountains:
      return topM > SEA + 40 ? c("snow") : topM > SEA + 26 ? c("stone") : c("grass");
    case BIOMES.forest:
    case BIOMES.birch_forest:
    case BIOMES.taiga:
    case BIOMES.jungle:
      return c("leaves").multiplyScalar(0.8);
    case BIOMES.dark_forest:
      return c("leaves").multiplyScalar(0.6);
    case BIOMES.swamp:
      return c("grass").multiplyScalar(0.75);
    case BIOMES.savanna:
      return c("grass").lerp(c("sand"), 0.35);
    default:
      return c("grass");
  }
}

/**
 * The far land around `centre` (metres), from `inner` (half the side of the square drawn in full, which is left
 * out) to `outer` metres, in squares of `cell` metres. Water lies flat at sea level.
 */
export function farLand(gen: Gen, centre: { x: number; z: number }, inner: number, outer: number, cell: number, colors: string[], mat: Record<string, number>): THREE.BufferGeometry {
  const n = Math.ceil((outer * 2) / cell);
  const x0 = Math.floor((centre.x - outer) / cell) * cell, z0 = Math.floor((centre.z - outer) / cell) * cell;
  // heights and colours at the corners
  const H = new Float32Array((n + 1) * (n + 1));
  const C = new Float32Array((n + 1) * (n + 1) * 3);
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const x = x0 + i * cell, z = z0 + j * cell;
      const col = gen.columnAt(Math.floor(x / VOXEL), Math.floor(z / VOXEL));
      const top = (col.top + 1) * VOXEL;
      const water = top < SEA;
      // forests are seen from afar as their treetops
      // (the treetops rise in over the first 40 m, so they don't stand like a shelf right behind the real trees)
      const fade = Math.min(1, Math.max(0, (Math.max(Math.abs(x - centre.x), Math.abs(z - centre.z)) - inner) / 40));
      H[j * (n + 1) + i] = water ? SEA - 0.1 : top + (CANOPY[col.biome] ?? 0) * fade;
      const k = farColor(water ? BIOMES.ocean : col.biome, top, colors, mat);
      // a little shading by height, so hills read from afar
      const s = water ? 0.9 : 0.7 + Math.min(0.2, (top - SEA) / 160);
      C.set([k.r * s, k.g * s, k.b * s], (j * (n + 1) + i) * 3);
    }
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const minX = centre.x - inner, maxX = centre.x + inner, minZ = centre.z - inner, maxZ = centre.z + inner;
  const vert = (i: number, j: number) => {
    const k = j * (n + 1) + i;
    pos.push(x0 + i * cell, H[k], z0 + j * cell);
    col.push(C[k * 3], C[k * 3 + 1], C[k * 3 + 2]);
    return pos.length / 3 - 1;
  };
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const ax = x0 + i * cell, az = z0 + j * cell;
      // inside the full-detail square: leave it out
      if (ax >= minX && ax + cell <= maxX && az >= minZ && az + cell <= maxZ) continue;
      const dx = ax + cell / 2 - centre.x, dz = az + cell / 2 - centre.z;
      if (dx * dx + dz * dz > outer * outer) continue;
      const a = vert(i, j), b = vert(i + 1, j), c = vert(i + 1, j + 1), d = vert(i, j + 1);
      idx.push(a, d, b, b, d, c);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
