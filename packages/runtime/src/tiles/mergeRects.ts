export type CellRect = { x: number; y: number; w: number; h: number };

/**
 * Cover a set of grid cells with as few rectangles as practical (greedy: horizontal runs,
 * then stack identical runs downward). Fewer, bigger collision boxes also mean characters
 * don't catch on the seams between tiles.
 */
export function mergeRects(cells: [number, number][]): CellRect[] {
  const rows = new Map<number, number[]>();
  for (const [x, y] of cells) {
    const r = rows.get(y);
    if (r) r.push(x);
    else rows.set(y, [x]);
  }
  // Horizontal runs per row.
  const runs = new Map<number, { x: number; w: number }[]>();
  for (const [y, xs] of rows) {
    xs.sort((a, b) => a - b);
    const out: { x: number; w: number }[] = [];
    for (const x of xs) {
      const last = out[out.length - 1];
      if (last && x === last.x + last.w) last.w++;
      else if (!last || x >= last.x + last.w) out.push({ x, w: 1 });
    }
    runs.set(y, out);
  }
  // Grow each run downward while the row below has the exact same run.
  const rects: CellRect[] = [];
  const used = new Set<string>();
  for (const y of [...runs.keys()].sort((a, b) => a - b)) {
    for (const run of runs.get(y)!) {
      const id = `${y}:${run.x}:${run.w}`;
      if (used.has(id)) continue;
      let h = 1;
      while (runs.get(y + h)?.some((r) => r.x === run.x && r.w === run.w)) {
        used.add(`${y + h}:${run.x}:${run.w}`);
        h++;
      }
      rects.push({ x: run.x, y, w: run.w, h });
    }
  }
  return rects;
}
