/**
 * The machine parts, like Create's: sources make rotation, shafts and cogs carry it, machines use it.
 * Each part sits in one 1 m block cell and faces one of six ways. Change these numbers, or add your own parts.
 *
 * - rpm / capacity: a source's speed and how much stress (SU) it can carry.
 * - impact: a machine uses impact × RPM stress units.
 * - station: the Recipes station a processing machine makes (mill, press).
 */
export type Facing = "x+" | "x-" | "y+" | "y-" | "z+" | "z-";
export type Role = "source" | "shaft" | "cog" | "machine" | "belt" | "storage";
export type PartDef = {
  name: string;
  role: Role;
  rpm?: number;
  capacity?: number;
  impact?: number;
  station?: string;
  /** Seconds of work per item (or per voxel for a drill) at 32 RPM; faster spins work faster. */
  work?: number;
  color: string;
};

export const PARTS: Record<string, PartDef> = {
  crank: { name: "Hand crank", role: "source", rpm: 32, capacity: 256, color: "#b88a55" },
  water_wheel: { name: "Water wheel", role: "source", rpm: 16, capacity: 512, color: "#a07a4a" },
  engine: { name: "Engine", role: "source", rpm: 64, capacity: 4096, color: "#5b5f66" },
  shaft: { name: "Shaft", role: "shaft", color: "#9a9ca3" },
  cog: { name: "Cog", role: "cog", color: "#b88a55" },
  drill: { name: "Drill", role: "machine", impact: 4, work: 0.15, color: "#8a8c90" },
  mill: { name: "Mill", role: "machine", impact: 4, station: "mill", work: 2, color: "#9b8f80" },
  press: { name: "Press", role: "machine", impact: 8, station: "press", work: 1.5, color: "#6e7178" },
  belt: { name: "Belt", role: "belt", impact: 1, color: "#3a3b40" },
  chest: { name: "Chest", role: "storage", color: "#8a6a40" },
};

export type V3 = { x: number; y: number; z: number };
export const DIRS: Record<Facing, V3> = {
  "x+": { x: 1, y: 0, z: 0 }, "x-": { x: -1, y: 0, z: 0 },
  "y+": { x: 0, y: 1, z: 0 }, "y-": { x: 0, y: -1, z: 0 },
  "z+": { x: 0, y: 0, z: 1 }, "z-": { x: 0, y: 0, z: -1 },
};
export const axisOf = (f: Facing) => f[0] as "x" | "y" | "z";
/** +1 when the part faces along its axis, -1 against it. */
export const axisSign = (f: Facing) => (f[1] === "+" ? 1 : -1);
export const add = (a: V3, b: V3, k = 1): V3 => ({ x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k });
export const keyOf = (c: V3) => `${c.x},${c.y},${c.z}`;
const unit = (axis: "x" | "y" | "z", s: number): V3 => ({ x: axis === "x" ? s : 0, y: axis === "y" ? s : 0, z: axis === "z" ? s : 0 });

/** How a part connects: a cell next to it, the kind of contact, and whether rotation flips across it. */
export type Port = { cell: V3; kind: "axle" | "mesh" | "belt"; flip: boolean };

export function ports(kind: string, cell: V3, facing: Facing): Port[] {
  const def = PARTS[kind];
  if (!def) return [];
  const axis = axisOf(facing), d = DIRS[facing];
  const axle = (c: V3): Port => ({ cell: c, kind: "axle", flip: false });
  switch (def.role) {
    case "shaft":
      return [axle(add(cell, unit(axis, 1))), axle(add(cell, unit(axis, -1)))];
    case "cog": {
      const out = [axle(add(cell, unit(axis, 1))), axle(add(cell, unit(axis, -1)))];
      for (const o of ["x", "y", "z"] as const) if (o !== axis) for (const s of [1, -1]) out.push({ cell: add(cell, unit(o, s)), kind: "mesh", flip: true });
      return out;
    }
    case "source":
      // A water wheel's axle goes right through it; a crank or engine drives the cell it faces.
      return kind === "water_wheel" ? [axle(add(cell, unit(axis, 1))), axle(add(cell, unit(axis, -1)))] : [axle(add(cell, d))];
    case "machine":
      return [axle(add(cell, d, -1))]; // driven from behind
    case "belt": {
      const side = axis === "x" ? "z" : "x";
      return [
        { cell: add(cell, d), kind: "belt", flip: false },
        { cell: add(cell, d, -1), kind: "belt", flip: false },
        axle(add(cell, unit(side, 1))),
        axle(add(cell, unit(side, -1))),
      ];
    }
  }
  return [];
}
