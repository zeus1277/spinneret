import { describe, expect, it } from "vitest";
import { ItemModels, Node3D } from "@engine/runtime";
import { VoxelGrid, flatGenerator, MATERIALS, materialId } from "./grid";
import { KIND, makePalette, meshChunk, packMesh } from "./mesher";
import { VoxelWorld } from "./main";

const table = { size: 1 / 16, palette: ["#8a5a2b", "#c89a5a"], cells: {} as Record<string, number> };
for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) table.cells[`${x},12,${z}`] = 2; // the top
for (const [x, z] of [[0, 0], [15, 0], [0, 15], [15, 15]]) for (let y = 0; y < 12; y++) table.cells[`${x},${y},${z}`] = 1; // legs

describe("blocks drawn by models", () => {
  it("the mesher draws no faces for them (their neighbours still do) and lists where they are", () => {
    const g = new VoxelGrid({ generator: flatGenerator(4), height: 64 });
    const id = MATERIALS.planks;
    for (let x = 8; x < 12; x++) for (let y = 4; y < 8; y++) for (let z = 8; z < 12; z++) g.set(x, y, z, id);
    const plain = meshChunk(g, 0, 0, 0, makePalette());
    const pal = makePalette(undefined, { [id]: KIND.model });
    const m = meshChunk(g, 0, 0, 0, pal);
    expect(m.materials.filter((x) => x === id)).toHaveLength(0);
    expect(plain.materials.filter((x) => x === id).length).toBeGreaterThan(0);
    expect(m.modelBlocks).toEqual([8, 4, 8, id]);
    // the ground's top is still drawn right under it (the block doesn't hide what's around it)
    let under = false;
    for (let i = 0; i < m.positions.length; i += 12) {
      const ys = [1, 4, 7, 10].map((k) => m.positions[i + k]);
      const xs = [0, 3, 6, 9].map((k) => m.positions[i + k]);
      if (ys.every((y) => Math.abs(y - 1) < 1e-6) && Math.min(...xs) <= 2 && Math.max(...xs) >= 3) under = true;
    }
    expect(under).toBe(true);
    expect(Array.from(packMesh(m).blocks)).toEqual([8, 4, 8, id]);
  });

  it("the world draws each such block with its model, and its item uses the model too", async () => {
    const root = new Node3D();
    const w = new VoxelWorld();
    w.blocks = "";
    w.viewDistance = 1;
    w.farDistance = 0;
    w.standardWorld = false;
    root.addChild(w);
    (w as unknown as { _engineStart(): void })._engineStart();
    w.defineMaterial({ name: "crafting_table", color: "#b88a55" });
    expect(await w.setBlockModel("crafting_table", table)).toBe(true);
    expect(ItemModels.has("crafting_table")).toBe(true);
    w.placeBlock({ x: 9, y: 41, z: 9 }, "crafting_table");
    (w as unknown as { _engineProcess(d: number): void })._engineProcess(0.016);
    const chunk = w.object3d.children.find((c) => c.name === "chunk 0,1,0")!;
    const models = chunk.children.filter((c) => c.name === "models crafting_table");
    expect(models).toHaveLength(1);
    expect((models[0] as unknown as { count: number }).count).toBe(1);
    expect(w.get({ x: 9, y: 41, z: 9 })).toBe("crafting_table"); // still a block in the world
    void materialId;
  });
});
