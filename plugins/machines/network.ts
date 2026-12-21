/**
 * Kinetic networks: which parts connect, how fast and which way each turns, and whether the network can carry
 * the stress its machines put on it. Pure code: the Machines node calls solve() whenever something changes.
 */
import { PARTS, axisOf, axisSign, keyOf, ports, type Facing, type V3 } from "./parts";

export type Placed = { kind: string; cell: V3; facing: Facing };
export type Network = {
  id: number;
  parts: string[];
  /** Speed (0 when stopped, overstressed or jammed). */
  rpm: number;
  /** Stress the machines use, and what the running sources can carry (SU). */
  used: number;
  capacity: number;
  overstressed: boolean;
  jammed: boolean;
};

export type Solution = {
  networks: Network[];
  netOf(key: string): Network | null;
  /** How fast a part turns around its axis (+ = turning the positive way), 0 when stopped. */
  spin(key: string): number;
};

/** `running(part)` says whether a source makes power now (a crank being turned, a wheel in water, an engine with fuel). */
export function solve(parts: Map<string, Placed>, running: (p: Placed) => boolean, rpmOf: (p: Placed) => number = (p) => PARTS[p.kind]?.rpm ?? 0): Solution {
  // Edges: both parts must offer each other the same kind of contact.
  const edges = new Map<string, { to: string; flip: boolean }[]>();
  for (const [k, p] of parts) {
    const list: { to: string; flip: boolean }[] = [];
    for (const port of ports(p.kind, p.cell, p.facing)) {
      const nk = keyOf(port.cell);
      const q = parts.get(nk);
      if (!q) continue;
      if (port.kind === "mesh" && (q.kind !== "cog" || axisOf(q.facing) !== axisOf(p.facing))) continue;
      const back = ports(q.kind, q.cell, q.facing).find((b) => keyOf(b.cell) === k && b.kind === port.kind);
      if (!back) continue;
      if (port.kind === "belt" && q.facing !== p.facing) continue;
      list.push({ to: nk, flip: port.flip });
    }
    edges.set(k, list);
  }

  const networks: Network[] = [];
  const netOf = new Map<string, Network>();
  const sign = new Map<string, number>();
  const speed = new Map<string, number>();
  for (const start of parts.keys()) {
    if (netOf.has(start)) continue;
    const net: Network = { id: networks.length, parts: [], rpm: 0, used: 0, capacity: 0, overstressed: false, jammed: false };
    networks.push(net);
    const queue = [start];
    sign.set(start, 1);
    netOf.set(start, net);
    while (queue.length) {
      const k = queue.shift()!;
      net.parts.push(k);
      for (const e of edges.get(k) ?? []) {
        const s = sign.get(k)! * (e.flip ? -1 : 1);
        if (!netOf.has(e.to)) {
          netOf.set(e.to, net);
          sign.set(e.to, s);
          queue.push(e.to);
        } else if (sign.get(e.to) !== s) net.jammed = true; // a loop that disagrees with itself
      }
    }
    // Sources: the fastest running one sets the speed; they must all turn the same way.
    let dir = 0, rpm = 0;
    for (const k of net.parts) {
      const p = parts.get(k)!;
      const def = PARTS[p.kind];
      if (def.role !== "source" || !running(p)) continue;
      const d = sign.get(k)! * axisSign(p.facing);
      if (dir && d !== dir) net.jammed = true;
      dir = d;
      rpm = Math.max(rpm, rpmOf(p));
      net.capacity += def.capacity ?? 0;
    }
    for (const k of net.parts) {
      const def = PARTS[parts.get(k)!.kind];
      if (def.role === "machine" || def.role === "belt") net.used += (def.impact ?? 0) * rpm;
    }
    net.overstressed = net.used > net.capacity;
    net.rpm = net.jammed || net.overstressed ? 0 : rpm;
    for (const k of net.parts) speed.set(k, net.rpm * sign.get(k)! * (dir || 1));
  }
  return {
    networks,
    netOf: (k) => netOf.get(k) ?? null,
    spin: (k) => speed.get(k) ?? 0,
  };
}
