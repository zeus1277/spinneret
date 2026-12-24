/**
 * Workbench: physical crafting. Lay items on the table (from an Inventory), it shows what they'll make, and
 * craft() plays a little animation and puts the result on the table. No grid: what matters is what's on it.
 * Recipes are the engine's Recipes with station "workbench" (change `station` for other tables).
 *
 * ItemDrops: items lying in the world. Throw them with spawn(); they fall, land and bob; pick_up_near()
 * collects them into an Inventory.
 *
 * Items look like their definition says (see models.ts): Items.define({ id: "stone_pick", model: "pick", color: "#8a8c90" }).
 * This file is yours once the plugin is in your project.
 */
import * as THREE from "three";
import { Node3D, Items, Recipes, PhysicsWorld, Physics3D, Signal, definePlugin, type Inventory, type Node, type PropDef, type Recipe } from "@engine/runtime";
import { itemMesh } from "./models";

type V3 = { x: number; y: number; z: number };

/** Where a camera (or any node) looks: a camera looks down its -Z. */
function lookRay(camera: Node3D, reach: number): { from: THREE.Vector3; to: THREE.Vector3 } {
  const o = camera.object3d;
  const from = o.getWorldPosition(new THREE.Vector3());
  const dir = o.getWorldDirection(new THREE.Vector3());
  if (!(o as THREE.Camera).isCamera) dir.multiplyScalar(-1);
  return { from, to: from.clone().addScaledVector(dir, reach) };
}

const TOP = 0.9; // height of the tabletop
const SPOTS = [[-0.38, -0.18], [0, -0.18], [0.38, -0.18], [-0.38, 0.18], [0, 0.18], [0.38, 0.18]];

export class Workbench extends Node3D {
  static override readonly typeName: string = "Workbench";
  static override props: PropDef[] = [...Node3D.props, { name: "station", kind: "string" }, { name: "color", kind: "color" }];

  /** Which recipes it makes: those added with this station. */
  station = "workbench";
  /** The table's wood colour. */
  color = "#b88a55";

  /** What the items on it would make changed: the recipe's id, or None. */
  readonly previewChanged = new Signal<[id: string | null]>();
  /** A craft finished (after its animation): the recipe's id. */
  readonly crafted = new Signal<[id: string]>();

  private items = new Map<string, number>();
  private _preview: Recipe | null = null;
  private top = new THREE.Group();
  private ghost = new THREE.Group();
  private anim: { t: number; recipe: Recipe; pieces: THREE.Object3D[]; result: THREE.Object3D | null; puff: { m: THREE.Mesh; v: THREE.Vector3 }[] } | null = null;
  private collider: { remove(): void } | null = null;

  constructor() {
    super();
    const wood = new THREE.MeshStandardMaterial({ color: this.color, roughness: 0.85 });
    const parts: [number, number, number, number, number, number][] = [
      [1.2, 0.1, 0.8, 0, TOP - 0.05, 0],
      [0.1, TOP - 0.1, 0.1, -0.52, (TOP - 0.1) / 2, -0.32],
      [0.1, TOP - 0.1, 0.1, 0.52, (TOP - 0.1) / 2, -0.32],
      [0.1, TOP - 0.1, 0.1, -0.52, (TOP - 0.1) / 2, 0.32],
      [0.1, TOP - 0.1, 0.1, 0.52, (TOP - 0.1) / 2, 0.32],
    ];
    for (const [w, h, d, x, y, z] of parts) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wood);
      m.position.set(x, y, z);
      m.castShadow = m.receiveShadow = true;
      this.object3d.add(m);
    }
    this.top.position.y = TOP;
    this.ghost.position.y = TOP + 0.45;
    this.object3d.add(this.top, this.ghost);
  }

  override _engineStart(): void {
    (this.object3d.children[0] as THREE.Mesh).material = new THREE.MeshStandardMaterial({ color: this.color, roughness: 0.85 });
    for (const c of this.object3d.children.slice(1, 5)) (c as THREE.Mesh).material = (this.object3d.children[0] as THREE.Mesh).material;
    this.makeCollider();
    this.refresh();
  }

  private placedAt = new THREE.Matrix4();
  /** One solid box for the whole table, so you can bump into it and aim at it. Rebuilt when the table moves. */
  private makeCollider() {
    this.collider?.remove();
    this.object3d.updateWorldMatrix(true, false);
    this.placedAt.copy(this.object3d.matrixWorld);
    const box = new THREE.BoxGeometry(1.2, TOP, 0.8).translate(0, TOP / 2, 0);
    this.collider = PhysicsWorld.current?.addMeshCollider(this, new Float32Array(box.attributes.position.array), new Uint32Array(box.index!.array)) ?? null;
  }

  /** What's on the table: { item: count }. */
  contents(): Record<string, number> {
    return Object.fromEntries(this.items);
  }
  /** The recipe the items on it would make (None if they make nothing). */
  get preview(): Recipe | null {
    return this._preview;
  }
  get previewVisible(): boolean {
    return this.ghost.visible && this.ghost.children.length > 0;
  }
  /** True while the craft animation plays. */
  get crafting(): boolean {
    return this.anim !== null;
  }

  /** Lay up to `count` of an item from an inventory on the table. Returns how many went on. */
  put(from: Inventory, item: string, count = 1): number {
    const n = Math.min(Math.floor(count), from.count(item));
    if (n <= 0 || this.anim) return 0;
    from.remove(item, n);
    this.items.set(item, (this.items.get(item) ?? 0) + n);
    this.refresh();
    return n;
  }
  /** Give everything on the table back to an inventory (what doesn't fit stays on the table). Returns how many. */
  takeAll(into: Inventory): number {
    if (this.anim) return 0;
    let taken = 0;
    for (const [item, n] of [...this.items]) {
      const left = into.add(item, n);
      taken += n - left;
      if (left > 0) this.items.set(item, left);
      else this.items.delete(item);
    }
    this.refresh();
    return taken;
  }

  /** Which recipe the items make: every input there in at least the needed amount, nothing else on the table; the one using the most items wins. */
  private match(): Recipe | null {
    let best: Recipe | null = null, bestSize = -1;
    for (const r of Recipes.all()) {
      if (r.station !== this.station) continue;
      const inputs = Object.entries(r.inputs);
      if (!inputs.length) continue;
      if (![...this.items.keys()].every((k) => k in r.inputs)) continue;
      if (!inputs.every(([k, n]) => (this.items.get(k) ?? 0) >= n)) continue;
      const size = inputs.reduce((a, [, n]) => a + n, 0) + inputs.length * 1000;
      if (size > bestSize) {
        best = r;
        bestSize = size;
      }
    }
    return best;
  }

  /** Craft one batch of what's previewed. False if nothing matches or it's busy. */
  craft(): boolean {
    const r = this._preview;
    if (!r || this.anim) return false;
    // The table's contents change at once (so nothing can be lost or made twice); the animation follows.
    for (const [k, n] of Object.entries(r.inputs)) {
      const left = (this.items.get(k) ?? 0) - n;
      if (left > 0) this.items.set(k, left);
      else this.items.delete(k);
    }
    for (const [k, n] of Object.entries(r.outputs)) this.items.set(k, (this.items.get(k) ?? 0) + n);
    const pieces = [...this.top.children];
    this.ghost.visible = false;
    const out = Object.keys(r.outputs)[0];
    const result = out ? itemMesh(Items.get(out)) : null;
    if (result) {
      result.position.y = TOP + 0.3;
      result.scale.setScalar(0.001);
      result.visible = false;
      this.object3d.add(result);
    }
    this.anim = { t: 0, recipe: r, pieces, result, puff: [] };
    this.setPreview(null);
    return true;
  }

  override _engineProcess(delta: number): void {
    this.object3d.updateWorldMatrix(true, false);
    if (!this.object3d.matrixWorld.equals(this.placedAt)) this.makeCollider();
    const t0 = performance.now() / 1000;
    for (const g of this.ghost.children) g.rotation.y = t0 * 1.5;
    this.ghost.position.y = TOP + 0.45 + Math.sin(t0 * 2) * 0.03;
    const a = this.anim;
    if (!a) return;
    a.t += delta;
    const t = a.t;
    if (t < 0.7) {
      // The items lift and spiral into the middle, spinning and shrinking.
      const k = t / 0.7;
      a.pieces.forEach((p, i) => {
        const home = (p.userData.home as THREE.Vector3) ?? p.position.clone();
        p.userData.home = home;
        const ang = k * Math.PI * 3 + i;
        const r = (1 - k) * Math.hypot(home.x, home.z);
        p.position.set(Math.cos(ang) * r, home.y + Math.sin(k * Math.PI) * 0.35 + k * 0.2, Math.sin(ang) * r);
        p.rotation.y += delta * 12;
        p.scale.setScalar(Math.max(0.05, 1 - k * 0.9));
      });
    } else if (a.pieces.length) {
      // Poof!
      for (const p of a.pieces) this.top.remove(p);
      a.pieces = [];
      const puffMat = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.9 });
      for (let i = 0; i < 14; i++) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.05), puffMat);
        m.position.set(0, TOP + 0.3, 0);
        this.object3d.add(m);
        const ang = (i / 14) * Math.PI * 2;
        a.puff.push({ m, v: new THREE.Vector3(Math.cos(ang) * 1.2, 0.6 + (i % 3) * 0.3, Math.sin(ang) * 1.2) });
      }
      if (a.result) a.result.visible = true;
    }
    if (t >= 0.7) {
      for (const p of a.puff) {
        p.m.position.addScaledVector(p.v, delta);
        p.v.multiplyScalar(0.9);
        (p.m.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.9 - (t - 0.7) * 2);
      }
      if (a.result) {
        // The result pops up with a bounce and a spin.
        const k = Math.min(1, (t - 0.7) / 0.35);
        const back = 1 + 2.7 * Math.pow(k - 1, 3) + 1.7 * Math.pow(k - 1, 2);
        a.result.scale.setScalar(Math.max(0.001, back * 1.6));
        a.result.rotation.y += delta * 6;
      }
    }
    if (t >= 1.2) {
      for (const p of a.puff) this.object3d.remove(p.m);
      if (a.result) this.object3d.remove(a.result);
      const id = a.recipe.id;
      this.anim = null;
      this.refresh();
      this.crafted.emit(id);
    }
  }

  private setPreview(r: Recipe | null) {
    if ((r?.id ?? null) === (this._preview?.id ?? null)) return;
    this._preview = r;
    this.previewChanged.emit(r?.id ?? null);
  }

  /** Redraw the items on the table and the preview of what they make. */
  private refresh() {
    if (this.anim) return;
    this.top.clear();
    [...this.items].slice(0, SPOTS.length).forEach(([item, n], i) => {
      const copies = Math.max(1, Math.min(4, Math.ceil(n / 8)));
      for (let c = 0; c < copies; c++) {
        const m = itemMesh(Items.get(item));
        m.position.set(SPOTS[i][0] + c * 0.03, c * 0.07, SPOTS[i][1] + c * 0.02);
        m.rotation.y = i * 0.7 + c * 0.4;
        this.top.add(m);
      }
    });
    const r = this.match();
    this.ghost.clear();
    const out = r ? Object.keys(r.outputs)[0] : null;
    if (out) {
      const m = itemMesh(Items.get(out));
      m.scale.setScalar(1.4);
      m.material = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.55, emissive: "#335577" });
      this.ghost.add(m);
    }
    this.ghost.visible = true;
    this.setPreview(r);
  }

  /** Is a camera (or node) looking at the table, within `reach` metres? Pass the player as `exclude`. */
  lookedAt(camera: Node3D, reach = 4, exclude?: Node): boolean {
    const { from, to } = lookRay(camera, reach);
    return Physics3D.raycast(from, to, { exclude })?.node === this;
  }

  save(): { items: Record<string, number> } {
    return { items: this.contents() };
  }
  load(data: { items?: Record<string, number> } | null | undefined): void {
    this.items = new Map(Object.entries(data?.items ?? {}).filter(([, n]) => n > 0));
    this.refresh();
  }
}

/** One item lying in the world. */
export type Drop = { item: string; count: number; position: V3; resting: boolean };
type LiveDrop = {
  /** Being pulled in toward someone picking it up (a point, in this node's space). */
  pull?: THREE.Vector3; item: string; count: number; pos: THREE.Vector3; vel: THREE.Vector3; resting: boolean; mesh: THREE.Mesh; phase: number };

export class ItemDrops extends Node3D {
  static override readonly typeName: string = "ItemDrops";
  static override props: PropDef[] = [...Node3D.props, { name: "pullRange", kind: "number" }];

  /** Something was picked up: the item and how many. */
  readonly pickedUp = new Signal<[item: string, count: number]>();

  private drops: LiveDrop[] = [];

  /** How many drops are lying around. */
  get count(): number {
    return this.drops.length;
  }
  /** The drops: item, count, position (metres, in this node's space) and whether it has landed. */
  list(): Drop[] {
    return this.drops.map((d) => ({ item: d.item, count: d.count, position: { x: d.pos.x, y: d.pos.y, z: d.pos.z }, resting: d.resting }));
  }

  /** Throw an item into the world at a point, optionally with a velocity (m/s). */
  spawn(item: string, count: number, at: V3, velocity: V3 = { x: 0, y: 0, z: 0 }): void {
    if (count <= 0) return;
    const mesh = itemMesh(Items.get(item));
    mesh.castShadow = true;
    this.object3d.add(mesh);
    const d: LiveDrop = { item, count: Math.floor(count), pos: new THREE.Vector3(at.x, at.y, at.z), vel: new THREE.Vector3(velocity.x, velocity.y, velocity.z), resting: false, mesh, phase: Math.random() * 6 };
    this.drops.push(d);
    mesh.position.copy(d.pos);
  }

  override _engineProcess(delta: number): void {
    const world = this.object3d.matrixWorld;
    for (const d of this.drops) {
      if (d.pull) {
        // flying in to be picked up: straight toward the point, faster as it gets close
        const to = d.pull.clone().sub(d.pos);
        const dist = to.length();
        d.pos.addScaledVector(to.normalize(), Math.min(dist, (4 + 10 / Math.max(0.3, dist)) * delta));
        d.resting = false;
        d.vel.set(0, 0, 0);
        d.pull = undefined; // it's set again each frame while someone keeps picking up
        d.phase += delta * 3;
        d.mesh.position.copy(d.pos);
        d.mesh.rotation.y = d.phase * 1.2;
        continue;
      }
      if (!d.resting) {
        d.vel.y -= 9.8 * delta;
        const step = d.vel.clone().multiplyScalar(delta);
        const from = d.pos.clone().applyMatrix4(world);
        const to = d.pos.clone().add(step).add(new THREE.Vector3(0, -0.02, 0)).applyMatrix4(world);
        const hit = d.vel.y < 0 || step.lengthSq() > 0 ? Physics3D.raycast(from, to) : null;
        if (hit && hit.normal.y > 0.5) {
          d.pos.copy(this.object3d.worldToLocal(new THREE.Vector3(hit.position.x, hit.position.y + 0.01, hit.position.z)));
          d.vel.set(0, 0, 0);
          d.resting = true;
        } else if (hit) {
          d.vel.x = d.vel.z = 0; // hit a wall: drop straight down
        } else d.pos.add(step);
        if (d.pos.y < -100) d.count = 0; // fell out of the world
      }
      d.phase += delta;
      d.mesh.position.set(d.pos.x, d.pos.y + (d.resting ? 0.06 + Math.sin(d.phase * 2.5) * 0.03 : 0), d.pos.z);
      d.mesh.rotation.y = d.phase * 1.2;
    }
    this.removeEmpty();
  }

  private removeEmpty() {
    for (const d of this.drops) if (d.count <= 0) this.object3d.remove(d.mesh);
    this.drops = this.drops.filter((d) => d.count > 0);
  }

  /** How far away (metres, past the pick-up radius) drops start flying toward whoever picks them up. */
  pullRange = 2.2;

  /**
   * Pick up drops within `radius` metres of a point into an inventory (only what fits). Returns how many items.
   * Drops a little farther away (Pull Range) that would fit fly toward the point, like a block game's.
   */
  pickUpNear(at: V3, radius: number, into: Inventory): number {
    let taken = 0;
    const p = new THREE.Vector3(at.x, at.y, at.z);
    for (const d of this.drops) {
      const dist = d.pos.distanceTo(p);
      if (dist > radius) {
        // close enough to pull in, and there's room for at least one
        if (dist <= radius + this.pullRange && (!into.isFull() || into.has(d.item))) d.pull = p.clone();
        continue;
      }
      const left = into.add(d.item, d.count);
      const n = d.count - left;
      if (n > 0) {
        taken += n;
        d.count = left;
        this.pickedUp.emit(d.item, n);
      }
    }
    this.removeEmpty();
    return taken;
  }

  save(): { drops: { item: string; count: number; at: V3 }[] } {
    return { drops: this.drops.map((d) => ({ item: d.item, count: d.count, at: { x: d.pos.x, y: d.pos.y, z: d.pos.z } })) };
  }
  load(data: { drops?: { item: string; count: number; at: V3 }[] } | null | undefined): void {
    for (const d of this.drops) this.object3d.remove(d.mesh);
    this.drops = [];
    for (const d of data?.drops ?? []) this.spawn(d.item, d.count, d.at);
  }
}

export default definePlugin({ nodes: [Workbench, ItemDrops] });
