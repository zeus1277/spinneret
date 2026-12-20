/**
 * Wave function collapse ("simple tiled" model): fill a grid with tiles so that every pair of neighbours is
 * allowed by the rules. The rules come from tiles with labelled edges (neighbouring edges must match), or are
 * learned from a small example grid. Each cell starts as "any tile"; the cell with the fewest choices left is
 * decided first (at random, weighted), and its neighbours lose the choices that can't sit next to it. A dead
 * end starts again, up to `tries` times.
 */
import { Rng } from "./Rng";

/** 0 up, 1 right, 2 down, 3 left. */
const DX = [0, 1, 0, -1];
const DY = [-1, 0, 1, 0];
const OPP = [2, 3, 0, 1];

export type WfcRules = {
  /** The tile ids, in a fixed order. */
  tiles: number[];
  /** How often each tile should appear (same order as tiles). */
  weights: number[];
  /** allowed[d][i]: indices of tiles that may sit on side d of tile i. */
  allowed: number[][][];
};

export type WfcTile = { id: number; up: string; right: string; down: string; left: string; weight?: number };

function emptyRules(ids: number[], weights: number[]): WfcRules {
  return { tiles: ids, weights, allowed: [0, 1, 2, 3].map(() => ids.map(() => [])) };
}

/** Rules from tiles with labelled edges: two tiles can be neighbours when the edges that touch have the same label. */
export function wfcRulesFromSockets(tiles: WfcTile[]): WfcRules {
  const rules = emptyRules(
    tiles.map((t) => t.id),
    tiles.map((t) => (t.weight && t.weight > 0 ? t.weight : 1)),
  );
  const side = (t: WfcTile, d: number) => [t.up, t.right, t.down, t.left][d];
  tiles.forEach((a, i) =>
    tiles.forEach((b, j) => {
      for (let d = 0; d < 4; d++) if (side(a, d) === side(b, OPP[d])) rules.allowed[d][i].push(j);
    }),
  );
  return rules;
}

/** Rules learned from an example grid (rows of tile ids; -1 = skip): what sat next to what, and how often. */
export function wfcRulesFromExample(grid: number[][]): WfcRules {
  const ids: number[] = [];
  const count = new Map<number, number>();
  for (const row of grid)
    for (const t of row) {
      if (t < 0) continue;
      if (!count.has(t)) ids.push(t);
      count.set(t, (count.get(t) ?? 0) + 1);
    }
  const index = new Map(ids.map((t, i) => [t, i]));
  const rules = emptyRules(ids, ids.map((t) => count.get(t)!));
  const seen = new Set<string>();
  for (let y = 0; y < grid.length; y++)
    for (let x = 0; x < grid[y].length; x++) {
      const a = grid[y][x];
      if (a < 0) continue;
      for (let d = 0; d < 4; d++) {
        const b = grid[y + DY[d]]?.[x + DX[d]];
        if (b === undefined || b < 0) continue;
        const i = index.get(a)!, j = index.get(b)!;
        if (seen.has(`${d}:${i}:${j}`)) continue;
        seen.add(`${d}:${i}:${j}`);
        rules.allowed[d][i].push(j);
      }
    }
  return rules;
}

export type WfcOptions = {
  width: number;
  height: number;
  rules: WfcRules;
  seed?: number | string;
  /** How many fresh starts after a dead end (default 10). */
  tries?: number;
  /** Cells decided in advance (an entrance, the coast). */
  fixed?: { x: number; y: number; tile: number }[];
};

/** Fill a width × height grid. Rows of tile ids, or null when every try hit a dead end. */
export function solveWfc(opts: WfcOptions): number[][] | null {
  const { width: W, height: H, rules } = opts;
  const T = rules.tiles.length;
  if (W <= 0 || H <= 0 || T === 0) return null;
  const rng = new Rng(opts.seed ?? 0);
  const tries = Math.max(1, Math.floor(opts.tries ?? 10));
  const index = new Map(rules.tiles.map((t, i) => [t, i]));
  // For fast "may j sit on side d of i": allowedSet[d][i][j]
  const allowedSet = rules.allowed.map((perTile) =>
    perTile.map((list) => {
      const s = new Uint8Array(T);
      for (const j of list) s[j] = 1;
      return s;
    }),
  );

  for (let attempt = 0; attempt < tries; attempt++) {
    const out = attemptOnce();
    if (out) return out;
  }
  return null;

  function attemptOnce(): number[][] | null {
    const N = W * H;
    const possible = new Uint8Array(N * T).fill(1);
    const left = new Int32Array(N).fill(T);
    const stack: number[] = [];

    const ban = (cell: number, t: number): boolean => {
      if (!possible[cell * T + t]) return true;
      possible[cell * T + t] = 0;
      left[cell]--;
      stack.push(cell);
      return left[cell] > 0;
    };
    const propagate = (): boolean => {
      while (stack.length) {
        const cell = stack.pop()!;
        const x = cell % W, y = (cell - x) / W;
        for (let d = 0; d < 4; d++) {
          const nx = x + DX[d], ny = y + DY[d];
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const n = ny * W + nx;
          for (let tn = 0; tn < T; tn++) {
            if (!possible[n * T + tn]) continue;
            // Can anything still possible here sit next to tn?
            let ok = false;
            for (let t = 0; t < T && !ok; t++) if (possible[cell * T + t] && allowedSet[d][t][tn]) ok = true;
            if (!ok && !ban(n, tn)) return false;
          }
        }
      }
      return true;
    };
    const collapse = (cell: number, keep: number): boolean => {
      for (let t = 0; t < T; t++) if (t !== keep && possible[cell * T + t] && !ban(cell, t)) return false;
      return propagate();
    };

    for (const f of opts.fixed ?? []) {
      const t = index.get(f.tile);
      if (t === undefined || f.x < 0 || f.y < 0 || f.x >= W || f.y >= H) return null;
      const cell = f.y * W + f.x;
      if (!possible[cell * T + t] || !collapse(cell, t)) return null;
    }

    for (;;) {
      // The undecided cell with the least uncertainty (weighted entropy), ties broken at random.
      let best = -1, bestScore = Infinity;
      for (let c = 0; c < N; c++) {
        if (left[c] <= 1) continue;
        let sum = 0, sumLog = 0;
        for (let t = 0; t < T; t++)
          if (possible[c * T + t]) {
            const w = rules.weights[t];
            sum += w;
            sumLog += w * Math.log(w);
          }
        const score = Math.log(sum) - sumLog / sum + rng.next() * 1e-6;
        if (score < bestScore) {
          bestScore = score;
          best = c;
        }
      }
      if (best < 0) break; // everything decided
      let total = 0;
      for (let t = 0; t < T; t++) if (possible[best * T + t]) total += rules.weights[t];
      let r = rng.next() * total, pick = -1;
      for (let t = 0; t < T; t++)
        if (possible[best * T + t]) {
          pick = t;
          r -= rules.weights[t];
          if (r <= 0) break;
        }
      if (!collapse(best, pick)) return null;
    }

    const rows: number[][] = [];
    for (let y = 0; y < H; y++) {
      const row: number[] = [];
      for (let x = 0; x < W; x++) {
        const c = y * W + x;
        let t = 0;
        while (!possible[c * T + t]) t++;
        row.push(rules.tiles[t]);
      }
      rows.push(row);
    }
    return rows;
  }
}
