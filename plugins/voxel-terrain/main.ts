/**
 * Voxel Terrain: smooth ground made of voxels, endless sideways, with hills, layers, caves and bedrock. Dig it,
 * build it up, and place blocks. Only the chunks near the followed node (the player) are drawn and solid.
 * Put a DirectionalLight3D in the scene to see its shape. This file is yours once the plugin is in your project.
 */
import * as THREE from "three";
import { Node3D, Physics3D, PhysicsWorld, Signal, definePlugin, type Node, type PropDef } from "@engine/runtime";
import { MATERIALS, SIZE, VoxelData, meshChunk, standardGenerator, type Generator, type SavedVoxels } from "./voxels";

type V3 = { x: number; y: number; z: number };
type Shown = { mesh: THREE.Mesh; collider: { remove(): void } | null };

export class VoxelTerrain extends Node3D {
  static override readonly typeName: string = "VoxelTerrain";
  static override props: PropDef[] = [
    ...Node3D.props,
    { name: "seed", kind: "string" },
    { name: "follow", kind: "string" },
    { name: "viewDistance", kind: "number" },
    { name: "heightChunks", kind: "number" },
    { name: "chunksPerFrame", kind: "number" },
    { name: "standardWorld", kind: "boolean" },
  ];

  /** The same seed always makes the same world. */
  seed = "my world";
  /** The node the world is drawn around (usually the player), as a path from here. */
  follow = "../Player";
  /** How many chunks (16 m) around it are drawn, each way. */
  viewDistance = 3;
  /** How many chunks tall the world is (from bedrock up). */
  heightChunks = 3;
  /** How many chunks to build each frame (more loads faster, fewer keeps the game smooth). */
  chunksPerFrame = 4;
  /** Use the standard hills, caves and bedrock. Off: make your own with set_generator. */
  standardWorld = true;

  /** The ground or a block changed: the point, and "dig", "fill", "place" or "remove". */
  readonly changed = new Signal<[at: V3, what: string]>();

  data = new VoxelData();
  private shown = new Map<string, Shown>();
  private material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  private started = false;

  override _engineStart(): void {
    this.data = new VoxelData(this.seed);
    if (this.standardWorld) this.data.generator = standardGenerator(this.seed);
    this.started = true;
    this.update(true);
  }

  override _engineProcess(): void {
    if (this.started) this.update(false);
  }

  private followed(): Node3D | null {
    const n = this.follow ? this.getNode(this.follow) : null;
    return n instanceof Node3D ? n : null;
  }

  /** Build the nearest missing chunks (a few per frame), drop far ones. */
  private update(all: boolean) {
    const f = this.followed();
    const at = f ? f.object3d.getWorldPosition(new THREE.Vector3()).sub(this.object3d.getWorldPosition(new THREE.Vector3())) : new THREE.Vector3();
    // Move the centre only once the player is well into another chunk, so standing on a border doesn't
    // make chunks appear and disappear every frame.
    const fx = at.x / SIZE - 0.5, fz = at.z / SIZE - 0.5;
    if (!this.center || Math.abs(fx - this.center.x) > 0.75 || Math.abs(fz - this.center.z) > 0.75) this.center = { x: Math.round(fx), z: Math.round(fz) };
    const cx = this.center.x, cz = this.center.z;
    const r = Math.max(1, Math.floor(this.viewDistance));
    const H = Math.max(1, this.heightChunks);
    const want: string[] = [];
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) for (let cy = 0; cy < H; cy++) want.push(`${cx + dx},${cy},${cz + dz}`);
    const wanted = new Set(want);
    // Drop chunks only once they're a chunk beyond the view.
    for (const [key, s] of this.shown) {
      const [kx, , kz] = key.split(",").map(Number);
      if (Math.abs(kx - cx) > r + 1 || Math.abs(kz - cz) > r + 1) this.drop(key, s);
    }
    // Nearest first, so the ground under the player is there before anything else.
    const missing = want.filter((k) => !this.shown.has(k));
    missing.sort((a, b) => {
      const [ax, , az] = a.split(",").map(Number), [bx, , bz] = b.split(",").map(Number);
      return Math.hypot(ax - cx, az - cz) - Math.hypot(bx - cx, bz - cz);
    });
    for (const key of all ? missing : missing.slice(0, Math.max(1, this.chunksPerFrame))) this.build(key);
    this.data.unloadExcept(new Set(this.shown.keys()));
  }
  private center: { x: number; z: number } | null = null;

  /** How many chunks are drawn right now (the view, plus up to one chunk beyond it on its way out). */
  get chunkCount(): number {
    return this.shown.size;
  }

  private build(key: string) {
    const old = this.shown.get(key);
    const [cx, cy, cz] = key.split(",").map(Number);
    const m = meshChunk(this.data, cx, cy, cz);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(m.positions, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(m.normals, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(m.colors, 3));
    geo.setIndex(m.indices);
    const mesh = old?.mesh ?? new THREE.Mesh(geo, this.material);
    if (old) {
      old.mesh.geometry.dispose();
      old.mesh.geometry = geo;
      old.collider?.remove();
    } else {
      mesh.name = `chunk ${key}`;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.object3d.add(mesh);
    }
    const physics = PhysicsWorld.current;
    const collider = physics && m.indices.length ? physics.addMeshCollider(this, new Float32Array(m.positions), new Uint32Array(m.indices)) : null;
    this.shown.set(key, { mesh, collider });
  }

  private drop(key: string, s: Shown) {
    s.mesh.geometry.dispose();
    this.object3d.remove(s.mesh);
    s.collider?.remove();
    this.shown.delete(key);
  }

  /** Redraw changed chunks that are on screen. */
  private redraw(keys: string[]) {
    for (const k of keys) if (this.shown.has(k)) this.build(k);
  }

  private mat(m: number | string): number {
    if (typeof m === "number") return m;
    const id = (MATERIALS as Record<string, number>)[m];
    if (id === undefined) throw new Error(`There's no material "${m}". Materials: ${Object.keys(MATERIALS).filter((k) => k !== "air").join(", ")}`);
    return id;
  }

  // ---------------- for scripts ----------------

  /** Dig a round hole at a point (in the terrain's space), `radius` metres. */
  dig(at: V3, radius = 1.5): void {
    this.redraw(this.data.dig(at, radius));
    this.changed.emit({ x: at.x, y: at.y, z: at.z }, "dig");
  }
  /** Build up round ground of a material ("dirt", "stone", "sand"…). */
  fill(at: V3, radius = 1.5, material: number | string = "dirt"): void {
    this.redraw(this.data.fill(at, radius, this.mat(material)));
    this.changed.emit({ x: at.x, y: at.y, z: at.z }, "fill");
  }
  /** Change the ground's material without changing its shape. */
  paint(at: V3, radius = 1.5, material: number | string = "grass"): void {
    this.redraw(this.data.paint(at, radius, this.mat(material)));
  }
  /** Put a 1-metre block in a cell. False if it's taken or inside the ground. */
  placeBlock(cell: V3, material: number | string = "planks"): boolean {
    const keys = this.data.placeBlock(cell, this.mat(material));
    this.redraw(keys);
    if (keys.length) this.changed.emit({ x: Math.floor(cell.x), y: Math.floor(cell.y), z: Math.floor(cell.z) }, "place");
    return keys.length > 0;
  }
  /** Take a block away. Returns its material's name ("" if there was none). */
  removeBlock(cell: V3): string {
    const x = Math.floor(cell.x), y = Math.floor(cell.y), z = Math.floor(cell.z);
    const keys = this.data.blockChunks(x, y, z);
    const m = this.data.removeBlock({ x, y, z });
    if (!m) return "";
    this.redraw(keys);
    this.changed.emit({ x, y, z }, "remove");
    return this.materialName(m);
  }
  /** The block in a cell ("" if none). */
  blockAt(cell: V3): string {
    return this.materialName(this.data.blockAt(cell));
  }
  /** The ground's material at a point ("" for air). */
  materialAt(at: V3): string {
    const x = Math.round(at.x), y = Math.round(at.y), z = Math.round(at.z);
    return this.data.density(x, y, z) > 0 ? this.materialName(this.data.material(x, y, z)) : "";
  }
  /** A material's name ("" for air). */
  materialName(id: number): string {
    if (!id) return "";
    return Object.entries(MATERIALS).find(([, v]) => v === id)?.[0] ?? String(id);
  }
  /** The height of the ground's top at (x, z), scanning down from the top of the world. */
  surfaceHeight(x: number, z: number): number {
    for (let y = this.heightChunks * SIZE; y > 0; y--) {
      const a = this.data.density(Math.round(x), y, Math.round(z)), b = this.data.density(Math.round(x), y - 1, Math.round(z));
      if (a <= 0 && b > 0) return y - 1 + b / (b - a);
    }
    return 0;
  }
  /**
   * What a camera is looking at, up to `reach` metres: { position, normal, block_cell, place_cell } or null.
   * `block_cell` is the block that was hit (if it's a block); `place_cell` is the empty cell in front of what was hit.
   */
  aim(camera: Node3D, reach = 6, exclude?: Node): { position: V3; normal: V3; blockCell: V3; placeCell: V3; isBlock: boolean } | null {
    const from = camera.object3d.getWorldPosition(new THREE.Vector3());
    // Where it faces: a camera reports where it looks; other nodes face their -Z, like cameras do.
    const dir = camera.object3d.getWorldDirection(new THREE.Vector3());
    if (!(camera.object3d as THREE.Camera).isCamera) dir.multiplyScalar(-1);
    const to = from.clone().addScaledVector(dir, reach);
    const hit = Physics3D.raycast(from, to, { exclude });
    if (!hit || hit.node !== this) return null;
    const inv = new THREE.Matrix4().copy(this.object3d.matrixWorld).invert();
    const p = new THREE.Vector3(hit.position.x, hit.position.y, hit.position.z).applyMatrix4(inv);
    const n = hit.normal;
    const inside = { x: Math.floor(p.x - n.x * 0.5), y: Math.floor(p.y - n.y * 0.5), z: Math.floor(p.z - n.z * 0.5) };
    const outside = { x: Math.floor(p.x + n.x * 0.5), y: Math.floor(p.y + n.y * 0.5), z: Math.floor(p.z + n.z * 0.5) };
    return { position: { x: p.x, y: p.y, z: p.z }, normal: { x: n.x, y: n.y, z: n.z }, blockCell: inside, placeCell: outside, isBlock: this.data.blockAt(inside) > 0 };
  }
  /** Make the world your own way: fn(x, y, z) returns { density, material } (density above 0 is ground). */
  setGenerator(fn: Generator): void {
    this.data.generator = fn;
    for (const [k, s] of [...this.shown]) this.drop(k, s);
    this.data.unloadExcept(new Set());
    if (this.started) this.update(true);
  }
  /** Give a material a colour ("#rrggbb"), or a new material id one. */
  setColor(material: number | string, color: string): void {
    this.data.colors[typeof material === "number" ? material : this.mat(material)] = color;
    for (const k of [...this.shown.keys()]) this.build(k);
  }
  /** What was dug, built and placed, as plain data for SaveData. */
  save(): SavedVoxels {
    return this.data.save();
  }
  load(saved: SavedVoxels): void {
    this.data.load(saved);
    for (const k of [...this.shown.keys()]) this.build(k);
  }
}

export { MATERIALS };
export default definePlugin({ nodes: [VoxelTerrain as never] });
