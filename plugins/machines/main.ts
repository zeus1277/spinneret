/**
 * Machines: Create-style machines for a Voxel World. Sources (hand crank, water wheel, coal engine) make
 * rotation, shafts and cogs carry it, and machines run on it: a drill digs the metre in front of it, a mill and a
 * press process items, and belts carry items into chests. Every network has a stress budget: too many machines
 * and it stops (overstressed); two sources turning against each other jam it.
 *
 * One Machines node holds all the parts. They sit on the 1 m grid (block cells: voxel cell ÷ 4) and face one of
 * six ways ("x+", "x-", "y+", "y-", "z+", "z-"). The parts and their numbers are in parts.ts, and the network
 * rules are in network.ts. This file is yours once the plugin is in your project.
 */
import * as THREE from "three";
import { Inventory, Items, Node3D, PhysicsWorld, Recipes, Signal, definePlugin, type Node, type PropDef } from "@engine/runtime";
import { DIRS, PARTS, add, axisSign, keyOf, type Facing, type V3 } from "./parts";
import { solve, type Network, type Placed, type Solution } from "./network";

/** What Machines needs from a VoxelWorld (it doesn't import the plugin, so either can change). */
type World = Node & { grid: { get(x: number, y: number, z: number): number }; extract(cell: V3, tier?: number): string };
type Drops = Node & { spawn(item: string, count: number, at: V3, velocity?: V3): void };

const WATER = 16; // Voxel World's water id
const FACINGS: Facing[] = ["x+", "x-", "y+", "y-", "z+", "z-"];
const COAL_SECONDS = 20;
const STACK = 64;

type Part = Placed & {
  group: THREE.Group;
  rotor: THREE.Object3D | null;
  collider: { remove(): void } | null;
  angle: number;
  chest?: Inventory;
  input: { item: string; count: number } | null;
  output: Record<string, number>;
  progress: number;
  fuel: number;
  turnedUntil: number;
  wet: boolean;
  belt: { item: string; t: number; mesh: THREE.Mesh }[];
};

export type Aimed = { cell: V3; kind: string; normal: V3; place: V3; distance: number };

export class Machines extends Node3D {
  static override readonly typeName: string = "Machines";
  static override props: PropDef[] = [
    ...Node3D.props,
    { name: "world", kind: "string" },
    { name: "drops", kind: "string" },
    { name: "inventory", kind: "string" },
    { name: "drillTier", kind: "number" },
  ];

  /** The VoxelWorld the machines stand in (for empty space, drills and water wheels). */
  world = "../World";
  /** An ItemDrops node: items a machine can't put anywhere fall on the ground there. Empty: they wait in the machine. */
  drops = "";
  /** Survival: the player's Inventory. Placing a part uses that item, removing it gives it back. Empty: free. */
  inventory = "";
  /** The hardest ground a drill can dig (Voxel World's tiers: 1 = stone, 2 = iron ore). */
  drillTier = 2;

  /** A part was placed or removed: the cell and the kind. */
  readonly placed = new Signal<[cell: V3, kind: string]>();
  readonly removed = new Signal<[cell: V3, kind: string]>();
  /** A machine made something: the cell, the item and how many. */
  readonly produced = new Signal<[cell: V3, item: string, count: number]>();

  private parts = new Map<string, Part>();
  private solution: Solution = solve(new Map(), () => false);
  private dirty = true;
  private clock = 0;
  private sinceSolve = 0;
  private sinceWater = 99;

  // ---- finding things ----

  private worldNode(): World | null {
    const n = this.world ? this.getNode(this.world) : null;
    return n && typeof (n as World).extract === "function" ? (n as World) : null;
  }
  private dropsNode(): Drops | null {
    const n = this.drops ? this.getNode(this.drops) : null;
    return n && typeof (n as Drops).spawn === "function" ? (n as Drops) : null;
  }
  private bag(): Inventory | null {
    const n = this.inventory ? this.getNode(this.inventory) : null;
    return n instanceof Inventory ? n : null;
  }
  private cellOf(c: V3): V3 {
    return { x: Math.floor(c.x), y: Math.floor(c.y), z: Math.floor(c.z) };
  }

  /** Is the 1 m block at this cell free of voxels (air or water) and of parts? */
  isFree(cell: V3): boolean {
    const c = this.cellOf(cell);
    if (this.parts.has(keyOf(c))) return false;
    const w = this.worldNode();
    if (!w) return true;
    for (let y = 0; y < 4; y++) for (let z = 0; z < 4; z++) for (let x = 0; x < 4; x++) {
      const m = w.grid.get(c.x * 4 + x, c.y * 4 + y, c.z * 4 + z);
      if (m && m !== WATER) return false;
    }
    return true;
  }

  // ---- placing ----

  /** Place a part in a 1 m block cell, facing one way. False if the space is taken (or, in survival, you don't have it). */
  place(kind: string, cell: V3, facing: Facing | string = "x+"): boolean {
    if (!PARTS[kind]) throw new Error(`There's no machine part "${kind}". Parts: ${Object.keys(PARTS).join(", ")}.`);
    if (!FACINGS.includes(facing as Facing)) throw new Error(`"${facing}" isn't a way to face. Use one of ${FACINGS.join(", ")}.`);
    const c = this.cellOf(cell);
    if (!this.isFree(c)) return false;
    const bag = this.bag();
    if (bag) {
      if (bag.count(kind) < 1) return false;
      bag.remove(kind, 1);
    }
    this.add(kind, c, facing as Facing);
    this.placed.emit(c, kind);
    return true;
  }

  private add(kind: string, c: V3, facing: Facing): Part {
    const { group, rotor } = buildModel(kind);
    orient(group, facing);
    group.position.set(c.x + 0.5, c.y + 0.5, c.z + 0.5);
    this.object3d.add(group);
    const p: Part = { kind, cell: c, facing, group, rotor, collider: null, angle: 0, input: null, output: {}, progress: 0, fuel: 0, turnedUntil: -1, wet: false, belt: [] };
    if (PARTS[kind].role === "storage") {
      p.chest = new Inventory();
      p.chest.size = 18;
    }
    p.collider = this.makeCollider(kind, c);
    this.parts.set(keyOf(c), p);
    this.dirty = true;
    this.sinceWater = 99;
    return p;
  }

  private makeCollider(kind: string, c: V3) {
    const role = PARTS[kind].role;
    const s = role === "shaft" ? 0.25 : role === "belt" ? 1 : 0.98;
    const h = role === "belt" ? 0.3 : s;
    const box = new THREE.BoxGeometry(s, h, s).translate(c.x + 0.5, c.y + (role === "belt" ? 0.15 : 0.5), c.z + 0.5);
    return PhysicsWorld.current?.addMeshCollider(this, new Float32Array(box.attributes.position.array), new Uint32Array(box.index!.array)) ?? null;
  }

  /** Remove the part in a cell. Returns its kind ("" if none). In survival it, and anything in it, goes back in the bag. */
  remove(cell: V3): string {
    const k = keyOf(this.cellOf(cell));
    const p = this.parts.get(k);
    if (!p) return "";
    const contents: Record<string, number> = { ...p.output };
    const giveBack = (item: string, n: number) => { if (n > 0) contents[item] = (contents[item] ?? 0) + n; };
    if (p.input) giveBack(p.input.item, p.input.count);
    for (const s of p.chest?.slots ?? []) if (s) giveBack(s.item, s.count);
    for (const b of p.belt) giveBack(b.item, 1);
    const bag = this.bag();
    if (bag) giveBack(p.kind, 1);
    const drops = this.dropsNode();
    for (const [item, n] of Object.entries(contents)) {
      const left = bag ? bag.add(item, n) : n;
      if (left > 0) drops?.spawn(item, left, this.centre(p.cell));
    }
    this.object3d.remove(p.group);
    p.collider?.remove();
    this.parts.delete(k);
    this.dirty = true;
    this.removed.emit(p.cell, p.kind);
    return p.kind;
  }

  /** The part in a cell: { kind, facing }, or None. */
  partAt(cell: V3): { kind: string; facing: Facing } | null {
    const p = this.parts.get(keyOf(this.cellOf(cell)));
    return p ? { kind: p.kind, facing: p.facing } : null;
  }
  /** Every part: kind, cell and facing. */
  list(): Placed[] {
    return [...this.parts.values()].map((p) => ({ kind: p.kind, cell: p.cell, facing: p.facing }));
  }
  /** A chest's Inventory (to put things in or take them out), or None. */
  chest(cell: V3): Inventory | null {
    return this.parts.get(keyOf(this.cellOf(cell)))?.chest ?? null;
  }
  /** The network a part is on: rpm, used and capacity stress, overstressed, jammed. None if there's no part. */
  network(cell: V3): Network | null {
    if (this.dirty) this.resolve();
    return this.solution.netOf(keyOf(this.cellOf(cell)));
  }
  /** What's going on inside a part: its speed, fuel (seconds), input, output waiting, and progress (0–1). */
  info(cell: V3): { kind: string; rpm: number; fuel: number; input: { item: string; count: number } | null; output: Record<string, number>; progress: number } {
    const p = this.parts.get(keyOf(this.cellOf(cell)));
    if (!p) return { kind: "", rpm: 0, fuel: 0, input: null, output: {}, progress: 0 };
    const work = PARTS[p.kind].work ?? 1;
    return { kind: p.kind, rpm: Math.abs(this.solution.spin(keyOf(p.cell))), fuel: p.fuel, input: p.input ? { ...p.input } : null, output: { ...p.output }, progress: Math.min(1, p.progress / work) };
  }
  /** How far a part's rotor has turned (radians), to check it spins. */
  rotorAngle(cell: V3): number {
    return this.parts.get(keyOf(this.cellOf(cell)))?.angle ?? 0;
  }

  // ---- using parts ----

  /** Turn a hand crank (call it every frame while the player holds the button). */
  turn(cell: V3): boolean {
    const p = this.parts.get(keyOf(this.cellOf(cell)));
    if (!p || p.kind !== "crank") return false;
    if (p.turnedUntil < this.clock) this.dirty = true;
    p.turnedUntil = this.clock + 0.25;
    return true;
  }
  /** Feed an engine coal from an inventory. Returns how many went in. */
  fuel(cell: V3, from: Inventory, count = 1): number {
    const p = this.parts.get(keyOf(this.cellOf(cell)));
    if (!p || p.kind !== "engine") return 0;
    const n = Math.min(Math.floor(count), from.count("coal"));
    if (n <= 0) return 0;
    from.remove("coal", n);
    if (p.fuel <= 0) this.dirty = true;
    p.fuel += n * COAL_SECONDS;
    return n;
  }
  /** Put items into a part: a chest, a machine's input, an engine (coal), or the start of a belt. Returns how many it took. */
  insert(cell: V3, item: string, count = 1): number {
    const p = this.parts.get(keyOf(this.cellOf(cell)));
    return p ? this.accept(p, item, Math.floor(count)) : 0;
  }

  private accept(p: Part, item: string, count: number): number {
    if (count <= 0) return 0;
    const def = PARTS[p.kind];
    if (def.role === "storage") return count - p.chest!.add(item, count);
    if (p.kind === "engine") {
      if (item !== "coal") return 0;
      if (p.fuel <= 0) this.dirty = true;
      p.fuel += count * COAL_SECONDS;
      return count;
    }
    if (def.role === "machine" && def.station) {
      if (p.input && p.input.item !== item) return 0;
      if (!Recipes.all().some((r) => r.station === def.station && item in r.inputs)) return 0;
      const n = Math.min(count, STACK - (p.input?.count ?? 0));
      if (n <= 0) return 0;
      p.input = { item, count: (p.input?.count ?? 0) + n };
      return n;
    }
    if (def.role === "belt") {
      if (p.belt.some((b) => b.t < 0.35)) return 0; // one at a time, with a gap
      const mesh = itemCube(item);
      p.group.parent?.add(mesh);
      p.belt.push({ item, t: 0, mesh });
      return 1;
    }
    return 0;
  }

  /** Hand what a machine made to its neighbours: a chest, a belt starting here, or another machine; else the ground. */
  private flush(p: Part) {
    for (const [item, n] of Object.entries(p.output)) {
      let left = n;
      for (const q of this.outputsOf(p)) {
        while (left > 0) {
          const took = this.accept(q, item, left);
          if (!took) break;
          left -= took;
        }
        if (!left) break;
      }
      if (left > 0) {
        const drops = this.dropsNode();
        if (drops) {
          drops.spawn(item, left, this.centre(add(p.cell, DIRS[p.facing])));
          left = 0;
        }
      }
      if (left > 0) p.output[item] = left;
      else delete p.output[item];
    }
  }
  private outputsOf(p: Part): Part[] {
    const out: Part[] = [];
    const back = keyOf(add(p.cell, DIRS[p.facing], -1));
    for (const f of FACINGS) {
      const q = this.parts.get(keyOf(add(p.cell, DIRS[f])));
      if (!q || keyOf(q.cell) === back) continue;
      const role = PARTS[q.kind].role;
      // a drill digs in front: its output goes to the sides
      if (p.kind === "drill" && f === p.facing) continue;
      if (role === "storage") out.push(q);
      else if (role === "belt" && keyOf(add(q.cell, DIRS[q.facing], -1)) === keyOf(p.cell)) out.push(q);
      else if (role === "belt" && f !== p.facing && f[0] !== "y" && q.facing === f) out.push(q);
      else if (role === "machine" && PARTS[q.kind].station && f === p.facing) out.push(q);
    }
    // put chests first, then belts, then machines
    return out.sort((a, b) => rank(a.kind) - rank(b.kind));
  }
  private centre(c: V3): V3 {
    return { x: c.x + 0.5, y: c.y + 0.5, z: c.z + 0.5 };
  }

  // ---- running ----

  private resolve() {
    const placed = new Map<string, Placed>();
    for (const [k, p] of this.parts) placed.set(k, p);
    this.solution = solve(placed, (pl) => this.running(pl as Part));
    this.dirty = false;
    this.sinceSolve = 0;
  }
  private running(p: Part): boolean {
    if (p.kind === "crank") return p.turnedUntil >= this.clock;
    if (p.kind === "engine") return p.fuel > 0;
    if (p.kind === "water_wheel") return p.wet;
    return true;
  }
  /** A water wheel turns with water in its own metre or the one below. */
  private checkWater() {
    const w = this.worldNode();
    for (const p of this.parts.values()) {
      if (p.kind !== "water_wheel") continue;
      let water = 0;
      if (w) for (const dy of [0, -1]) for (let y = 0; y < 4; y++) for (let z = 0; z < 4; z++) for (let x = 0; x < 4; x++)
        if (w.grid.get(p.cell.x * 4 + x, (p.cell.y + dy) * 4 + y, p.cell.z * 4 + z) === WATER) water++;
      const wet = water >= 16;
      if (wet !== p.wet) this.dirty = true;
      p.wet = wet;
    }
    this.sinceWater = 0;
  }

  override _engineProcess(delta: number): void {
    this.clock += delta;
    this.sinceSolve += delta;
    this.sinceWater += delta;
    if (this.sinceWater > 1) this.checkWater();
    for (const p of this.parts.values()) {
      if (p.kind === "crank" && p.turnedUntil >= 0 && p.turnedUntil < this.clock && p.turnedUntil > this.clock - delta - 0.001) this.dirty = true;
      if (p.kind === "engine" && p.fuel > 0) {
        p.fuel -= delta;
        if (p.fuel <= 0) {
          p.fuel = 0;
          this.dirty = true;
        }
      }
    }
    if (this.dirty || this.sinceSolve > 0.5) this.resolve();
    for (const p of this.parts.values()) {
      const spin = this.solution.spin(keyOf(p.cell));
      const rpm = Math.abs(spin);
      p.angle += ((spin * axisSign(p.facing) * Math.PI * 2) / 60) * delta;
      if (p.rotor) {
        if (p.kind === "mill") p.rotor.rotation.y = p.angle; // millstones turn flat
        else p.rotor.rotation.x = p.angle;
      }
      if (rpm > 0) this.work(p, rpm, delta);
      if (Object.keys(p.output).length) this.flush(p);
    }
  }

  private work(p: Part, rpm: number, delta: number) {
    const def = PARTS[p.kind];
    const rate = rpm / 32;
    if (p.kind === "drill") {
      if (Object.keys(p.output).length) return; // wait until its last voxel went somewhere
      p.progress += delta * rate;
      while (p.progress >= (def.work ?? 0.15)) {
        p.progress -= def.work ?? 0.15;
        const got = this.digNext(p);
        if (got === null) {
          p.progress = 0;
          break;
        }
        if (got) {
          p.output[got] = (p.output[got] ?? 0) + 1;
          this.produced.emit(p.cell, got, 1);
          break;
        }
      }
    } else if (def.station && p.input) {
      const r = Recipes.all().find((x) => x.station === def.station && p.input!.item in x.inputs && p.input!.count >= x.inputs[p.input!.item] && Object.keys(x.inputs).length === 1);
      if (!r || Object.keys(p.output).length) return;
      p.progress += delta * rate;
      const head = p.kind === "press" ? p.group.getObjectByName("head") : null;
      if (head) head.position.y = 0.25 - Math.abs(Math.sin((p.progress / (def.work ?? 1)) * Math.PI)) * 0.22;
      if (p.progress >= (def.work ?? 1)) {
        p.progress = 0;
        p.input.count -= r.inputs[p.input.item];
        if (p.input.count <= 0) p.input = null;
        for (const [k, n] of Object.entries(r.outputs)) {
          p.output[k] = (p.output[k] ?? 0) + n;
          this.produced.emit(p.cell, k, n);
        }
      }
    } else if (def.role === "belt") {
      const speed = 1.25 * rate * delta;
      const d = DIRS[p.facing];
      for (const b of [...p.belt]) {
        b.t += speed;
        if (b.t >= 1) {
          const next = this.parts.get(keyOf(add(p.cell, d)));
          let handed = false;
          if (next && PARTS[next.kind].role === "belt" && next.facing === p.facing) {
            if (!next.belt.some((o) => o.t < 0.35)) {
              next.belt.push({ item: b.item, t: b.t - 1, mesh: b.mesh });
              handed = true;
            }
          } else if (next) handed = this.accept(next, b.item, 1) === 1;
          else {
            const drops = this.dropsNode();
            if (drops) {
              drops.spawn(b.item, 1, this.centre(add(p.cell, d)), { x: d.x, y: 0, z: d.z });
              handed = true;
            }
          }
          if (handed) {
            p.belt.splice(p.belt.indexOf(b), 1);
            if (!(next && PARTS[next.kind].role === "belt")) b.mesh.parent?.remove(b.mesh);
          } else b.t = 1;
        }
      }
      for (const b of p.belt) b.mesh.position.set(p.cell.x + 0.5 + d.x * (b.t - 0.5), p.cell.y + 0.36, p.cell.z + 0.5 + d.z * (b.t - 0.5));
    }
  }

  /** The drill takes the next voxel of the metre in front, top down. Returns its drop, "" for one it couldn't use, or null when the metre is done. */
  private digNext(p: Part): string | null {
    const w = this.worldNode();
    if (!w) return null;
    const t = add(p.cell, DIRS[p.facing]);
    for (let y = 3; y >= 0; y--) for (let z = 0; z < 4; z++) for (let x = 0; x < 4; x++) {
      const v = { x: t.x * 4 + x, y: t.y * 4 + y, z: t.z * 4 + z };
      const m = w.grid.get(v.x, v.y, v.z);
      if (!m || m === WATER) continue;
      const got = w.extract(v, this.drillTier);
      if (got || !w.grid.get(v.x, v.y, v.z)) return got; // dug (glass breaks into nothing)
    }
    return null;
  }

  /** The part a camera (or node) looks at within `reach` metres: its cell, kind, the side hit, and the free cell in front of that side. */
  aim(camera: Node3D, reach = 6): Aimed | null {
    const o = camera.object3d;
    const from = this.object3d.worldToLocal(o.getWorldPosition(new THREE.Vector3()));
    const dir = o.getWorldDirection(new THREE.Vector3());
    if (!(o as THREE.Camera).isCamera) dir.multiplyScalar(-1);
    dir.transformDirection(new THREE.Matrix4().copy(this.object3d.matrixWorld).invert());
    const ray = new THREE.Ray(from, dir);
    let best: Aimed | null = null;
    const hit = new THREE.Vector3();
    for (const p of this.parts.values()) {
      const box = new THREE.Box3(new THREE.Vector3(p.cell.x, p.cell.y, p.cell.z), new THREE.Vector3(p.cell.x + 1, p.cell.y + 1, p.cell.z + 1));
      if (!ray.intersectBox(box, hit)) continue;
      const dist = hit.distanceTo(from);
      if (dist > reach || (best && dist >= best.distance)) continue;
      const local = hit.clone().sub(new THREE.Vector3(p.cell.x + 0.5, p.cell.y + 0.5, p.cell.z + 0.5));
      const ax = Math.abs(local.x), ay = Math.abs(local.y), az = Math.abs(local.z);
      const normal = ax >= ay && ax >= az ? { x: Math.sign(local.x), y: 0, z: 0 } : ay >= az ? { x: 0, y: Math.sign(local.y), z: 0 } : { x: 0, y: 0, z: Math.sign(local.z) };
      best = { cell: { ...p.cell }, kind: p.kind, normal, place: add(p.cell, normal), distance: dist };
    }
    return best;
  }

  // ---- saving ----

  save(): { parts: { kind: string; cell: V3; facing: Facing; chest?: unknown; input?: unknown; output?: Record<string, number>; fuel?: number; belt?: { item: string; t: number }[] }[] } {
    return {
      parts: [...this.parts.values()].map((p) => ({
        kind: p.kind,
        cell: p.cell,
        facing: p.facing,
        ...(p.chest ? { chest: p.chest.toJSON() } : {}),
        ...(p.input ? { input: p.input } : {}),
        ...(Object.keys(p.output).length ? { output: p.output } : {}),
        ...(p.fuel ? { fuel: p.fuel } : {}),
        ...(p.belt.length ? { belt: p.belt.map((b) => ({ item: b.item, t: b.t })) } : {}),
      })),
    };
  }
  load(data: ReturnType<Machines["save"]> | null | undefined): void {
    for (const p of [...this.parts.values()]) {
      this.object3d.remove(p.group);
      p.collider?.remove();
      for (const b of p.belt) b.mesh.parent?.remove(b.mesh);
    }
    this.parts.clear();
    for (const s of data?.parts ?? []) {
      if (!PARTS[s.kind]) continue;
      const p = this.add(s.kind, s.cell, s.facing);
      if (s.chest && p.chest) p.chest.load(s.chest as Parameters<Inventory["load"]>[0]);
      p.input = (s.input as Part["input"]) ?? null;
      p.output = { ...(s.output ?? {}) };
      p.fuel = s.fuel ?? 0;
      for (const b of s.belt ?? []) {
        const mesh = itemCube(b.item);
        this.object3d.add(mesh);
        p.belt.push({ item: b.item, t: b.t, mesh });
      }
    }
    this.dirty = true;
  }
}

const rank = (kind: string) => (PARTS[kind].role === "storage" ? 0 : PARTS[kind].role === "belt" ? 1 : 2);

// ---- looks ----

const mats = new Map<string, THREE.Material>();
const mat = (color: string) => {
  let m = mats.get(color);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: color === "#9a9ca3" || color === "#6e7178" ? 0.4 : 0 });
    mats.set(color, m);
  }
  return m;
};
const box = (w: number, h: number, d: number, color: string, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  return m;
};
/** A cylinder along x. */
const rod = (r: number, len: number, color: string, segments = 12) => {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, segments), mat(color));
  m.rotation.z = Math.PI / 2;
  m.castShadow = true;
  return m;
};

/** A part's model, built along +x (its facing), with the rotor that spins around x. */
function buildModel(kind: string): { group: THREE.Group; rotor: THREE.Object3D | null } {
  const g = new THREE.Group();
  g.name = kind;
  const rotor = new THREE.Group();
  const def = PARTS[kind];
  const steel = "#9a9ca3";
  switch (kind) {
    case "shaft":
      rotor.add(rod(0.08, 1, steel, 8));
      rotor.add(box(1, 0.04, 0.17, "#7d7f86"));
      break;
    case "cog":
      rotor.add(rod(0.08, 1, steel, 8));
      rotor.add(rod(0.36, 0.16, def.color, 16));
      for (let i = 0; i < 12; i++) {
        const t = box(0.16, 0.12, 0.1, def.color);
        const a = (i / 12) * Math.PI * 2;
        t.position.set(0, Math.cos(a) * 0.42, Math.sin(a) * 0.42);
        t.rotation.x = -a;
        rotor.add(t);
      }
      break;
    case "crank": {
      g.add(box(0.5, 0.5, 0.5, "#7d6a52", -0.1));
      rotor.add(rod(0.07, 0.9, steel, 8));
      const arm = box(0.08, 0.6, 0.08, def.color, -0.45, 0.25);
      rotor.add(arm);
      const handle = rod(0.05, 0.3, "#5a4a3a", 8);
      handle.position.set(-0.6, 0.52, 0);
      rotor.add(handle);
      break;
    }
    case "water_wheel":
      rotor.add(rod(0.08, 1, steel, 8));
      rotor.add(rod(0.2, 0.5, def.color, 12));
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const spoke = box(0.06, 0.9, 0.06, def.color);
        spoke.rotation.x = a;
        rotor.add(spoke);
        const paddle = box(0.5, 0.06, 0.22, "#8a6a40", 0, Math.cos(a) * 0.45, Math.sin(a) * 0.45);
        paddle.rotation.x = -a;
        rotor.add(paddle);
      }
      break;
    case "engine":
      g.add(box(0.75, 0.8, 0.9, def.color, -0.1, -0.08));
      g.add(box(0.18, 0.5, 0.18, "#3e4147", -0.25, 0.5, 0.25));
      g.add(box(0.12, 0.2, 0.5, "#d9772b", 0.27, -0.25)); // the fire window
      rotor.add(rod(0.08, 0.3, steel, 8));
      rotor.children[0].position.x = 0.35;
      {
        const fly = rod(0.3, 0.08, "#4a4d53", 16);
        fly.position.x = 0.42;
        rotor.add(fly);
      }
      break;
    case "drill":
      g.add(box(0.6, 0.8, 0.8, def.color, -0.2));
      {
        const bit = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.6, 10), mat("#c9ccd2"));
        bit.rotation.z = -Math.PI / 2;
        bit.position.x = 0.3;
        bit.castShadow = true;
        rotor.add(bit);
      }
      break;
    case "mill":
      g.add(box(0.95, 0.5, 0.95, "#6b5a46", 0, -0.25));
      for (const [y, c] of [[0.08, "#a39d94"], [0.3, "#8f8a84"]] as const) {
        const stone = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.2, 16), mat(c));
        stone.position.y = y;
        rotor.add(stone);
      }
      break;
    case "press": {
      g.add(box(0.95, 0.15, 0.95, "#4a4d53", 0, -0.42));
      g.add(box(0.12, 0.95, 0.12, def.color, 0, 0, -0.4));
      g.add(box(0.12, 0.95, 0.12, def.color, 0, 0, 0.4));
      g.add(box(0.95, 0.15, 0.95, def.color, 0, 0.42));
      const head = box(0.6, 0.18, 0.6, "#9a9ca3", 0, 0.25);
      head.name = "head";
      g.add(head);
      break;
    }
    case "belt":
      g.add(box(1, 0.2, 0.9, def.color, 0, -0.4));
      g.add(box(1, 0.08, 0.06, "#2a2b30", 0, -0.27, 0.45));
      g.add(box(1, 0.08, 0.06, "#2a2b30", 0, -0.27, -0.45));
      break;
    case "chest":
      g.add(box(0.86, 0.66, 0.86, def.color, 0, -0.17));
      g.add(box(0.88, 0.2, 0.88, "#6e5232", 0, 0.24));
      g.add(box(0.1, 0.14, 0.04, "#c9a85a", 0.45, 0.1, 0));
      break;
    default:
      g.add(box(0.9, 0.9, 0.9, def.color));
  }
  const has = rotor.children.length > 0;
  if (has) g.add(rotor);
  return { group: g, rotor: has ? rotor : null };
}

/** Point a model built along +x the way the part faces. */
function orient(g: THREE.Group, f: Facing) {
  if (f === "x-") g.rotation.y = Math.PI;
  else if (f === "z+") g.rotation.y = -Math.PI / 2;
  else if (f === "z-") g.rotation.y = Math.PI / 2;
  else if (f === "y+") g.rotation.z = Math.PI / 2;
  else if (f === "y-") g.rotation.z = -Math.PI / 2;
}

/** An item on a belt: a little cube of its colour. */
function itemCube(item: string): THREE.Mesh {
  const color = Items.get(item).color;
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.22), mat(typeof color === "string" ? color : "#c9c9c9"));
  m.castShadow = true;
  return m;
}

export default definePlugin({ nodes: [Machines] });
