import { describe, it, expect } from "vitest";
import { solveWfc, wfcRulesFromSockets, wfcRulesFromExample, TileMapLayer } from "../src/index";

const DIRS: [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0]];

/** Every pair of neighbours in the result is allowed by the example. */
function followsExample(out: number[][], example: number[][]) {
  const ok = new Set<string>();
  for (let y = 0; y < example.length; y++)
    for (let x = 0; x < example[y].length; x++)
      DIRS.forEach(([dx, dy], d) => {
        const n = example[y + dy]?.[x + dx];
        if (n !== undefined) ok.add(`${example[y][x]}>${d}>${n}`);
      });
  for (let y = 0; y < out.length; y++)
    for (let x = 0; x < out[y].length; x++)
      DIRS.forEach(([dx, dy], d) => {
        const n = out[y + dy]?.[x + dx];
        if (n !== undefined && !ok.has(`${out[y][x]}>${d}>${n}`)) throw new Error(`${out[y][x]} next to ${n} at ${x},${y}`);
      });
}

describe("wave function collapse", () => {
  // 0 water, 1 sand, 2 grass: water never touches grass directly.
  const example = [
    [0, 0, 1, 2, 2],
    [0, 0, 1, 2, 2],
    [0, 1, 1, 1, 2],
    [1, 1, 2, 2, 2],
  ];

  it("learns from a small example and fills a bigger area that follows it", () => {
    const rules = wfcRulesFromExample(example);
    const out = solveWfc({ width: 20, height: 12, rules, seed: 5 })!;
    expect(out).toHaveLength(12);
    expect(out[0]).toHaveLength(20);
    followsExample(out, example);
    expect(new Set(out.flat()).size).toBeGreaterThan(1);
  });

  it("the same seed gives the same result", () => {
    const rules = wfcRulesFromExample(example);
    expect(solveWfc({ width: 15, height: 10, rules, seed: "x" })).toEqual(solveWfc({ width: 15, height: 10, rules, seed: "x" }));
  });

  it("tiles with edge labels: neighbours must have matching edges", () => {
    // A road (r) and grass (g) set: straight roads and plain grass.
    const rules = wfcRulesFromSockets([
      { id: 10, up: "g", right: "g", down: "g", left: "g", weight: 4 },
      { id: 11, up: "g", right: "r", down: "g", left: "r" }, // road left-right
      { id: 12, up: "r", right: "g", down: "r", left: "g" }, // road up-down
    ]);
    const out = solveWfc({ width: 12, height: 12, rules, seed: 2 })!;
    for (let y = 0; y < 12; y++)
      for (let x = 0; x < 11; x++) {
        const a = out[y][x], b = out[y][x + 1];
        const right = a === 11 ? "r" : "g", left = b === 11 ? "r" : "g";
        expect(right).toBe(left);
      }
  });

  it("fixed cells stay as given", () => {
    const rules = wfcRulesFromExample(example);
    const out = solveWfc({ width: 10, height: 8, rules, seed: 1, fixed: [{ x: 0, y: 0, tile: 0 }, { x: 9, y: 7, tile: 2 }] })!;
    expect(out[0][0]).toBe(0);
    expect(out[7][9]).toBe(2);
    followsExample(out, example);
  });

  it("an impossible set of rules gives None after its tries, not a hang", () => {
    // 0 and 1 may only sit next to each other, but the fixed cells force 0 beside 0.
    const rules = wfcRulesFromExample([[0, 1], [1, 0]]);
    expect(solveWfc({ width: 3, height: 1, rules, seed: 1, tries: 3, fixed: [{ x: 0, y: 0, tile: 0 }, { x: 1, y: 0, tile: 0 }] })).toBeNull();
  });

  it("a TileMapLayer can paint a grid and read one back (-1 = empty)", () => {
    const layer = new TileMapLayer();
    layer.paintGrid([[1, 2], [-1, 3]], { x: 5, y: 6 });
    expect(layer.getCell(5, 6)).toBe(1);
    expect(layer.getCell(6, 7)).toBe(3);
    expect(layer.getCell(5, 7)).toBe(-1);
    expect(layer.readGrid(5, 6, 2, 2)).toEqual([[1, 2], [-1, 3]]);
  });
});
