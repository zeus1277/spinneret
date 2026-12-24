import { describe, expect, it } from "vitest";
import { workerMain, type JobDone } from "./chunkJobs";
import { CHUNK, VoxelGrid, emptyExtras, standardGenerator } from "./grid";
import { makePalette, meshChunk, packMesh } from "./mesher";

describe("background chunk workers", () => {
  it("make the same voxels and triangles as the main thread", () => {
    const got: JobDone[] = [];
    const handle = workerMain((msg) => got.push(msg as JobDone));
    const world = { standard: true, seed: "jobs", height: 12 * CHUNK, extras: emptyExtras() };
    const palette = makePalette();
    handle({ type: "world", world, version: 3 });
    handle({ type: "palette", palette, version: 3 });
    handle({ type: "make", keys: ["0,2,0", "1,3,-1"], version: 3 });
    handle({ type: "make", keys: ["5,5,5"], version: 2 }); // an old request: ignored
    expect(got.map((g) => g.key)).toEqual(["0,2,0", "1,3,-1"]);
    const main = new VoxelGrid({ generator: standardGenerator("jobs", 12 * CHUNK, emptyExtras()), height: 12 * CHUNK });
    for (const g of got) {
      const [cx, cy, cz] = g.key.split(",").map(Number);
      expect(g.version).toBe(3);
      expect(g.voxels).toEqual(main.chunk(cx, cy, cz));
      expect(g.mesh).toEqual(packMesh(meshChunk(main, cx, cy, cz, palette)));
    }
  });
});

import { ChunkJobs } from "./chunkJobs";

describe("when workers can't run", () => {
  it("a pool whose workers all failed or never answered says it's dead (so the world loads on the main thread)", () => {
    const g = globalThis as unknown as { Worker?: unknown; window?: unknown };
    const hadWorker = g.Worker, hadWindow = g.window;
    const made: { onerror?: (e: unknown) => void; postMessage(): void; terminate(): void }[] = [];
    g.Worker = class {
      onerror?: (e: unknown) => void;
      onmessage?: unknown;
      constructor() {
        made.push(this as never);
      }
      postMessage() {}
      terminate() {}
    };
    try {
      const jobs = new ChunkJobs(2);
      expect(jobs.size).toBe(2);
      expect(jobs.dead).toBe(false);
      made[0].onerror?.({ message: "boom" });
      expect(jobs.dead).toBe(false); // one left
      // the other is given work and never answers: after 10 s it counts as dead too
      jobs.request("0,0,0");
      const now = Date.now;
      Date.now = () => now() + 11000;
      try {
        expect(jobs.dead).toBe(true);
      } finally {
        Date.now = now;
      }
    } finally {
      g.Worker = hadWorker;
      g.window = hadWindow;
    }
  });
});
