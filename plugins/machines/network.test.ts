/** Kinetic networks: which parts connect, how fast and which way they turn, and the stress budget. */
import { describe, it, expect } from "vitest";
import { solve, type Placed } from "./network";
import { PARTS, type Facing } from "./parts";

const at = (x: number, y = 0, z = 0) => ({ x, y, z });
function world(list: [string, { x: number; y: number; z: number }, Facing][]) {
  const m = new Map<string, Placed>();
  for (const [kind, cell, facing] of list) m.set(`${cell.x},${cell.y},${cell.z}`, { kind, cell, facing });
  return m;
}
const running = () => true;

describe("parts", () => {
  it("has sources, shafts and cogs, machines and a chest", () => {
    expect(PARTS.crank).toMatchObject({ role: "source", rpm: 32, capacity: 256 });
    expect(PARTS.water_wheel).toMatchObject({ role: "source", rpm: 16, capacity: 512 });
    expect(PARTS.engine).toMatchObject({ role: "source", rpm: 64, capacity: 4096 });
    expect(PARTS.drill).toMatchObject({ role: "machine", impact: 4 });
    expect(PARTS.mill.station).toBe("mill");
    expect(PARTS.press.station).toBe("press");
    expect(PARTS.chest.role).toBe("storage");
  });
});

describe("solve", () => {
  it("a crank turns a line of shafts and a drill; the drill uses impact × RPM of the crank's capacity", () => {
    const parts = world([["crank", at(0), "x+"], ["shaft", at(1), "x+"], ["shaft", at(2), "x-"], ["drill", at(3), "x+"]]);
    const r = solve(parts, running);
    const net = r.netOf("3,0,0")!;
    expect(r.netOf("0,0,0")).toBe(net);
    expect(net.rpm).toBe(32);
    expect(net.used).toBe(4 * 32);
    expect(net.capacity).toBe(256);
    expect(net.overstressed).toBe(false);
    expect(r.spin("1,0,0")).toBe(32);
    expect(r.spin("2,0,0")).toBe(32); // a shaft turns the same way whichever way it was placed
  });

  it("parts only connect the right way: a shaft touching sideways doesn't", () => {
    const parts = world([["crank", at(0), "x+"], ["shaft", at(1), "z+"], ["drill", at(2), "x+"]]);
    const r = solve(parts, running);
    expect(r.spin("1,0,0")).toBe(0);
    expect(r.spin("2,0,0")).toBe(0);
    expect(r.netOf("1,0,0")).not.toBe(r.netOf("0,0,0"));
  });

  it("cogs side by side with the same axis turn each other the other way; other axes don't mesh", () => {
    const parts = world([["crank", at(0, 1, 0), "y-"], ["cog", at(0), "y+"], ["cog", at(1), "y+"], ["cog", at(1, 0, 1), "y+"], ["cog", at(2), "x+"]]);
    const r = solve(parts, running);
    expect(r.spin("0,0,0")).toBe(-r.spin("1,0,0"));
    expect(r.spin("1,0,1")).toBe(-r.spin("1,0,0"));
    expect(Math.abs(r.spin("1,0,0"))).toBe(32);
    expect(r.spin("2,0,0")).toBe(0); // axis x: doesn't mesh with axis-y cogs
  });

  it("too many machines overstress the network and everything on it stops", () => {
    const parts = world([["crank", at(0), "x+"], ["shaft", at(1), "x+"], ["cog", at(2), "x+"], ["cog", at(2, 1, 0), "x+"], ["cog", at(2, 0, 1), "x+"], ["drill", at(3), "x+"], ["drill", at(3, 1, 0), "x+"], ["drill", at(3, 0, 1), "x+"]]);
    const net = solve(parts, running).netOf("0,0,0")!;
    expect(net.used).toBe(3 * 4 * 32);
    expect(net.overstressed).toBe(true);
    expect(net.rpm).toBe(0);
  });

  it("two sources turning against each other jam the network", () => {
    const parts = world([["crank", at(0), "x+"], ["shaft", at(1), "x+"], ["crank", at(2), "x-"]]);
    const net = solve(parts, running).netOf("1,0,0")!;
    expect(net.jammed).toBe(true);
    expect(net.rpm).toBe(0);
    // the same two, one through a pair of cogs (which flips it): they agree
    const ok = world([["crank", at(0), "x+"], ["cog", at(1), "x+"], ["cog", at(1, 1, 0), "x+"], ["crank", at(2, 1, 0), "x-"]]);
    expect(solve(ok, running).netOf("1,0,0")!.jammed).toBe(false);
  });

  it("a source that isn't running gives nothing; the fastest running source sets the speed", () => {
    const parts = world([["crank", at(0), "x+"], ["shaft", at(1), "x+"], ["engine", at(3), "x-"], ["shaft", at(2), "x+"]]);
    expect(solve(parts, () => false).netOf("1,0,0")!.rpm).toBe(0);
    const r = solve(parts, (p) => p.kind === "engine");
    expect(r.netOf("1,0,0")!.rpm).toBe(64);
    expect(r.netOf("1,0,0")!.capacity).toBe(4096);
  });

  it("removing a part splits the network", () => {
    const parts = world([["crank", at(0), "x+"], ["shaft", at(1), "x+"], ["shaft", at(2), "x+"], ["drill", at(3), "x+"]]);
    parts.delete("2,0,0");
    const r = solve(parts, running);
    expect(r.spin("3,0,0")).toBe(0);
    expect(r.spin("1,0,0")).toBe(32);
  });

  it("belts link end to end and take power from a shaft at their side", () => {
    const parts = world([["crank", at(0, 0, -2), "z+"], ["shaft", at(0, 0, -1), "z+"], ["belt", at(0), "x+"], ["belt", at(1), "x+"], ["belt", at(2), "x+"]]);
    const r = solve(parts, running);
    expect(r.spin("2,0,0")).not.toBe(0);
    expect(r.netOf("2,0,0")!.used).toBe(PARTS.belt.impact! * 3 * 32);
  });
});
