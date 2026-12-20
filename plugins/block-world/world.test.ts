import { describe, it, expect } from "vitest";
import { BlockData, CHUNK } from "./world";

function world(seed = "test") {
  const w = new BlockData(seed);
  w.defineBlock({ id: "grass", tile: 0, layer: "floor" });
  w.defineBlock({ id: "water", tile: 3, layer: "floor", walkable: false });
  w.defineBlock({ id: "stone_floor", tile: 9, layer: "floor" });
  w.defineBlock({ id: "hole", tile: 10, layer: "floor" });
  w.defineBlock({ id: "ladder", tile: 11, layer: "floor" });
  w.defineBlock({ id: "stone", tile: 4, hardness: 3, drop: "stone" });
  w.defineBlock({ id: "tree", tile: 12, hardness: 2, drop: "wood" });
  w.defineBlock({ id: "torch", tile: 13, hardness: 1, drop: "torch", light: 90 });
  w.generator = (x, y, level) => (level === 0 ? { floor: x === 3 && y === 3 ? "water" : "grass", block: x === 5 && y === 5 ? "tree" : null } : { floor: "stone_floor", block: "stone" });
  return w;
}

describe("Block World data", () => {
  it("cells come from the generator, chunk by chunk, including negative coordinates and chunk edges", () => {
    const w = world();
    expect(w.getFloor(0, 0, 0)).toBe("grass");
    expect(w.getFloor(3, 3, 0)).toBe("water");
    expect(w.getBlock(5, 5, 0)).toBe("tree");
    expect(w.getBlock(-1, -20, 0)).toBeNull();
    expect(w.getBlock(-1, -20, 1)).toBe("stone");
    w.setBlock(CHUNK - 1, 0, 0, "stone");
    w.setBlock(CHUNK, 0, 0, "tree");
    expect([w.getBlock(CHUNK - 1, 0, 0), w.getBlock(CHUNK, 0, 0)]).toEqual(["stone", "tree"]);
    expect(w.chunkKeyOf(CHUNK - 1, 0, 0)).not.toBe(w.chunkKeyOf(CHUNK, 0, 0));
    expect(w.chunkKeyOf(-1, 0, 0)).toBe("-1,0,0");
  });

  it("hit breaks a block after enough hits (its hardness) and gives its drop", () => {
    const w = world();
    expect(w.hit(5, 5, 0)).toBeNull(); // tree: hardness 2
    expect(w.hit(5, 5, 0)).toBe("wood");
    expect(w.getBlock(5, 5, 0)).toBeNull();
    expect(w.hit(5, 5, 0)).toBeNull(); // nothing there
    expect(w.hit(0, 0, 1, 5)).toBe("stone"); // a strong hit breaks stone at once
  });

  it("place puts a block on empty walkable ground only", () => {
    const w = world();
    expect(w.place(1, 1, 0, "torch")).toBe(true);
    expect(w.getBlock(1, 1, 0)).toBe("torch");
    expect(w.place(1, 1, 0, "stone")).toBe(false); // taken
    expect(w.place(3, 3, 0, "stone")).toBe(false); // water
    expect(w.place(2, 2, 0, "nope")).toBe(false); // unknown block
    expect(w.lightsIn(w.chunkKeyOf(1, 1, 0))).toEqual([{ x: 1, y: 1, range: 90 }]);
  });

  it("dig_down opens a hole to the level below, with a ladder and room to stand", () => {
    const w = world();
    expect(w.digDown(0, 0, 0)).toBe(true);
    expect(w.getFloor(0, 0, 0)).toBe("hole");
    expect(w.getBlock(0, 0, 1)).toBeNull();
    expect(w.getFloor(0, 0, 1)).toBe("ladder");
    w.place(6, 6, 0, "stone");
    expect(w.digDown(6, 6, 0)).toBe(false); // a block is in the way
    expect(w.digDown(3, 3, 0)).toBe(false); // water
  });

  it("only changed chunks are saved; loading brings the changes back", () => {
    const w = world();
    w.hit(5, 5, 0, 9);
    w.setBlock(40, 40, 2, "torch"); // underground is solid stone, so set it directly
    w.getBlock(100, 100, 0); // looked at, not changed
    const saved = JSON.parse(JSON.stringify(w.save()));
    expect(Object.keys(saved.chunks).sort()).toEqual(["0,0,0", "2,2,2"]);
    const again = world();
    again.load(saved);
    expect(again.getBlock(5, 5, 0)).toBeNull();
    expect(again.getBlock(40, 40, 2)).toBe("torch");
    expect(again.getBlock(41, 40, 2)).toBe("stone");
  });

  it("forgets chunks that are far away but keeps the changed ones", () => {
    const w = world();
    w.place(1, 1, 0, "torch");
    w.getBlock(200, 200, 0);
    w.unloadExcept(new Set());
    expect(w.loadedChunks()).toEqual(["0,0,0"]);
    expect(w.getBlock(1, 1, 0)).toBe("torch");
  });
});

import { useDefaultBlocks } from "./world";

describe("the default world", () => {
  function standard(seed = "isle") {
    const w = new BlockData(seed);
    useDefaultBlocks(w);
    return w;
  }

  it("has the standard blocks, with drops and hardness", () => {
    const w = standard();
    expect(w.block("stone")).toMatchObject({ layer: "block", drop: "stone" });
    expect(w.block("coal_ore")!.drop).toBe("coal");
    expect(w.block("tree")!.drop).toBe("wood");
    expect(w.block("torch")!.light).toBeGreaterThan(0);
    expect(w.block("water")).toMatchObject({ layer: "floor", walkable: false });
  });

  it("makes a surface of grass, sand and water with trees, and solid rock with caves and ore below; same every time", () => {
    const w = standard(), v = standard();
    const count = (level: number, what: "floor" | "block") => {
      const n = new Map<string | null, number>();
      for (let y = -40; y < 40; y++)
        for (let x = -40; x < 40; x++) {
          const id = what === "floor" ? w.getFloor(x, y, level) : w.getBlock(x, y, level);
          n.set(id, (n.get(id) ?? 0) + 1);
        }
      return n;
    };
    const top = count(0, "floor");
    for (const id of ["grass", "sand", "water"]) expect(top.get(id) ?? 0).toBeGreaterThan(20);
    expect(count(0, "block").get("tree") ?? 0).toBeGreaterThan(20);
    const below = count(2, "block");
    expect(below.get("stone") ?? 0).toBeGreaterThan(2000);
    expect(below.get(null) ?? 0).toBeGreaterThan(100); // caves
    expect((below.get("coal_ore") ?? 0) + (below.get("iron_ore") ?? 0)).toBeGreaterThan(30);
    for (let i = 0; i < 50; i++) expect(v.getBlock(i * 7 - 100, i * 3, 1)).toBe(w.getBlock(i * 7 - 100, i * 3, 1));
  });
});
