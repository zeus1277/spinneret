/**
 * Loom → Send to game: turn a voxel model into one of the game's own blocks (a 1 m block with an item you place and
 * mine whole) or a blueprint (any size), written into the game's blocks.json. The Voxel World plugin loads that file
 * when the game starts, so what you made shows up in the creative bag.
 *
 * The world's voxels are 0.25 m. A model of smaller voxels is sampled down (each world voxel takes the colour most of
 * it has); bigger voxels fill several world voxels.
 */
import type { VoxelData } from "./voxels";

export const WORLD_VOXEL = 0.25;
export type GameBlock = { id: string; name: string; kind: "block" | "blueprint"; size: [number, number, number]; cells: number[]; palette: string[]; tool?: string; tier?: number; warning?: string };
export type SendOptions = { name: string; kind: "block" | "blueprint"; tool?: string; tier?: number };

/** A name turned into an id: "Stone Brick" → "stone_brick". */
export function gameId(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}

export function toGameBlock(v: VoxelData, o: SendOptions): GameBlock {
  const name = o.name.trim();
  if (!name || !gameId(name)) throw new Error("Give it a name first.");
  const keys = Object.keys(v.cells);
  if (!keys.length) throw new Error("The model is empty: add some voxels first.");
  const pts = keys.map((k) => k.split(",").map(Number) as [number, number, number]);
  const lo = [0, 1, 2].map((i) => Math.min(...pts.map((p) => p[i])));
  const hi = [0, 1, 2].map((i) => Math.max(...pts.map((p) => p[i])) + 1);
  const ext = [0, 1, 2].map((i) => (hi[i] - lo[i]) * v.size); // metres
  let size = ext.map((m) => Math.max(1, Math.ceil(m / WORLD_VOXEL - 1e-6))) as [number, number, number];
  let warning: string | undefined;
  // where the model's lowest corner sits in the output (metres): blocks sit at the bottom, in the middle
  let offset = [0, 0, 0];
  if (o.kind === "block") {
    if (size.some((n) => n > 4)) warning = "It's bigger than 1 m, so only the bottom middle 1 m of it went in. Make it as a blueprint to keep all of it.";
    offset = [0, 1, 2].map((i) => (i === 1 ? 0 : (1 - ext[i]) / 2));
    size = [4, 4, 4];
  }
  const k = Math.max(1, Math.round(WORLD_VOXEL / v.size)); // samples per world voxel, per side
  const colours: number[] = []; // Loom palette index → output index (1-based)
  const cells: number[] = [];
  for (let y = 0; y < size[1]; y++)
    for (let z = 0; z < size[2]; z++)
      for (let x = 0; x < size[0]; x++) {
        const hits = new Map<number, number>();
        let total = 0;
        for (let a = 0; a < k; a++)
          for (let b = 0; b < k; b++)
            for (let c = 0; c < k; c++) {
              // a sample point inside this world voxel, in metres from the model's lowest corner
              const m = [(x + (a + 0.5) / k) * WORLD_VOXEL - offset[0], (y + (b + 0.5) / k) * WORLD_VOXEL - offset[1], (z + (c + 0.5) / k) * WORLD_VOXEL - offset[2]];
              const cell = m.map((q, i) => Math.floor(q / v.size + 1e-9) + lo[i]);
              const col = v.cells[cell.join(",")];
              if (col) hits.set(col, (hits.get(col) ?? 0) + 1), total++;
            }
        // filled if at least a quarter of it is model (so thin panels survive); its colour is the most used one
        if (total * 4 < k * k * k || !total) {
          cells.push(0);
          continue;
        }
        const best = [...hits.entries()].sort((p, q) => q[1] - p[1] || p[0] - q[0])[0][0];
        if (!colours.includes(best)) colours.push(best);
        cells.push(colours.indexOf(best) + 1);
      }
  if (!cells.some((c) => c)) throw new Error("The model is too small to show at the world's voxel size (0.25 m).");
  return {
    id: gameId(name),
    name,
    kind: o.kind,
    size,
    cells,
    palette: colours.map((c) => v.palette[c] ?? "#999999"),
    ...(o.tool ? { tool: o.tool } : {}),
    ...(o.tier !== undefined ? { tier: o.tier } : {}),
    ...(warning ? { warning } : {}),
  };
}

/** blocks.json with this block added (or replacing the one with the same id). `text` is the file now, or null. */
export function addToBlocksFile(text: string | null, block: GameBlock): string {
  let data: { version: number; blocks: GameBlock[]; [other: string]: unknown } = { version: 1, blocks: [] };
  if (text && text.trim()) {
    try {
      data = JSON.parse(text);
      if (!Array.isArray(data.blocks)) throw new Error();
    } catch {
      throw new Error("The game's blocks.json isn't readable, so nothing was changed. Fix or delete it, then try again.");
    }
  }
  const { warning: _w, ...clean } = block;
  void _w;
  const i = data.blocks.findIndex((b) => b.id === block.id);
  if (i >= 0) data.blocks[i] = clean;
  else data.blocks.push(clean);
  // one block per line, so the file stays readable and easy to compare; the file's other parts (materials, ores…)
  // are kept as they are
  const { version: _v, blocks: _b, ...rest } = data;
  void _v;
  void _b;
  const others = Object.entries(rest).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v, null, 1)}`);
  return `{"version": 1, ${others.map((o) => o + ",\n").join("")}"blocks": [\n${data.blocks.map((b) => "  " + JSON.stringify(b)).join(",\n")}\n]}\n`;
}
