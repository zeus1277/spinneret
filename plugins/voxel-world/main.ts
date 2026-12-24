/**
 * Voxel World: a world of tiny voxels (0.25 m cubes) like Lay of the Land. The ground and everything you build
 * are made of the same voxels. Dig, build with shape tools (box, wall, cylinder, cone, roof), place 1 m blocks,
 * and save anything you built as a blueprint to place again, turned any way.
 *
 * Only the chunks near the followed node (the player) are drawn and solid. Voxel positions ("cells") are whole
 * numbers: cell (8, 40, 8) is the voxel from 2 m to 2.25 m on x. `aim` gives you the cell you're looking at.
 * This file is yours once the plugin is in your project: change it however you like.
 */
import * as THREE from "three";
import { Inventory, ItemModels, Items, Node3D, PhysicsWorld, ProjectFiles, Signal, definePlugin, loadJSON, type PropDef, type VoxelModel } from "@engine/runtime";
import { TREE_SHAPES, type TreeShape } from "./trees";
import { findFelled, strandedLeaves } from "./fell";
import { BIOMES, CHUNK, COLORS, DIG, MATERIALS, hardnessOf, VOXEL, WATER_LEVEL, VoxelGrid, emptyExtras, flatGenerator, materialId, materialName, standardGenerator, type ChunkGenerator, type Voxel, type WorldExtras } from "./grid";
import { KIND, makePalette, meshChunk, meshVoxels, packMesh, type PackedMesh, type Palette } from "./mesher";
import { box, cone, cube, cylinder, roof, sphere, wall } from "./shapes";
import { blueprintFromJSON, capture, decode, sweepable, voxelsOf, type Blueprint } from "./blueprint";
import { VoxelPath, ribbonCells, sweepCells } from "./path";

export { VoxelPath } from "./path";
/**
 * A block or blueprint of your own (Loom's "Send to game" writes these into the game's blocks.json).
 * `cells` lists every voxel, x fastest, then z, then y: 0 is air, 1 is the first colour in `palette`, and so on.
 * A "block" is a 1 m block (4 × 4 × 4) with an item you place and mine whole; a "blueprint" is any size.
 */
/** A material of your own (see defineMaterial). */
export type MaterialDef = { name: string; color: string; look?: Partial<Look>; tool?: string; tier?: number; drop?: string; item?: string; clear?: boolean; glow?: boolean; hardness?: number; model?: string };
/** The game's content file (blocks.json): Loom's blocks, plus materials, ores, rocks and trees. */
export type ContentFile = {
  version?: number;
  blocks?: BlockDef[];
  materials?: MaterialDef[];
  ores?: ({ material: string } & { rarity?: number; minY?: number; maxY?: number })[];
  rocks?: ({ material: string } & { size?: number; amount?: number; minY?: number; maxY?: number })[];
  trees?: { wood: string; leaves: string; biomes?: string[]; weight?: number; height?: number; shape?: string }[];
  /** Generated villages, windmills, watchtowers, wells, ruins and dungeons (see addStructure). */
  structures?: { kind: string; biomes?: string[]; chance?: number; style?: Record<string, string> }[];
  /** What's in the structures' chests, by table ("village", "tower", "ruin", "dungeon"). */
  loot?: Record<string, LootEntry[]>;
  /** Items drawn by Loom models: item id → .loom file (in the hand, on the ground and in the inventory). */
  models?: Record<string, string>;
  /** The game's own buildings, designed voxel by voxel (see addBuilding): a design file and where it's used. */
  buildings?: ({ file: string } & BuildingOptions)[];
};
/**
 * A building design file (buildings/*.json): its size in voxels, the materials it uses by name, and its voxels
 * (run-length: [colour, count, …], x fastest, then z, then y; 0 is air, 1 the first material). Its front, where the
 * door goes, is the -z side; its bottom metre is its floor.
 */
export type BuildingFile = { name: string; size: [number, number, number]; palette: string[]; data: number[] };
/**
 * Where a building is used: as a village's house (only in villages in `biomes`, if given), or on its own (in `biomes`,
 * `chance` per region); `weight`: how often it's picked.
 */
export type BuildingOptions = { use?: "village" | "alone"; biomes?: string[]; chance?: number; weight?: number };
/** One thing a chest may hold: `chance` 0–1 that it's there, and between `min` and `max` of it. */
export type LootEntry = { item: string; min?: number; max?: number; chance?: number };
export type BlockDef = { id: string; name: string; kind: "block" | "blueprint"; size: [number, number, number]; cells: number[]; palette: string[]; tool?: string; tier?: number };
/** Ten pictures of cracks, from a few to many, for the block being mined. */
function crackStages(): THREE.DataTexture[] {
  const out: THREE.DataTexture[] = [];
  let seed = 12345;
  const r = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const lines: [number, number][][] = [];
  for (let k = 0; k < 14; k++) {
    let x = 8 + Math.floor((r() - 0.5) * 6), y = 8 + Math.floor((r() - 0.5) * 6);
    const path: [number, number][] = [];
    for (let s = 0, len = 3 + Math.floor(r() * 5); s < len; s++) {
      path.push([x, y]);
      x = Math.max(0, Math.min(15, x + Math.round((r() - 0.5) * 2.4)));
      y = Math.max(0, Math.min(15, y + Math.round((r() - 0.5) * 2.4)));
    }
    lines.push(path);
  }
  for (let stage = 0; stage < 10; stage++) {
    const data = new Uint8Array(16 * 16 * 4);
    for (let k = 0; k < Math.round(((stage + 1) / 10) * lines.length); k++)
      for (const [x, y] of lines[k]) data.set([20, 20, 20, 210], (y * 16 + x) * 4);
    const t = new THREE.DataTexture(data, 16, 16, THREE.RGBAFormat);
    t.magFilter = t.minFilter = THREE.NearestFilter;
    t.needsUpdate = true;
    out.push(t);
  }
  return out;
}

/** Options for paths: how wide and tall a ribbon of a material is (a blueprint brings its own size). */
export type PathOptions = { width?: number; height?: number };
import { Simulation } from "./sim";
import { DEFAULT_LOOKS, looksShader, makeSwayTable, normalizeLook, packLooks, type Look } from "./looks";
import { ATLAS_H, ATLAS_W, buildAtlas } from "./textures";
import { waterShader } from "./water";
import { farLand } from "./lod";
import { ChunkJobs } from "./chunkJobs";
import { STRUCTURE_KINDS, type Design, type LootSpot, type Plan, type Prop, type StructureKind, type StructureStyle, type StylePart } from "./structures";
import { windmillSails } from "./props";
import { Sky } from "./sky";
import { plantShader } from "./plants";
import { FallingLeaves } from "./falling";
import { Effects } from "./effects";
import { TREE_TOP } from "./trees";
import { paintTexture } from "./textures";
import { HeldItem } from "./held";
export { HeldItem } from "./held";
export { PATTERNS, type Look } from "./looks";

type V3 = { x: number; y: number; z: number };
type Shown = { mesh: THREE.Mesh | null; collider: { remove(): void } | null };

/** Solid 1 m boxes for blocks drawn by models ([bx, by, bz, material, …] voxel corners), for the physics. */
function boxTriangles(blocks: Int32Array, first: number): { pos: Float32Array; idx: Uint32Array } {
  const n = blocks.length / 4;
  const pos = new Float32Array(n * 8 * 3), idx = new Uint32Array(n * 36);
  const F = [0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 4, 5, 0, 5, 1, 1, 5, 6, 1, 6, 2, 2, 6, 7, 2, 7, 3, 3, 7, 4, 3, 4, 0];
  for (let b = 0; b < n; b++) {
    const x = blocks[b * 4] * VOXEL, y = blocks[b * 4 + 1] * VOXEL, z = blocks[b * 4 + 2] * VOXEL, s = 4 * VOXEL;
    const c = [[x, y, z], [x + s, y, z], [x + s, y, z + s], [x, y, z + s], [x, y + s, z], [x + s, y + s, z], [x + s, y + s, z + s], [x, y + s, z + s]];
    c.forEach((p, i) => pos.set(p, (b * 8 + i) * 3));
    for (let i = 0; i < 36; i++) idx[b * 36 + i] = first + b * 8 + F[i];
  }
  return { pos, idx };
}
export type Aim = { cell: V3; place: V3; normal: V3; position: V3; material: string; distance: number };

const SHAPES = ["box", "wall", "cylinder", "cone", "roof", "sphere", "cube"];

export class VoxelWorld extends Node3D {
  static override readonly typeName: string = "VoxelWorld";
  static override props: PropDef[] = [
    ...Node3D.props,
    { name: "seed", kind: "string" },
    { name: "follow", kind: "string" },
    { name: "viewDistance", kind: "number" },
    { name: "heightChunks", kind: "number" },
    { name: "blockArt", kind: "boolean" },
    { name: "chunksPerFrame", kind: "number" },
    { name: "farDistance", kind: "number" },
    { name: "buildTime", kind: "number" },
    { name: "useWorkers", kind: "boolean" },
    { name: "preloadDistance", kind: "number" },
    { name: "windSpeed", kind: "number" },
    { name: "wind", kind: "number" },
    { name: "plants", kind: "boolean" },
    { name: "effects", kind: "boolean" },
    { name: "fallingLeaves", kind: "number" },
    { name: "standardWorld", kind: "boolean" },
    { name: "worldType", kind: "enum", options: ["standard", "amplified", "flat"] },
    { name: "biomeSize", kind: "number" },
    { name: "caveAmount", kind: "number" },
    { name: "oreAmount", kind: "number" },
    { name: "treeAmount", kind: "number" },
    { name: "structureAmount", kind: "number" },
    { name: "livingWorld", kind: "boolean" },
    { name: "ticksPerSecond", kind: "number" },
    { name: "inventory", kind: "string" },
    { name: "blocks", kind: "string" },
  ];

  /** The same seed always makes the same world. */
  seed = "my world";
  /** The node the world is drawn around (usually the player), as a path from here. Nothing is built inside it. */
  follow = "../Player";
  /** How many chunks (8 m) around it are drawn, each way. */
  viewDistance = 6;
  /** How many chunks tall the world is (5 = 40 m, from bedrock up). */
  heightChunks = 12;
  /** Draw each block's 16 × 16 picture (off: plain colours with patterns). */
  blockArt = true;
  /** How many chunks to build each frame (more loads faster, fewer keeps the game smooth). */
  chunksPerFrame = 2;
  /**
   * How far (metres) the far land reaches: past the chunks drawn in full, the land is drawn simply out to here, so
   * there's a horizon (0 = none). Fog in the WorldEnvironment ending near it hides the edge.
   */
  farDistance = 320;
  /** Make and shape chunks on background threads (like block games), so the game never stalls while land loads. */
  useWorkers = true;
  /** Milliseconds per frame spent drawing new chunks (more fills the view faster, but can stutter). */
  buildTime = 7;
  /** The standard world (hills, forests, deserts, snowy mountains, caves). Off: flat ground at 10 m, or set_generator. */
  standardWorld = true;
  /** "standard", "amplified" (much taller mountains; the world is made at least 16 chunks tall) or "flat". */
  worldType = "standard";
  /** How big biomes are (1 = normal, 0.25–4). */
  biomeSize = 1;
  /** How many caves (1 = normal, 0 = none, up to 2). */
  caveAmount = 1;
  /** How much ore (1 = normal, 0 = none, up to 3). */
  oreAmount = 1;
  /** How many trees (1 = normal, 0 = none, up to 3). */
  treeAmount = 1;
  /** How common villages, windmills, dungeons and other structures are (1 = normal, 0 = none, up to 3). */
  structureAmount = 1;
  /** Sand and gravel fall, water flows, fire spreads. Off: everything stays where it is. */
  livingWorld = true;
  /** How many times a second the living world moves. */
  ticksPerSecond = 10;
  /**
   * Survival: a path to the player's Inventory node ("../Player/Inventory"). Digging needs the right tools and
   * puts what you dig in it; building uses it up. Empty: creative (everything is free).
   */
  inventory = "";
  /** The game's own blocks and blueprints (from Loom's "Send to game"); loaded when the world starts. */
  blocks = "blocks.json";
  /** The game's own ores, rocks and trees in the standard world. */
  private extras: WorldExtras = emptyExtras();
  private customBlocks = new Map<string, { def: BlockDef; bp: Blueprint; count: number }>();
  private blockOfMaterial = new Map<number, string>();
  /** Voxels mined from each of your blocks so far (every whole block's worth gives the block back). */
  private bits: Record<string, number> = {};
  /** The most chunks redrawn each frame because of the living world (the rest wait a frame). */
  redrawsPerFrame = 6;

  /** Something changed: the cell, and "dig", "build", "remove", "block", "blueprint", "fire", "scoop" or "pour". */
  readonly changed = new Signal<[at: V3, what: string]>();
  /**
   * Part of a tree came down because the wood under it was cut through. `at` is where (metres), `drops` what it
   * gives: the trunk's wood (one per voxel, like digging) and sticks from the branches. Its leaves fade by
   * themselves over the next few seconds unless someone breaks them first.
   */
  readonly felled = new Signal<[at: V3, drops: { item: string; count: number }[]]>();
  /** exportBuilding finished: the building's name, the file it went to, and "" (or why it couldn't be saved). */
  readonly buildingSaved = new Signal<[name: string, path: string, error: string]>();
  /** Seconds before a stranded leaf fades: somewhere between these. */
  leafFade: [number, number] = [2, 14];
  private fading: { x: number; y: number; z: number; at: number }[] = [];
  private clock = 0;

  grid = new VoxelGrid();
  /** The living world (sand, water, fire). See sim.ts. */
  sim = new Simulation(this.grid);
  private simTime = 0;
  private pendingRedraw = new Set<string>();
  private colors = [...COLORS];
  /** Each material's look (see setLook). */
  private looks: Record<number, Look> = Object.fromEntries(Object.entries(DEFAULT_LOOKS).filter(([n]) => MATERIALS[n] !== undefined).map(([n, l]) => [MATERIALS[n], normalizeLook(l)]));
  private lookTable = new THREE.DataTexture(packLooks(this.looks), 256, 2, THREE.RGBAFormat);
  /** How each material is drawn besides solid (see-through, liquid, glowing): kept when colours change. */
  private kinds: Record<number, number> = { [MATERIALS.glass]: KIND.clear, [MATERIALS.water]: KIND.liquid, [MATERIALS.fire]: KIND.glow };
  private palette: Palette = makePalette(this.colors, this.kinds);
  /** Which materials sway in the wind (leaves). */
  private swayTable = makeSwayTable();
  private windNow = { value: 1 };
  private plantMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
  // Block art: the 16 × 16 pictures of every material (textures.ts), and each material's base colour.
  private atlas = new THREE.DataTexture(new Uint8Array(ATLAS_W * ATLAS_H * 4), ATLAS_W, ATLAS_H, THREE.RGBAFormat);
  private baseColors = new THREE.DataTexture(new Float32Array(256 * 4), 256, 1, THREE.RGBAFormat, THREE.FloatType);
  private artOn = { value: 1 };
  private artDirty = true;
  private shown = new Map<string, Shown>();
  private blueprints = new Map<string, Blueprint>();
  private solidMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
  private clearMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.1, metalness: 0, transparent: true, opacity: 0.4, depthWrite: false });
  private liquidMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0.05, transparent: true, opacity: 0.72, depthWrite: false, side: THREE.DoubleSide });
  private waterTime = { value: 0 };
  private glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85 });
  private preview: THREE.Mesh | null = null;
  private center: { x: number; z: number } | null = null;
  private started = false;

  constructor() {
    super();
    this.atlas.magFilter = this.atlas.minFilter = THREE.NearestFilter;
    this.atlas.generateMipmaps = false;
    looksShader(this.solidMat, this.lookTable, { atlas: this.atlas, base: this.baseColors, on: this.artOn }, { sway: this.swayTable, time: this.waterTime, strength: this.windNow });
    plantShader(this.plantMat, this.waterTime, this.windNow);
    waterShader(this.liquidMat, this.waterTime);
  }

  /** A material's block art: the 16 × 16 RGBA pictures of its top, sides and bottom (null if there's no such material). */
  blockPictures(material: string): { top: Uint8Array; side: Uint8Array; bottom: Uint8Array } | null {
    const id = MATERIALS[material];
    if (id === undefined || id === 0) return null;
    const look = this.looks[id] ?? normalizeLook({});
    const color = this.colors[id] ?? "#888888";
    return { top: paintTexture(material, color, look, 0), side: paintTexture(material, color, look, 1), bottom: paintTexture(material, color, look, 2) };
  }

  /** Draw every material's block art again (after colours or looks changed). */
  private paintArt() {
    this.artDirty = false;
    const list = Object.entries(MATERIALS)
      .filter(([, id]) => id > 0 && id < 256)
      .map(([name, id]) => ({ id, name, color: this.colors[id] ?? "#888888", look: this.looks[id] ?? normalizeLook({}) }));
    buildAtlas(list, this.atlas.image.data as Uint8Array);
    this.atlas.needsUpdate = true;
    const base = this.baseColors.image.data as Float32Array;
    for (let i = 0; i < 256; i++) base.set([this.palette.rgb[i * 3] ?? 0, this.palette.rgb[i * 3 + 1] ?? 0, this.palette.rgb[i * 3 + 2] ?? 0, 1], i * 4);
    this.baseColors.needsUpdate = true;
  }

  /** The mesher's palette from the colours and kinds (and whether plants grow on grass). */
  private paletteNow(): Palette {
    const p = makePalette(this.colors, this.kinds);
    if (!this.plants && p.plants) p.plants.fill(0);
    return p;
  }
  /** Mark every leaves material as swaying. */
  private refreshSway(): void {
    const d = this.swayTable.image.data as Uint8Array;
    d.fill(0);
    const set = (id: number) => (d[id * 4] = 255);
    set(MATERIALS.leaves);
    for (const t of this.extras.trees) set(t.leaves);
    this.swayTable.needsUpdate = true;
  }

  /** Is this the standard world (or amplified), made by the built-in generator? */
  private isStandard(): boolean {
    return this.standardWorld && this.worldType !== "flat";
  }
  /** The new world's shape, for the generator (and the workers). */
  private settingsNow() {
    return { type: this.worldType === "amplified" ? ("amplified" as const) : ("standard" as const), biomeSize: this.biomeSize, caves: this.caveAmount, ores: this.oreAmount, trees: this.treeAmount, structures: this.structureAmount };
  }
  private heightNow(): number {
    return (this.worldType === "amplified" ? Math.max(16, this.heightChunks) : this.heightChunks) * CHUNK;
  }
  /** A fresh, untouched world from the current seed and settings. */
  private makeGrid(): void {
    this.extras.settings = this.settingsNow();
    this.grid = new VoxelGrid({
      generator: this.isStandard() ? standardGenerator(this.seed, this.heightNow(), this.extras) : flatGenerator(40),
      height: this.heightNow(),
    });
    this.sim = new Simulation(this.grid, { canUse: (x, y, z) => this.shown.has(`${Math.floor(x / CHUNK)},${Math.floor(y / CHUNK)},${Math.floor(z / CHUNK)}`) });
  }

  /**
   * Set up a new world (from a "create world" screen): { seed, type ("standard", "amplified", "flat"), biomeSize,
   * caves, ores, trees, structures } (amounts: 1 = normal, 0 = none). Anything left out stays as it is. If the world
   * is already showing, it's made again from scratch (changes to the old one are dropped; load a save after this).
   */
  applySettings(o: { seed?: string; type?: string; biomeSize?: number; caves?: number; ores?: number; trees?: number; structures?: number } = {}): void {
    if (o.seed !== undefined) this.seed = String(o.seed);
    if (o.type !== undefined) {
      if (!["standard", "amplified", "flat"].includes(o.type)) throw new Error(`There's no world type "${o.type}". Types: standard, amplified, flat.`);
      this.worldType = o.type;
    }
    const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);
    this.biomeSize = num(o.biomeSize, this.biomeSize);
    this.caveAmount = num(o.caves, this.caveAmount);
    this.oreAmount = num(o.ores, this.oreAmount);
    this.treeAmount = num(o.trees, this.treeAmount);
    this.structureAmount = num(o.structures, this.structureAmount);
    if (!this.started) return;
    for (const [k, sh] of [...this.shown]) this.drop(k, sh);
    this.looted.clear();
    this.restartLoading();
    this.makeGrid();
    this.ceilings.clear();
    this.floors.clear();
    this.farAt = "";
    this.queueDirty = true;
    this.jobsStale = true;
    this.update(1);
  }

  override _engineStart(): void {
    this.ceilings.clear();
    this.floors.clear();
    this.farAt = "";
    this.queueAt = "";
    this.jobsStale = true;
    if (!this.jobs && this.useWorkers && !this.customGenerator && ChunkJobs.available()) {
      const cores = (typeof navigator !== "undefined" && navigator.hardwareConcurrency) || 4;
      const jobs = new ChunkJobs(Math.max(1, Math.min(4, cores - 1)));
      this.jobs = jobs.size ? jobs : null;
      jobs.next = () => this.nextJob();
    }
    this.makeGrid();
    this.refreshSway();
    this.palette = this.paletteNow();
    this.defineItems();
    this.lookTable.needsUpdate = true;
    this.started = true;
    if (this.blocks) {
      // The game's blocks.json can add ores, rocks and trees, so the world waits for it before building
      // (instead of building everything twice).
      this.waitingForContent = true;
      const go = () => {
        this.waitingForContent = false;
        this.update(1);
      };
      loadJSON<ContentFile>(this.blocks).then(
        (d) => {
          this.addContent(d);
          // and the models it names, so model blocks are drawn from the start (never as plain cubes first)
          const wait = this.modelLoads.splice(0);
          Promise.all(wait).then(go, go);
        },
        go, // no blocks.json: nothing of your own yet
      );
    } else this.update(1);
  }

  override _engineProcess(delta: number): void {
    if (!this.started) return;
    this.artOn.value = this.blockArt ? 1 : 0;
    if (this.artDirty && this.blockArt) this.paintArt();
    this.update(0);
    this.clock += delta;
    this.waterTime.value = this.clock;
    this.windNow.value = Math.max(0, this.wind);
    if (this.fx.group.parent !== this.object3d) this.object3d.add(this.fx.group);
    this.fx.update(delta);
    if (this.leafFall.group.parent !== this.object3d) this.object3d.add(this.leafFall.group);
    const f = this.followed();
    if (f && !this.preloading) {
      const sway = this.swayTable.image.data as Uint8Array;
      const at = this.object3d.worldToLocal(f.object3d.getWorldPosition(new THREE.Vector3()));
      this.leafFall.update(delta, at, {
        voxel: VOXEL,
        get: (x, y, z) => this.grid.peek(x, y, z),
        isLeaf: (m) => sway[m * 4] === 255,
        colorOf: (m) => this.colorOf(m),
      }, Math.max(0, this.fallingLeaves), Math.max(0, this.wind));
    }
    this.chipWait -= delta;
    for (const o of this.props.values()) o.spinner.rotation.z -= delta * this.windSpeed * Math.PI * 2;
    if (this.fading.length) {
      // Leaves of felled trees fade, a few at a time.
      const leaves = this.treeLeaves();
      const due: Voxel[] = [];
      this.fading = this.fading.filter((f) => {
        if (f.at > this.clock) return true;
        if (leaves.has(this.grid.get(f.x, f.y, f.z))) due.push(f);
        return false;
      });
      if (due.length) {
        for (const k of this.grid.apply(due, 0)) this.pendingRedraw.add(k);
        this.sim.wakeList(due);
      }
    }
    if (this.livingWorld) {
      this.simTime += delta;
      const step = 1 / Math.max(1, this.ticksPerSecond);
      if (this.simTime > step * 3) this.simTime = step * 3; // never try to catch up a long pause
      while (this.simTime >= step) {
        this.simTime -= step;
        for (const k of this.sim.tick()) this.pendingRedraw.add(k);
      }
    }
    let n = 0;
    for (const k of this.pendingRedraw) {
      if (n++ >= this.redrawsPerFrame) break;
      this.pendingRedraw.delete(k);
      if (this.shown.has(k)) this.build(k);
    }
  }

  private followed(): Node3D | null {
    const n = this.follow ? this.getNode(this.follow) : null;
    return n instanceof Node3D ? n : null;
  }

  /**
   * Build the nearest missing chunks (a few per frame; on start, everything within `startRadius` chunks so the
   * player has ground at once), and drop chunks well outside the view.
   */
  private waitingForContent = false;
  private update(startRadius: number) {
    if (this.waitingForContent) {
      this.progress = { stage: "Loading blocks", done: 0, total: 1, fraction: 0.02 };
      return;
    }
    const f = this.followed();
    const at = f ? this.object3d.worldToLocal(f.object3d.getWorldPosition(new THREE.Vector3())) : new THREE.Vector3();
    const size = CHUNK * VOXEL;
    // Move the centre only once the player is well into another chunk (no flicker at borders).
    const fx = at.x / size - 0.5, fz = at.z / size - 0.5;
    if (!this.center || Math.abs(fx - this.center.x) > 0.75 || Math.abs(fz - this.center.z) > 0.75) this.center = { x: Math.round(fx), z: Math.round(fz) };
    const { x: cx, z: cz } = this.center;
    const full = Math.max(1, Math.floor(this.viewDistance));
    // while loading, only the loading area is built (so it finishes sooner); then out to the full view distance
    const r = this.preloading ? Math.min(full, Math.max(1, Math.floor(this.preloadDistance) || 5)) : full;
    const look = f ? f.object3d.getWorldDirection(new THREE.Vector3()) : new THREE.Vector3(0, 0, -1);
    if (f && !(f.object3d as THREE.Camera).isCamera) look.multiplyScalar(-1);
    const cam = this.followedCamera();
    if (cam) cam.object3d.getWorldDirection(look);
    const heading = Math.atan2(look.x, look.z);
    if (this.jobs?.dead) {
      // the background workers can't run here: make chunks on the main thread (slower, but the world still loads)
      console.warn("Voxel World: background chunk loading isn't working here, so chunks load on the main thread.");
      this.jobs.dispose();
      this.jobs = null;
      this.queueDirty = true;
    }
    if (this.jobs && this.jobsStale) {
      this.jobsStale = false;
      this.extras.settings = this.settingsNow();
      this.jobs.setWorld({ standard: this.isStandard(), seed: this.seed, height: this.heightNow(), extras: this.extras }, this.palette);
    }

    // The list of what to load is only worked out again when the centre moves or you turn (not every frame).
    const turned = Math.abs(Math.atan2(Math.sin(heading - this.queueHeading), Math.cos(heading - this.queueHeading))) > 0.5;
    const where = `${cx},${cz},${r}`;
    if (where !== this.queueAt || turned || this.queueDirty) {
      if (where !== this.queueAt) {
        for (const [key, s] of this.shown) {
          const [kx, , kz] = key.split(",").map(Number);
          if (Math.abs(kx - cx) > r + 1 || Math.abs(kz - cz) > r + 1) this.drop(key, s);
        }
        this.grid.unloadExcept(new Set(this.shown.keys()));
      }
      this.refreshProps(cx, cz, r);
      this.queueAt = where;
      this.queueHeading = heading;
      this.queueDirty = false;
      // Nearest first, the way you're looking before behind you, the ground before the sky.
      const list: { key: string; d: number }[] = [];
      for (let dz = -r; dz <= r; dz++)
        for (let dx = -r; dx <= r; dx++) {
          const d = Math.hypot(dx, dz);
          const facing = d > 1.5 ? ((look.x * dx + look.z * dz) / (d * Math.hypot(look.x, look.z) || 1)) * 1.6 : 0;
          // Sky above the land: nothing there, so it's marked drawn without making it (unless someone built there).
          const ceiling = this.ceilingOf(cx + dx, cz + dz);
          // where the ground is: known for the standard world; otherwise, where the player is
          const groundCy = Number.isFinite(ceiling) ? Math.floor(Math.min(ceiling - TREE_TOP - 16, this.grid.height - 1) / CHUNK) : Math.max(0, Math.min(this.grid.chunksHigh - 1, Math.floor(at.y / size)));
          for (let cy = 0; cy < this.grid.chunksHigh; cy++) {
            const key = `${cx + dx},${cy},${cz + dz}`;
            if (this.shown.has(key)) continue;
            if (cy * CHUNK > ceiling && !this.grid.isEdited(key)) {
              this.shown.set(key, { mesh: null, collider: null });
              continue;
            }
            list.push({ key, d: d - facing + Math.abs(cy - groundCy) * 0.6 });
          }
        }
      list.sort((p, q) => p.d - q.d);
      this.queue = list;
      this.queuePos = 0;
      this.jobPos = 0;
    }

    const now = () => (typeof performance !== "undefined" ? performance.now() : 0);
    const t0 = now();
    // before the game starts (a loading screen is up) loading may take most of each frame
    const frameBudget = this.preloading ? Math.max(this.buildTime, 45) : this.buildTime;
    if (this.jobs) this.jobs.perWorker = this.preloading ? 8 : 4;
    const timed = typeof performance !== "undefined";
    let built = 0;
    // What the workers finished: hand it to the graphics card (as much as fits in the frame's time).
    if (this.jobs) {
      const done = this.jobs.done;
      let i = 0;
      for (; i < done.length; i++) {
        if (timed && i > 0 && now() - t0 > frameBudget) break;
        const j = done[i];
        if (this.shown.has(j.key)) continue;
        const [kx, ky, kz] = j.key.split(",").map(Number);
        if (Math.abs(kx - cx) > r + 1 || Math.abs(kz - cz) > r + 1) continue; // left the view meanwhile
        if (this.grid.editedNear(kx, ky, kz)) continue; // changed meanwhile: shaped here instead
        this.grid.adopt(j.key, j.voxels);
        this.install(j.key, j.mesh);
        built++;
      }
      done.splice(0, i);
    }
    // Ask for what's missing: the workers make most of it (they also pull more themselves as they finish); the
    // main thread does the nearest few (so you have ground at once) and anything next to a change.
    this.jobs?.fill();
    let budget = this.jobs ? 0 : Math.max(1, this.chunksPerFrame);
    for (let i = this.queuePos; i < this.queue.length; i++) {
      const m = this.queue[i];
      if (this.shown.has(m.key)) {
        if (i === this.queuePos) this.queuePos++;
        continue;
      }
      const urgent = m.d <= startRadius * 1.5;
      if (this.jobs && !urgent) {
        const [kx, ky, kz] = m.key.split(",").map(Number);
        if (!this.grid.editedNear(kx, ky, kz)) continue; // the workers' job
      }
      if (!urgent && budget <= 0 && (!timed || now() - t0 > frameBudget)) break;
      budget--;
      this.build(m.key);
      built++;
      if (this.jobs && !urgent && timed && now() - t0 > frameBudget) break;
    }
    this.updateFar(cx, cz, r);
    if (built) this.sim.resume();
    if (this.preloading) this.measureLoading(cx, cz, r);
  }

  /** Moving parts of structures (windmill sails) in view: key → its object and the part that spins. */
  private props = new Map<string, { root: THREE.Group; spinner: THREE.Object3D }>();
  private propMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  /** How fast windmill sails turn (turns per second). */
  windSpeed = 0.12;
  /** How strong the wind is: leaves and plants sway with it (0 = still, 1 = a breeze, 2 = windy). */
  wind = 1;
  /** Little grass tufts and flowers on grassy blocks. */
  plants = true;
  /** Chips fly while you mine, blocks burst into pieces when they break and pop when they're placed. */
  effects = true;
  /** Leaves drifting down from the trees near the player (0 = none, 1 = normal, 2 = lots). */
  fallingLeaves = 1;
  private leafFall = new FallingLeaves();
  /** How many falling leaves there are right now (for checking). */
  get fallingLeafCount(): number {
    return this.leafFall.count;
  }
  private fx = new Effects();
  private chipWait = 0;
  /** The colour of a material (for its pieces). */
  private colorOf(id: number): THREE.Color {
    const p = this.palette.rgb;
    return new THREE.Color(p[id * 3] ?? 0.5, p[id * 3 + 1] ?? 0.5, p[id * 3 + 2] ?? 0.5);
  }
  /** The middle of the 1 m block a voxel is in (metres, in the world's space). */
  private blockMiddle(cell: V3): THREE.Vector3 {
    const b = (v: number) => (Math.floor(Math.floor(v) / 4) * 4 + 2) * VOXEL;
    return new THREE.Vector3(b(cell.x), b(cell.y), b(cell.z));
  }
  /** Pieces of a material flying from a point (metres): for your own effects. */
  burst(at: V3, material: string | number, count = 16): void {
    if (!this.effects) return;
    this.fx.burst(new THREE.Vector3(at.x, at.y, at.z), this.colorOf(materialId(material)), count);
  }
  private refreshProps(cx: number, cz: number, r: number) {
    const gen = this.grid.generator as Partial<{ structuresNear(bx: number, bz: number, blocks: number): Plan[] }>;
    const want = new Map<string, Prop>();
    if (gen.structuresNear) {
      const BPC = CHUNK / 4;
      for (const plan of gen.structuresNear((cx + 0.5) * BPC, (cz + 0.5) * BPC, (r + 1) * BPC))
        for (const p of plan.props) {
          const kx = Math.floor(p.x / CHUNK), kz = Math.floor(p.z / CHUNK);
          if (Math.abs(kx - cx) <= r + 1 && Math.abs(kz - cz) <= r + 1) want.set(`${p.x},${p.y},${p.z}`, p);
        }
    }
    for (const [k, o] of this.props)
      if (!want.has(k)) {
        this.object3d.remove(o.root);
        (o.root.children[0].children[0] as THREE.Mesh).geometry.dispose();
        this.props.delete(k);
      }
    for (const [k, p] of want) {
      if (this.props.has(k)) continue;
      const o = windmillSails(p, this.colors[p.frame] ?? "#6b4f2a", this.colors[p.cloth] ?? "#e8e2d0", this.propMat);
      this.object3d.add(o.root);
      this.props.set(k, o);
    }
  }
  /** How many moving structure parts (windmill sails) are drawn now. */
  get propCount(): number {
    return this.props.size;
  }

  /** The nearest chunk still to make that the workers can do (not made, not asked for, nothing changed near it). */
  private nextJob(): string | null {
    const jobs = this.jobs!;
    while (this.jobPos < this.queue.length) {
      const m = this.queue[this.jobPos++];
      if (this.shown.has(m.key) || jobs.isPending(m.key)) continue;
      const [kx, ky, kz] = m.key.split(",").map(Number);
      if (this.grid.editedNear(kx, ky, kz)) continue;
      return m.key;
    }
    return null;
  }
  private jobPos = 0;

  /**
   * Getting ready before play (for a loading screen): the stage ("Loading blocks", "Building terrain", "Preparing
   * shaders", "Ready"), how many of the chunks around the player are built, and how far along it is (0–1).
   */
  get loadProgress(): { stage: string; done: number; total: number; fraction: number } {
    return { ...this.progress };
  }
  /** Is the area around the player built and ready to play? (`loaded` fires once when it is.) */
  get isLoaded(): boolean {
    return !this.preloading;
  }
  /** The world around the player is built: the game can start. */
  readonly loaded = new Signal<[]>();
  /** How far around the player (chunks) must be built before the world counts as loaded (0 = 5, or View Distance if
   * that's smaller). The rest, and the deep underground away from the player, stream in while you play. */
  preloadDistance = 0;
  private preloading = true;
  private readyFrames = 0;
  private progress = { stage: "Loading blocks", done: 0, total: 1, fraction: 0 };
  private measureLoading(cx: number, cz: number, r: number): void {
    const pr = Math.max(1, Math.min(r, Math.floor(this.preloadDistance) || 5));
    let total = 0, done = 0;
    for (let dz = -pr; dz <= pr; dz++)
      for (let dx = -pr; dx <= pr; dx++) {
        const ceiling = this.ceilingOf(cx + dx, cz + dz);
        const floor = this.surfaceFloorOf(cx + dx, cz + dz);
        for (let cy = 0; cy < this.grid.chunksHigh; cy++) {
          const key = `${cx + dx},${cy},${cz + dz}`;
          if (cy * CHUNK > ceiling && !this.grid.isEdited(key)) continue; // empty sky: nothing to build
          if ((cy + 1) * CHUNK < floor && (dx || dz)) continue; // deep underground streams in while you play (not under you)
          total++;
          if (this.shown.has(key)) done++;
        }
      }
    // the terrain counts for 90%; the last 10% is the first frames drawn with it (shaders get made then)
    if (done < total) {
      this.readyFrames = 0;
      this.progress = { stage: "Building terrain", done, total, fraction: (done / Math.max(1, total)) * 0.9 };
      return;
    }
    this.readyFrames++;
    const SETTLE = 12;
    this.progress = { stage: "Preparing shaders", done, total, fraction: 0.9 + 0.1 * Math.min(1, this.readyFrames / SETTLE) };
    if (this.readyFrames >= SETTLE) {
      this.preloading = false;
      this.progress = { stage: "Ready", done, total, fraction: 1 };
      this.loaded.emit();
    }
  }
  private floors = new Map<string, number>();
  /** How deep loading has to build in this column: two chunks below its lowest ground (-Infinity: all of it). */
  private surfaceFloorOf(kx: number, kz: number): number {
    const key = `${kx},${kz}`;
    let f = this.floors.get(key);
    if (f !== undefined) return f;
    const gen = this.grid.generator as Partial<{ columnAt(x: number, z: number): { top: number; biome: number } }>;
    if (!gen.columnAt) return -Infinity;
    let low = Infinity;
    for (let sz = 0; sz <= CHUNK; sz += 8) for (let sx = 0; sx <= CHUNK; sx += 8) low = Math.min(low, gen.columnAt(kx * CHUNK + sx, kz * CHUNK + sz).top);
    f = Math.min(low, WATER_LEVEL - 8) - CHUNK * 2;
    if (this.floors.size > 20000) this.floors.clear();
    this.floors.set(key, f);
    return f;
  }
  /** Start getting ready again (a new world): `loaded` fires again once it's built. */
  private restartLoading(): void {
    this.preloading = true;
    this.readyFrames = 0;
    this.progress = { stage: "Building terrain", done: 0, total: 1, fraction: 0 };
  }

  /** Background workers that make and shape chunks (null where workers can't run, such as tests). */
  private jobs: ChunkJobs | null = null;
  private jobsStale = true;
  private customGenerator = false;
  private queue: { key: string; d: number }[] = [];
  private queuePos = 0;
  private queueAt = "";
  private queueHeading = 0;
  private queueDirty = true;

  private ceilings = new Map<string, number>();
  /** The highest voxel the standard world can have in this chunk column (land + trees), or Infinity if unknown. */
  private ceilingOf(kx: number, kz: number): number {
    const key = `${kx},${kz}`;
    let c = this.ceilings.get(key);
    if (c !== undefined) return c;
    const gen = this.grid.generator as Partial<{ columnAt(x: number, z: number): { top: number; biome: number } }>;
    if (!gen.columnAt) return Infinity;
    let top = 0;
    for (let sz = 0; sz <= CHUNK; sz += 8) for (let sx = 0; sx <= CHUNK; sx += 8) top = Math.max(top, gen.columnAt(kx * CHUNK + sx, kz * CHUNK + sz).top);
    c = Math.max(top, WATER_LEVEL) + TREE_TOP + 16;
    if (this.ceilings.size > 20000) this.ceilings.clear();
    this.ceilings.set(key, c);
    return c;
  }
  private farMesh: THREE.Mesh | null = null;
  private farAt = "";
  private farMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  /** Redraw the far land when the centre moves (it leaves out the square drawn in full). */
  private updateFar(cx: number, cz: number, r: number) {
    const gen = this.grid.generator as Partial<{ columnAt(x: number, z: number): { top: number; biome: number } }>;
    const want = this.farDistance > 0 && gen.columnAt && this.isStandard() ? `${cx},${cz},${r},${this.farDistance}` : "";
    if (want === this.farAt) return;
    this.farAt = want;
    if (this.farMesh) {
      this.object3d.remove(this.farMesh);
      this.farMesh.geometry.dispose();
      this.farMesh = null;
    }
    if (!want) return;
    const size = CHUNK * VOXEL;
    const centre = { x: (cx + 0.5) * size, z: (cz + 0.5) * size };
    const geo = farLand(gen as { columnAt(x: number, z: number): { top: number; biome: number } }, centre, (r + 0.5) * size - 2, this.farDistance, 4, this.colors, MATERIALS);
    this.farMesh = new THREE.Mesh(geo, this.farMat);
    this.farMesh.position.y = -0.35; // just under the real ground where they meet
    this.object3d.add(this.farMesh);
  }
  private followedCamera(): Node3D | null {
    const f = this.followed();
    if (!f) return null;
    for (const c of f.children) if (c instanceof Node3D && (c.object3d as THREE.Camera).isCamera) return c;
    return null;
  }

  /**
   * Has the world around a point (metres) been built, so there's ground to stand on? (The chunk it's in and the one
   * below.) Hold a player still until it has, so they don't fall through land that isn't there yet.
   */
  isReadyAt(position: V3): boolean {
    if (!this.started || this.waitingForContent) return false;
    const local = this.object3d.worldToLocal(new THREE.Vector3(position.x, position.y, position.z));
    const size = CHUNK * VOXEL;
    const cx = Math.floor(local.x / size), cy = Math.floor(local.y / size), cz = Math.floor(local.z / size);
    for (const y of [cy, cy - 1]) {
      if (y < 0 || y >= this.grid.chunksHigh) continue;
      if (!this.shown.has(`${cx},${y},${cz}`)) return false;
    }
    return true;
  }

  /** How many chunks are drawn now (the view, plus up to one chunk beyond it on its way out). */
  get chunkCount(): number {
    return this.shown.size;
  }
  isShown(key: string): boolean {
    return this.shown.has(key);
  }

  private build(key: string) {
    const [cx, cy, cz] = key.split(",").map(Number);
    this.install(key, packMesh(meshChunk(this.grid, cx, cy, cz, this.palette)));
  }

  /** Put a shaped chunk in the scene (replacing what was there), with its collision shape. */
  private install(key: string, m: PackedMesh) {
    const old = this.shown.get(key);
    old?.collider?.remove();
    let mesh = old?.mesh ?? null;
    if (!m.positions.length && !m.blocks.length) {
      if (mesh) {
        mesh.geometry.dispose();
        this.object3d.remove(mesh);
      }
      this.shown.set(key, { mesh: null, collider: null });
      return;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(m.positions, 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(m.normals, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(m.colors, 3));
    geo.setAttribute("voxMat", new THREE.BufferAttribute(m.materials, 1));
    // Solid, see-through, liquid and glowing faces, each with its own look.
    geo.setIndex(new THREE.BufferAttribute(m.index, 1));
    let start = 0;
    m.parts.forEach((n, i) => {
      if (n) geo.addGroup(start, n, i);
      start += n;
    });
    if (mesh) {
      mesh.geometry.dispose();
      mesh.geometry = geo;
    } else {
      // (index 4, plants, is drawn by a child below: it mustn't cast square shadows)
      mesh = new THREE.Mesh(geo, [this.solidMat, this.clearMat, this.liquidMat, this.glowMat, undefined as unknown as THREE.Material]);
      mesh.name = `chunk ${key}`;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.object3d.add(mesh);
    }
    let plantMesh = mesh.children[0] as THREE.Mesh | undefined;
    if (m.parts[4]) {
      if (!plantMesh) {
        const none = undefined as unknown as THREE.Material;
        plantMesh = new THREE.Mesh(geo, [none, none, none, none, this.plantMat]);
        plantMesh.name = "plants";
        plantMesh.receiveShadow = true;
        mesh.add(plantMesh);
      }
      plantMesh.geometry = geo;
      plantMesh.visible = true;
    } else if (plantMesh) plantMesh.visible = false;
    this.placeModelBlocks(mesh, m.blocks);
    const physics = PhysicsWorld.current;
    const solid = m.parts[0] + m.parts[1]; // water and fire aren't solid
    let pos = m.positions, idx = m.index.slice(0, solid);
    // blocks drawn by models are solid 1 m boxes to walk on and bump into
    if (m.blocks.length) {
      const boxes = boxTriangles(m.blocks, pos.length / 3);
      const p2 = new Float32Array(pos.length + boxes.pos.length);
      p2.set(pos);
      p2.set(boxes.pos, pos.length);
      const i2 = new Uint32Array(idx.length + boxes.idx.length);
      i2.set(idx);
      i2.set(boxes.idx, idx.length);
      pos = p2;
      idx = i2;
    }
    const collider = physics && idx.length ? physics.addMeshCollider(this, pos, idx) : null;
    this.shown.set(key, { mesh, collider });
  }

  /** Blocks drawn by a model of their own: one shared copy of each model per chunk, placed at every such block. */
  private placeModelBlocks(chunk: THREE.Mesh, blocks: Int32Array): void {
    for (const c of [...chunk.children]) if (c.name.startsWith("models ")) chunk.remove(c), (c as THREE.InstancedMesh).dispose();
    if (!blocks.length) return;
    const by = new Map<number, number[]>();
    for (let i = 0; i < blocks.length; i += 4) {
      const list = by.get(blocks[i + 3]) ?? [];
      list.push(blocks[i], blocks[i + 1], blocks[i + 2]);
      by.set(blocks[i + 3], list);
    }
    const mx = new THREE.Matrix4();
    for (const [id, list] of by) {
      const look = this.blockModels.get(id);
      if (!look) continue;
      const inst = new THREE.InstancedMesh(look.geo, look.mat, list.length / 3);
      inst.name = `models ${materialName(id)}`;
      inst.castShadow = !look.glow;
      inst.receiveShadow = true;
      for (let i = 0; i < list.length; i += 3) {
        // the model stands on the block's floor, in its middle
        mx.makeTranslation((list[i] + 2) * VOXEL, list[i + 1] * VOXEL, (list[i + 2] + 2) * VOXEL);
        inst.setMatrixAt(i / 3, mx);
      }
      inst.computeBoundingSphere();
      chunk.add(inst);
    }
  }
  /** Materials drawn by a Loom model (crafting tables, chests, lanterns): their shape and material. */
  private blockModels = new Map<number, { geo: THREE.BufferGeometry; mat: THREE.Material; glow: boolean }>();
  private blockModelMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
  private glowModelMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  /** Models still to load from blocks.json (the world waits for them before building). */
  private modelLoads: Promise<unknown>[] = [];

  /**
   * Draw a material's blocks with a Loom model (.loom) instead of a cube: { a crafting table with legs, a chest with a
   * lid }. The block is still a whole 1 m block to walk on, mine and place. Its item shows the model too.
   */
  async setBlockModel(material: string, model: string | VoxelModel): Promise<boolean> {
    const id = materialId(material);
    const glow = this.kinds[id] === KIND.glow || this.blockModels.get(id)?.glow === true;
    if (typeof model === "string") {
      const m = await ItemModels.load(materialName(id), model).catch(() => null);
      if (!m) return false;
    } else ItemModels.set(materialName(id), model);
    this.blockModels.set(id, { geo: ItemModels.geometry(materialName(id))!, mat: glow ? this.glowModelMat : this.blockModelMat, glow });
    this.kinds[id] = KIND.model;
    this.palette = this.paletteNow();
    this.jobsStale = true;
    // chunks already showing it are drawn again
    if (this.started) for (const k of this.shown.keys()) this.pendingRedraw.add(k);
    return true;
  }

  private drop(key: string, s: Shown) {
    if (s.mesh) {
      for (const c of s.mesh.children) if (c.name.startsWith("models ")) (c as THREE.InstancedMesh).dispose();
      s.mesh.geometry.dispose();
      this.object3d.remove(s.mesh);
    }
    s.collider?.remove();
    this.shown.delete(key);
  }

  private redraw(keys: string[]) {
    for (const k of keys) {
      this.pendingRedraw.delete(k);
      if (this.shown.has(k)) this.build(k);
    }
  }

  // ---- reading the world ----

  /** The material in a cell ("" for air). */
  get(cell: V3): string {
    return materialName(this.grid.get(Math.floor(cell.x), Math.floor(cell.y), Math.floor(cell.z)));
  }
  /** The cell a point (in metres, in the world's space) is in. */
  cellAt(position: V3): V3 {
    return { x: Math.floor(position.x / VOXEL), y: Math.floor(position.y / VOXEL), z: Math.floor(position.z / VOXEL) };
  }
  /** The centre of a cell, in metres. */
  positionOf(cell: V3): V3 {
    return { x: (cell.x + 0.5) * VOXEL, y: (cell.y + 0.5) * VOXEL, z: (cell.z + 0.5) * VOXEL };
  }
  /** The height of the ground's top at (x, z) in metres. */
  /**
   * The nearest good place to stand on dry land (grass, sand, snow; not the sea or a river), searching
   * outward from (x, z) in metres. For putting the player somewhere sensible in a new world.
   */
  landNear(x: number, z: number): { x: number; y: number; z: number } {
    const gen = this.grid.generator as Partial<{ columnAt(x: number, z: number): { top: number; biome: number } }>;
    const ok = (bx: number, bz: number) => {
      if (!gen.columnAt) return true;
      const c = gen.columnAt(bx * 4, bz * 4);
      return ![BIOMES.ocean, BIOMES.river, BIOMES.snowy_peaks].includes(c.biome as never) && c.top >= WATER_LEVEL;
    };
    const bx0 = Math.floor(x), bz0 = Math.floor(z);
    for (let r = 0; r < 1500; r += 4)
      for (let a = 0; a < Math.max(1, r); a++) {
        const t = (a / Math.max(1, r)) * Math.PI * 2;
        const bx = bx0 + Math.round(Math.cos(t) * r), bz = bz0 + Math.round(Math.sin(t) * r);
        if (ok(bx, bz)) return { x: bx + 0.5, y: this.surfaceHeight(bx + 0.5, bz + 0.5), z: bz + 0.5 };
      }
    return { x, y: this.surfaceHeight(x, z), z };
  }

  surfaceHeight(x: number, z: number): number {
    return (this.grid.topAt(Math.floor(x / VOXEL), Math.floor(z / VOXEL)) + 1) * VOXEL;
  }

  /**
   * What a camera (or any node) looks at, up to `reach` metres: the solid voxel hit (`cell`), the empty one in
   * front of it (`place`, where building goes), the side that was hit (`normal`), the point (`position`, metres),
   * its `material` and `distance`. None if nothing is in reach. It walks the voxels along the ray exactly.
   * It looks through water and fire, unless `hitWater` is true (then water counts, e.g. for a bucket).
   */
  aim(camera: Node3D, reach = 6, hitWater = false): Aim | null {
    const o = camera.object3d;
    const from = this.object3d.worldToLocal(o.getWorldPosition(new THREE.Vector3()));
    const dir = o.getWorldDirection(new THREE.Vector3());
    if (!(o as THREE.Camera).isCamera) dir.multiplyScalar(-1);
    dir.transformDirection(new THREE.Matrix4().copy(this.object3d.matrixWorld).invert());
    const p = from.clone().multiplyScalar(1 / VOXEL);
    const c = [Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)];
    const d = [dir.x, dir.y, dir.z], pos = [p.x, p.y, p.z];
    const step = d.map((v) => (v > 0 ? 1 : v < 0 ? -1 : 0));
    const tDelta = d.map((v) => (v ? Math.abs(1 / v) : Infinity));
    const tMax = d.map((v, i) => (v > 0 ? (c[i] + 1 - pos[i]) / v : v < 0 ? (pos[i] - c[i]) / -v : Infinity));
    const max = reach / VOXEL;
    let t = 0, face = -1;
    while (t <= max) {
      const m = this.grid.get(c[0], c[1], c[2]);
      if (m && face >= 0 && (this.palette.kind[m] < KIND.liquid || (hitWater && this.palette.kind[m] === KIND.liquid))) {
        const normal = { x: 0, y: 0, z: 0 };
        (normal as Record<string, number>)["xyz"[face]] = -step[face];
        return {
          cell: { x: c[0], y: c[1], z: c[2] },
          place: { x: c[0] + normal.x, y: c[1] + normal.y, z: c[2] + normal.z },
          normal,
          position: { x: (pos[0] + d[0] * t) * VOXEL, y: (pos[1] + d[1] * t) * VOXEL, z: (pos[2] + d[2] * t) * VOXEL },
          material: materialName(m),
          distance: t * VOXEL,
        };
      }
      face = tMax[0] < tMax[1] ? (tMax[0] < tMax[2] ? 0 : 2) : tMax[1] < tMax[2] ? 1 : 2;
      t = tMax[face];
      tMax[face] += tDelta[face];
      c[face] += step[face];
    }
    return null;
  }

  // ---- changing the world ----

  /** Is this cell inside the followed body (the player)? Nothing is built there. */
  private insideBody(): (v: V3) => boolean {
    const f = this.followed();
    if (!f) return () => false;
    const p = this.object3d.worldToLocal(f.object3d.getWorldPosition(new THREE.Vector3()));
    let half = [0.3, 0.9, 0.3];
    for (const c of f.children) {
      const s = (c as unknown as { shape?: { size?: number[] } }).shape;
      if (s?.size?.length === 3) half = [s.size[0] / 2, s.size[1] / 2, s.size[2] / 2];
    }
    return (v) =>
      (v.x + 1) * VOXEL > p.x - half[0] && v.x * VOXEL < p.x + half[0] &&
      (v.y + 1) * VOXEL > p.y - half[1] && v.y * VOXEL < p.y + half[1] &&
      (v.z + 1) * VOXEL > p.z - half[2] && v.z * VOXEL < p.z + half[2];
  }

  /** Air, water and fire count as empty space for building. */
  private isEmpty(m: number): boolean {
    return m === 0 || this.palette.kind[m] >= KIND.liquid;
  }

  /** Fill only the empty cells of a list (never inside the player). Returns how many were placed. */
  private buildList(list: Voxel[], material: number, what: string, at: V3): number {
    const inside = this.insideBody();
    let todo = list.filter((v) => this.isEmpty(this.grid.get(v.x, v.y, v.z)) && this.grid.canChange(v.x, v.y, v.z) && !inside(v));
    const bag = this.bag();
    if (bag) {
      // Survival: only as many as you have.
      todo = todo.slice(0, bag.count(materialName(material)));
      if (todo.length) bag.remove(materialName(material), todo.length);
    }
    this.redraw(this.grid.apply(todo, material));
    this.sim.wakeList(todo);
    if (todo.length) this.changed.emit(at, what);
    return todo.length;
  }
  private removeList(list: Voxel[], what: string, at: V3, opts: { tiers?: Record<string, number>; breakAll?: boolean } = {}): number {
    // Digging and removing take ground and builds, not water (it flows into the hole instead).
    let todo = list.filter((v) => { const m = this.grid.get(v.x, v.y, v.z); return m !== 0 && this.palette.kind[m] !== KIND.liquid && this.grid.canChange(v.x, v.y, v.z); });
    const bag = this.bag();
    if (bag) {
      // Survival: only what your tools can dig, and only what fits in the inventory. With `breakAll`, what the
      // tool can't harvest still breaks, but gives nothing (like stone punched by hand).
      const tiers = opts.tiers ?? this.tiers();
      const room = new Inventory();
      room.load(bag.toJSON());
      const gains: Record<string, number> = {};
      todo = todo.filter((v) => {
        const m = this.grid.get(v.x, v.y, v.z);
        if (!this.diggable(m, tiers)) return !!opts.breakAll && !!DIG[materialName(m)];
        const info = DIG[materialName(m)];
        const drop = info.drop ?? materialName(m);
        if (drop) {
          if (room.add(drop, 1) > 0) return false;
          gains[drop] = (gains[drop] ?? 0) + 1;
        }
        const own = this.blockOfMaterial.get(m);
        if (own) this.bits[own] = (this.bits[own] ?? 0) + 1;
        return true;
      });
      for (const [k, n] of Object.entries(gains)) bag.add(k, n);
      // a whole block's worth of one of your blocks mined: the block comes back
      for (const [id, b] of this.customBlocks)
        while ((this.bits[id] ?? 0) >= b.count) {
          bag.add(id, 1);
          this.bits[id] -= b.count;
        }
    }
    const was = todo.map((v) => this.grid.get(v.x, v.y, v.z));
    this.redraw(this.grid.apply(todo, 0));
    this.sim.wakeList(todo);
    if (todo.length) this.changed.emit(at, what);
    this.afterRemoved(todo, was);
    return todo.length;
  }

  private treeWoods(): Set<number> {
    return new Set([MATERIALS.wood, ...this.extras.trees.map((t) => t.wood)]);
  }
  private treeLeaves(): Set<number> {
    return new Set([MATERIALS.leaves, ...this.extras.trees.map((t) => t.leaves)]);
  }
  /** After voxels were removed: if that cut through a tree, bring the loose part down and let its leaves fade. */
  private afterRemoved(list: Voxel[], was: number[]) {
    const woods = this.treeWoods(), leaves = this.treeLeaves();
    const cut = list.filter((_, i) => woods.has(was[i]) || leaves.has(was[i]));
    if (!cut.length) return;
    const isWood = (m: number) => woods.has(m), isLeaf = (m: number) => leaves.has(m);
    const isSolid = (m: number) => m !== 0 && this.palette.kind[m] !== KIND.liquid;
    const felled = list.some((_, i) => woods.has(was[i])) ? findFelled(this.grid, cut, isWood, isLeaf, isSolid) : [];
    const min = { x: Infinity, y: Infinity, z: Infinity }, max = { x: -Infinity, y: -Infinity, z: -Infinity };
    const grow = (v: Voxel) => {
      min.x = Math.min(min.x, v.x); min.y = Math.min(min.y, v.y); min.z = Math.min(min.z, v.z);
      max.x = Math.max(max.x, v.x); max.y = Math.max(max.y, v.y); max.z = Math.max(max.z, v.z);
    };
    for (const v of cut) grow(v);
    const hasStick = Items.all().some((d) => d.id === "stick");
    for (const f of felled) {
      for (const v of f.voxels) grow(v);
      this.redraw(this.grid.apply(f.voxels, 0));
      this.sim.wakeList(f.voxels);
      const drops: { item: string; count: number }[] = [];
      let sticks = 0;
      for (const [m, n] of f.wood) {
        if (n.thick) drops.push({ item: materialName(m), count: n.thick });
        if (hasStick) sticks += n.thin;
        else if (n.thin) drops.push({ item: materialName(m), count: n.thin });
      }
      if (sticks) drops.push({ item: "stick", count: Math.max(1, Math.round(sticks / 4)) });
      const at = { x: (f.centre.x + 0.5) * VOXEL, y: (f.centre.y + 0.5) * VOXEL, z: (f.centre.z + 0.5) * VOXEL };
      this.felled.emit(at, drops);
      this.changed.emit(f.centre, "felled");
    }
    if (!felled.length && !list.some((_, i) => woods.has(was[i]))) return; // only leaves were taken: nothing more to do
    const pad = 10;
    const box = { min: { x: min.x - pad, y: min.y - pad, z: min.z - pad }, max: { x: max.x + pad, y: max.y + pad, z: max.z + pad } };
    const [lo, hi] = this.leafFade;
    for (const v of strandedLeaves(this.grid, box, isWood, isLeaf)) this.fading.push({ ...v, at: this.clock + lo + Math.random() * (hi - lo) });
  }

  /** Set one cell ("" or "air" removes). False if not allowed (bedrock, inside the player) or unchanged. */
  set(cell: V3, material: string | number): boolean {
    const id = material === "" ? 0 : materialId(material);
    const v = { x: Math.floor(cell.x), y: Math.floor(cell.y), z: Math.floor(cell.z) };
    if (this.survival) return id ? this.buildList([v], id, "build", v) === 1 : this.removeList([v], "remove", v) === 1;
    if (id && this.insideBody()(v)) return false;
    const before = this.grid.get(v.x, v.y, v.z);
    const keys = this.grid.set(v.x, v.y, v.z, id);
    if (!id && keys.length) this.afterRemoved([v], [before]);
    this.redraw(keys);
    if (keys.length) this.sim.wake(v.x, v.y, v.z);
    if (keys.length) this.changed.emit(v, id ? "build" : "remove");
    return keys.length > 0;
  }

  /** Dig a round hole `radius` voxels around a cell. Returns how many voxels were removed. */
  dig(cell: V3, radius = 2): number {
    return this.removeList(sphere(cell, radius), "dig", cell);
  }
  /** Add round ground (only into empty space). Returns how many voxels were added. */
  fill(cell: V3, radius: number, material: string | number): number {
    return this.buildList(sphere(cell, radius), materialId(material), "build", cell);
  }
  /** Change the material of solid voxels around a cell, keeping the shape. */
  paint(cell: V3, radius: number, material: string | number): number {
    const id = materialId(material);
    if (this.survival) return 0; // in survival, dig and build instead
    const list = sphere(cell, radius).filter((v) => { const m = this.grid.get(v.x, v.y, v.z); return m && m !== id && this.grid.canChange(v.x, v.y, v.z); });
    this.redraw(this.grid.apply(list, id));
    this.sim.wakeList(list);
    return list.length;
  }

  /** The 1 m block (4 × 4 × 4 voxels, on the 1 m grid) that holds a cell. */
  blockCells(cell: V3): Voxel[] {
    const b = { x: Math.floor(cell.x / 4) * 4, y: Math.floor(cell.y / 4) * 4, z: Math.floor(cell.z / 4) * 4 };
    return box(b, { x: b.x + 3, y: b.y + 3, z: b.z + 3 });
  }
  /**
   * Place a 1 m block around a cell, snapped to the 1 m grid. It fills the empty part of that block (so it sits
   * snugly on bumpy ground). Nothing is placed if any of it would be inside the player. Returns voxels placed.
   */
  placeBlock(cell: V3, material: string | number): number {
    if (typeof material === "string" && this.customBlocks.has(material)) return this.placeCustom(cell, material);
    const list = this.blockCells(cell);
    const inside = this.insideBody();
    if (list.some((v) => inside(v))) return 0;
    const bag = this.bag();
    if (bag && bag.count(materialName(materialId(material))) < list.filter((v) => this.isEmpty(this.grid.get(v.x, v.y, v.z))).length) return 0; // survival: the whole block or nothing
    const n = this.buildList(list, materialId(material), "block", cell);
    if (n > 0 && this.effects) {
      const mid = this.blockMiddle(cell);
      this.fx.pop(mid, 4 * VOXEL, this.colorOf(materialId(material)).lerp(new THREE.Color(1, 1, 1), 0.35));
      this.fx.burst(mid.clone().add(new THREE.Vector3(0, -0.45, 0)), this.colorOf(materialId(material)), 6, 1.2, 0.06, 0.9);
    }
    return n;
  }
  // ---- your own materials and world ----

  /**
   * Add a material of your own (or change one): its colour, its look, what digs it and its item.
   * { name, color, look?, tool?, tier?, drop?, item? (the item's name), clear? (see-through, like glass) }
   */
  defineMaterial(def: MaterialDef): number {
    if (!def?.name || !/^[a-z0-9_]+$/.test(def.name)) throw new Error(`A material needs a name of small letters, numbers and _ (got "${def?.name}").`);
    const id = this.addMaterial(def.name, def.color);
    this.setColor(id, def.color);
    if (def.look) this.setLook(id, def.look);
    if (def.clear || def.glow) {
      // see-through like glass, or glowing like a lantern (glowing blocks shine but don't burn or spread)
      this.kinds[id] = def.glow ? KIND.glow : KIND.clear;
      this.palette = this.paletteNow();
      this.jobsStale = true;
    }
    if (def.model) this.modelLoads.push(this.setBlockModel(def.name, def.model));
    DIG[def.name] = { tool: def.tool ?? "any", tier: def.tier ?? 0, ...(def.drop !== undefined ? { drop: def.drop } : {}), ...(def.hardness !== undefined ? { hardness: def.hardness } : {}) };
    Items.define({ id: def.name, name: def.item ?? def.name.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()), maxStack: 9999, model: "block", color: def.color, craftUnit: 64 });
    return id;
  }
  /** Put pockets of an ore in the stone, between two heights in metres. `rarity` 0–1. */
  addOre(material: string | number, o: { rarity?: number; minY?: number; maxY?: number } = {}): void {
    this.jobsStale = true;
    this.extras.ores.push({ material: materialId(material), rarity: o.rarity ?? 0.3, minY: Math.round((o.minY ?? 0) / VOXEL), maxY: Math.round((o.maxY ?? 1000) / VOXEL) });
  }
  /** Put big patches of another stone in the stone (granite, marble…): `size` in metres, `amount` 0–1. */
  addRock(material: string | number, o: { size?: number; amount?: number; minY?: number; maxY?: number } = {}): void {
    this.jobsStale = true;
    this.extras.rocks.push({ material: materialId(material), size: o.size ?? 4, amount: o.amount ?? 0.3, minY: Math.round((o.minY ?? 0) / VOXEL), maxY: Math.round((o.maxY ?? 1000) / VOXEL) });
  }
  /** A kind of tree: its wood and leaves, the biomes it grows in (plains, forest, desert, mountains), how common it is. */
  addTree(wood: string | number, leaves: string | number, o: { biomes?: string[]; weight?: number; height?: number; shape?: string } = {}): void {
    this.jobsStale = true;
    queueMicrotask(() => this.refreshSway());
    if (o.shape !== undefined && !(TREE_SHAPES as readonly string[]).includes(o.shape))
      throw new Error(`There's no tree shape "${o.shape}". Shapes: ${TREE_SHAPES.join(", ")}.`);
    const biomes = (o.biomes ?? ["forest", "plains"]).map((b) => {
      const n = (BIOMES as Record<string, number>)[b];
      if (n === undefined) throw new Error(`There's no biome "${b}". Biomes: ${Object.keys(BIOMES).join(", ")}.`);
      return n;
    });
    this.extras.trees.push({ wood: materialId(wood), leaves: materialId(leaves), biomes, weight: o.weight ?? 1, ...(o.height ? { height: o.height } : {}), ...(o.shape ? { shape: o.shape as TreeShape } : {}) });
  }
  /**
   * Have the world build a kind of structure: "village", "windmill", "watchtower", "well", "ruin" or "dungeon".
   * { biomes (names; [] = any, for dungeons), chance (0–1 per 96 m region), style: { part: material } } where parts
   * are wall, frame, roof, floor, foundation, path, glass, fence, light, chest, farmland, crop, water and cloth.
   * The first kind that fits a region's biome and wins its roll is built there (so list rarer kinds first).
   */
  addStructure(kind: string, o: { biomes?: string[]; chance?: number; style?: Record<string, string> } = {}): void {
    if (!(STRUCTURE_KINDS as readonly string[]).includes(kind)) throw new Error(`There's no structure "${kind}". Kinds: ${STRUCTURE_KINDS.join(", ")}.`);
    const biomes = (o.biomes ?? (kind === "dungeon" ? [] : ["plains"])).map((b) => {
      const n = (BIOMES as Record<string, number>)[b];
      if (n === undefined) throw new Error(`There's no biome "${b}". Biomes: ${Object.keys(BIOMES).join(", ")}.`);
      return n;
    });
    const style: StructureStyle = {};
    for (const [part, mat] of Object.entries(o.style ?? {})) style[part as StylePart] = materialId(mat);
    (this.extras.structures ??= []).push({ kind: kind as StructureKind, biomes, chance: Math.max(0, Math.min(1, o.chance ?? 0.2)), style });
    this.jobsStale = true;
  }
  /** What a chest table holds: [{ item, min, max, chance }]. Chests in structures use "village", "tower", "ruin", "dungeon". */
  defineLoot(table: string, entries: LootEntry[]): void {
    this.lootTables.set(table, entries.map((e) => ({ item: e.item, min: Math.max(0, e.min ?? 1), max: Math.max(e.min ?? 1, e.max ?? e.min ?? 1), chance: Math.max(0, Math.min(1, e.chance ?? 1)) })));
  }
  /** The structures within `metres` of a point: [{ kind, x, y, z }] (their middles, in metres). */
  /**
   * Use a building designed voxel by voxel: as villages' houses (`use: "village"`, the default), or standing on its
   * own (`use: "alone"`, in `biomes` with `chance` per region). `design` is a design file (BuildingFile) or the name of
   * a blueprint you saved (build it, then copy it with two corners). Its front (the door) is the blueprint's -z side.
   * A design with the same name is replaced. Returns its name. New structures use it; ones already built stay.
   */
  addBuilding(design: BuildingFile | string, o: BuildingOptions = {}): string {
    const file = typeof design === "string" ? this.buildingFromBlueprint(design) : design;
    if (!file || typeof file.name !== "string" || !Array.isArray(file.size) || !Array.isArray(file.palette) || !Array.isArray(file.data))
      throw new Error("That isn't a building design (it needs a name, a size, a palette of materials and its voxel data).");
    const ids = file.palette.map((n) => {
      try {
        return materialId(n);
      } catch {
        console.warn(`Voxel World: the building "${file.name}" uses "${n}", which isn't a material here; it's left out.`);
        return 0;
      }
    });
    const data: number[] = [];
    for (let i = 0; i + 1 < file.data.length; i += 2) data.push(file.data[i] ? ids[file.data[i] - 1] ?? 0 : 0, file.data[i + 1]);
    const use = o.use === "alone" ? "alone" : "village";
    const biomeIds = (names: string[]) =>
      names.map((b) => {
        const n = (BIOMES as Record<string, number>)[b];
        if (n === undefined) throw new Error(`There's no biome "${b}". Biomes: ${Object.keys(BIOMES).join(", ")}.`);
        return n;
      });
    const d: Design = { name: file.name, size: [...file.size] as Design["size"], data, use, weight: Math.max(0, o.weight ?? 1) };
    if (use === "village" && o.biomes) d.biomes = biomeIds(o.biomes); // houses only for villages in these biomes
    // a new list each time, so the generator knows to plan again
    this.extras.buildings = [...(this.extras.buildings ?? []).filter((x) => x.name !== d.name), d];
    const rules = (this.extras.structures ?? []).filter((r) => r.design !== d.name);
    if (use === "alone") {
      const biomes = biomeIds(o.biomes ?? ["plains"]);
      rules.push({ kind: "building", biomes, chance: Math.max(0, Math.min(1, o.chance ?? 0.15)), style: {}, design: d.name });
    }
    this.extras.structures = rules;
    this.jobsStale = true;
    return d.name;
  }
  /** The building designs the world has: name, use and size (voxels). */
  buildingNames(): { name: string; use: string; size: [number, number, number] }[] {
    return (this.extras.buildings ?? []).map((d) => ({ name: d.name, use: d.use, size: d.size }));
  }
  /** A saved blueprint as a building design file (materials by name). */
  buildingFromBlueprint(name: string): BuildingFile {
    const bp = this.blueprint(name);
    const cells = decode(bp);
    const palette: string[] = [], index = new Map<number, number>();
    const data: number[] = [];
    for (let i = 0; i < cells.length; ) {
      let n = 1;
      while (i + n < cells.length && cells[i + n] === cells[i]) n++;
      const m = cells[i];
      let c = 0;
      if (m && m !== MATERIALS.bedrock) {
        if (!index.has(m)) index.set(m, palette.push(materialName(m)));
        c = index.get(m)!;
      }
      if (data.length >= 2 && data[data.length - 2] === c) data[data.length - 1] += n;
      else data.push(c, n);
      i += n;
    }
    return { name: bp.name, size: [...bp.size] as BuildingFile["size"], palette, data };
  }
  /**
   * Save a blueprint into the game's project as a building (only while it's played from the editor): writes
   * buildings/<name>.json, lists it in blocks.json's "buildings" (so it's used every time the game starts) and uses
   * it straight away. Returns the file's path.
   */
  async exportBuilding(blueprint: string, o: BuildingOptions & { name?: string } = {}): Promise<string> {
    try {
      const path = await this.saveBuilding(blueprint, o);
      this.buildingSaved.emit(String(o.name ?? blueprint), path, "");
      return path;
    } catch (e) {
      this.buildingSaved.emit(String(o.name ?? blueprint), "", e instanceof Error ? e.message : String(e));
      throw e;
    }
  }
  /** Which biome a point (metres) is in, by name ("plains", "desert"…), or "" in a world without biomes. */
  biomeAt(position: V3): string {
    const gen = this.grid.generator as Partial<{ columnAt(x: number, z: number): { top: number; biome: number } }>;
    if (!gen.columnAt) return "";
    const local = this.object3d.worldToLocal(new THREE.Vector3(position.x, position.y, position.z));
    const b = gen.columnAt(Math.floor(local.x / VOXEL), Math.floor(local.z / VOXEL)).biome;
    return Object.keys(BIOMES).find((k) => (BIOMES as Record<string, number>)[k] === b) ?? "";
  }
  private async saveBuilding(blueprint: string, o: BuildingOptions & { name?: string }): Promise<string> {
    if (!ProjectFiles.canWrite) throw new Error("Buildings can only be saved into the project while the game is played from the editor.");
    const file = this.buildingFromBlueprint(blueprint);
    file.name = String(o.name ?? file.name);
    const slug = file.name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "building";
    const path = `buildings/${slug}.json`;
    await ProjectFiles.writeText(path, JSON.stringify(file) + "\n");
    const text = await ProjectFiles.readText("blocks.json");
    let content: ContentFile & Record<string, unknown> = {};
    if (text) {
      try {
        content = JSON.parse(text);
      } catch {
        throw new Error("blocks.json isn't valid JSON, so the building wasn't added to it (its file was saved).");
      }
    }
    const entry: { file: string } & BuildingOptions = { file: path, use: o.use ?? "village" };
    if (o.biomes) entry.biomes = o.biomes;
    if (o.chance !== undefined) entry.chance = o.chance;
    if (o.weight !== undefined) entry.weight = o.weight;
    content.buildings = [...(content.buildings ?? []).filter((b) => b.file !== path), entry];
    await ProjectFiles.writeText("blocks.json", JSON.stringify(content, null, 2) + "\n");
    this.addBuilding(file, entry);
    return path;
  }
  structuresNear(position: V3, metres = 200): { kind: string; x: number; y: number; z: number }[] {
    const gen = this.grid.generator as Partial<{ structuresNear(bx: number, bz: number, blocks: number): Plan[] }>;
    if (!gen.structuresNear) return [];
    const B = 4 * VOXEL;
    return gen
      .structuresNear(Math.floor(position.x / B), Math.floor(position.z / B), metres / B)
      .map((p) => ({ kind: p.kind, x: (p.x + 0.5) * B, y: (p.y + 1) * B, z: (p.z + 0.5) * B }))
      .filter((p) => Math.hypot(p.x - position.x, p.z - position.z) <= metres);
  }
  /** The loot spot at a cell (a structure's chest that's still there and not opened yet): its table, or "". */
  lootAt(cell: V3): string {
    const spot = this.lootSpot(cell);
    return spot ? spot.table : "";
  }
  /**
   * Open a structure's chest: what's in it ([{ item, count }], the same for a world and spot every time), and it's
   * marked opened (saved with the world). [] if there's no unopened chest there.
   */
  openLoot(cell: V3): { item: string; count: number }[] {
    const spot = this.lootSpot(cell);
    if (!spot) return [];
    this.looted.add(`${spot.x},${spot.y},${spot.z}`);
    const out: { item: string; count: number }[] = [];
    let k = 0;
    const rnd = () => {
      let h = (spot.x * 374761393 + spot.z * 668265263 + spot.y * 1442695041 + (k++) * 2246822519 + this.seedNumber()) | 0;
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    };
    for (const e of this.lootTables.get(spot.table) ?? []) {
      if (rnd() >= e.chance) continue;
      const n = e.min + Math.floor(rnd() * (e.max - e.min + 1));
      // counts are in blocks for materials measured in voxels (a block's worth each), like recipes
      const unit = Number((Items.get(e.item) as { craftUnit?: unknown }).craftUnit) || 1;
      if (n > 0) out.push({ item: e.item, count: n * Math.max(1, Math.floor(unit)) });
    }
    return out;
  }
  private lootTables = new Map<string, Required<LootEntry>[]>();
  private looted = new Set<string>();
  private seedNumber(): number {
    let n = 0;
    for (let i = 0; i < this.seed.length; i++) n = (Math.imul(n, 31) + this.seed.charCodeAt(i)) | 0;
    return n;
  }
  private lootSpot(cell: V3): LootSpot | null {
    const gen = this.grid.generator as Partial<{ structuresNear(bx: number, bz: number, blocks: number): Plan[] }>;
    if (!gen.structuresNear) return null;
    const bx = Math.floor(Math.floor(cell.x) / 4), by = Math.floor(Math.floor(cell.y) / 4), bz = Math.floor(Math.floor(cell.z) / 4);
    for (const p of gen.structuresNear(bx, bz, 1))
      for (const l of p.loot)
        if (l.x === bx && l.y === by && l.z === bz) {
          if (this.looted.has(`${l.x},${l.y},${l.z}`)) return null;
          const chestMat = this.extras.structures?.find((r) => r.kind === p.kind)?.style.chest;
          if (chestMat !== undefined && this.grid.get(Math.floor(cell.x), Math.floor(cell.y), Math.floor(cell.z)) !== chestMat) return null; // dug out
          return l;
        }
    return null;
  }

  /** The game's own ores, rocks and trees (heights in voxels, biomes as numbers). */
  worldExtras(): WorldExtras {
    return JSON.parse(JSON.stringify(this.extras));
  }
  /** Make the parts of the world nobody has changed again (after adding ores, rocks, trees or structures). */
  regenerate(): void {
    if (!this.started) return;
    // a fresh generator, so nothing it worked out with the old ores, trees or structures is kept
    if (this.isStandard() && !this.customGenerator) {
      this.extras.settings = this.settingsNow();
      this.grid.generator = standardGenerator(this.seed, this.heightNow(), this.extras);
    }
    for (const [k, sh] of [...this.shown]) this.drop(k, sh);
    this.grid.unloadExcept(new Set());
    this.ceilings.clear();
    this.floors.clear();
    this.leafFall.clear();
    this.farAt = "";
    this.queueDirty = true; // everything is missing again
    this.jobsStale = true; // the workers' copy of the world may be out of date too
    this.update(1);
  }
  /** Everything in a content file (blocks.json): materials, blocks, ores, rocks and trees. */
  addContent(d: ContentFile | null | undefined): void {
    if (!d) return;
    for (const m of d.materials ?? []) this.defineMaterial(m);
    for (const b of d.blocks ?? []) this.defineBlock(b);
    for (const o of d.ores ?? []) this.addOre(o.material, o);
    for (const r of d.rocks ?? []) this.addRock(r.material, r);
    for (const t of d.trees ?? []) this.addTree(t.wood, t.leaves, t);
    for (const st of d.structures ?? []) this.addStructure(st.kind, st);
    for (const [table, entries] of Object.entries(d.loot ?? {})) this.defineLoot(table, entries);
    for (const [item, path] of Object.entries(d.models ?? {})) this.modelLoads.push(ItemModels.load(item, path).catch(() => null));
    for (const b of d.buildings ?? [])
      this.modelLoads.push(
        loadJSON<BuildingFile>(b.file)
          .then((f) => (f ? this.addBuilding(f, b) : console.warn(`Voxel World: there's no building file "${b.file}".`)))
          .catch((e) => console.warn(`Voxel World: couldn't load the building "${b.file}": ${e instanceof Error ? e.message : e}`)),
      );
    if ((d.ores?.length || d.rocks?.length || d.trees?.length || d.structures?.length) && this.shown.size) this.regenerate();
  }

  // ---- your own blocks ----

  /** Add a block or blueprint of your own (see BlockDef). Defining one again updates it. */
  defineBlock(def: BlockDef): void {
    const [w, h, d] = def.size;
    if (!def.id || !Array.isArray(def.cells) || def.cells.length !== w * h * d) throw new Error(`Block "${def.id}" has the wrong number of cells for its size.`);
    // each colour is a material of its own: lantern_1, lantern_2…
    const ids = def.palette.map((color, i) => {
      const name = `${def.id}_${i + 1}`;
      const id = this.addMaterial(name, color);
      this.setColor(id, color);
      DIG[name] = { tool: def.tool ?? "any", tier: def.tier ?? 0, ...(def.kind === "block" ? { drop: "" } : {}) };
      if (def.kind === "block") this.blockOfMaterial.set(id, def.id);
      else Items.define({ id: name, name: `${def.name} ${i + 1}`, maxStack: 9999, model: "block", color, craftUnit: 64 });
      return id;
    });
    const values = def.cells.map((c) => (c > 0 ? ids[c - 1] ?? 0 : 0));
    const data: number[] = [];
    for (let i = 0; i < values.length; ) {
      let n = 1;
      while (i + n < values.length && values[i + n] === values[i]) n++;
      data.push(values[i], n);
      i += n;
    }
    const bp: Blueprint = { name: def.kind === "block" ? def.id : def.name, size: [w, h, d], data };
    if (def.kind === "blueprint") {
      this.blueprints.set(bp.name, bp);
      return;
    }
    // the block's item looks like its most used colour
    const uses = def.palette.map((_, i) => def.cells.filter((c) => c === i + 1).length);
    const main = def.palette[uses.indexOf(Math.max(...uses))] ?? "#999999";
    Items.define({ id: def.id, name: def.name, maxStack: 64, model: "block", color: main, block: true });
    this.customBlocks.set(def.id, { def, bp, count: values.filter((v) => v).length });
  }
  /** Is this one of your own blocks (placed whole, with the block tool or `place_block`)? */
  isBlock(name: string): boolean {
    return this.customBlocks.has(name);
  }
  /** Names of your own blocks. */
  blockNames(): string[] {
    return [...this.customBlocks.keys()];
  }
  private placeCustom(cell: V3, id: string): number {
    const b = this.customBlocks.get(id)!;
    const list = voxelsOf(b.bp, { x: Math.floor(cell.x / 4) * 4, y: Math.floor(cell.y / 4) * 4, z: Math.floor(cell.z / 4) * 4 });
    const inside = this.insideBody();
    if (list.some((v) => inside(v))) return 0;
    const bag = this.bag();
    if (bag && !bag.remove(id, 1)) return 0; // survival: one block item
    const todo = list.filter((v) => this.isEmpty(this.grid.get(v.x, v.y, v.z)) && this.grid.canChange(v.x, v.y, v.z));
    const keys = new Set<string>();
    for (const v of todo) for (const k of this.grid.set(v.x, v.y, v.z, v.m)) keys.add(k);
    this.redraw([...keys]);
    this.sim.wakeList(todo);
    if (todo.length) this.changed.emit(cell, "block");
    return todo.length;
  }

  /** Remove the whole 1 m block around a cell. */
  removeBlock(cell: V3): number {
    return this.removeList(this.blockCells(cell), "remove", cell);
  }

  // ---- mining, block-game style ----

  /** The tool kind and tier of an item ("" or a non-tool: the hand, tier 0). */
  private toolOf(item: string): { tool: string; tier: number } {
    if (!item) return { tool: "hand", tier: 0 };
    try {
      const d = Items.get(item);
      if (typeof d.tool === "string" && typeof d.tier === "number") return { tool: d.tool, tier: d.tier };
    } catch {
      // not an item
    }
    return { tool: "hand", tier: 0 };
  }
  /**
   * How long breaking the block at `cell` takes holding `item` (seconds), and whether it gives anything
   * (`harvest`). Like block games: the right tool is faster the better it is (wood ×2, stone ×4, iron ×6…), the
   * wrong tool or your hand is slow, and things that need a tool (stone, ores) give nothing without it.
   * In creative everything breaks at once. Bedrock, water and fire never break (seconds = Infinity).
   */
  breakInfo(cell: V3, item = ""): { seconds: number; harvest: boolean; material: string } {
    const v = { x: Math.floor(cell.x), y: Math.floor(cell.y), z: Math.floor(cell.z) };
    const m = this.grid.get(v.x, v.y, v.z);
    const name = materialName(m);
    const info = DIG[name];
    if (!m || !info || this.palette.kind[m] === KIND.liquid || !this.grid.canChange(v.x, v.y, v.z)) return { seconds: Infinity, harvest: false, material: name };
    if (!this.survival) return { seconds: 0, harvest: true, material: name };
    const t = this.toolOf(item);
    const right = info.tool === t.tool;
    const harvest = info.tier === 0 || (right && t.tier >= info.tier);
    const speed = right ? [1, 2, 4, 6, 8, 12][Math.min(5, t.tier)] : 1;
    return { seconds: (hardnessOf(name) * (harvest ? 1.5 : 5)) / speed, harvest, material: name };
  }
  /**
   * Break the 1 m block around `cell` with `item` in your hand (after breakInfo's seconds of hitting it).
   * In survival it gives what the item can harvest; the rest just breaks. Returns how many voxels went.
   */
  mineBlock(cell: V3, item = ""): number {
    const t = this.toolOf(item);
    const tiers: Record<string, number> = { any: 0, [t.tool]: t.tier };
    this.crack(null);
    const was = this.grid.get(Math.floor(cell.x), Math.floor(cell.y), Math.floor(cell.z));
    const n = this.removeList(this.blockCells(cell), "mine", cell, { tiers, breakAll: true });
    if (n > 0 && this.effects && was) this.fx.burst(this.blockMiddle(cell), this.colorOf(was), 22, 3.2, 0.1, 0.7);
    return n;
  }

  private crackMesh: THREE.Mesh | null = null;
  private crackTextures: THREE.DataTexture[] = [];
  /**
   * Show cracks on the 1 m block around `cell`, `progress` 0–1 of the way to breaking (null hides them). For
   * showing how far mining has got.
   */
  crack(cell: V3 | null, progress = 0): void {
    if (!cell) {
      if (this.crackMesh) this.crackMesh.visible = false;
      return;
    }
    if (!this.crackMesh) {
      this.crackTextures = crackStages();
      const mat = new THREE.MeshBasicMaterial({ map: this.crackTextures[0], transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      this.crackMesh = new THREE.Mesh(new THREE.BoxGeometry(1.004, 1.004, 1.004), mat);
      this.crackMesh.renderOrder = 3;
      this.object3d.add(this.crackMesh);
    }
    const b = { x: Math.floor(Math.floor(cell.x) / 4) * 4, y: Math.floor(Math.floor(cell.y) / 4) * 4, z: Math.floor(Math.floor(cell.z) / 4) * 4 };
    // chips fly off the block while it's being mined
    if (this.effects && progress > 0 && this.chipWait <= 0) {
      this.chipWait = 0.12;
      const m = this.grid.get(Math.floor(cell.x), Math.floor(cell.y), Math.floor(cell.z));
      if (m) this.fx.burst(this.blockMiddle(cell), this.colorOf(m), 2, 2, 0.07, 1.0);
    }
    this.crackMesh.position.set((b.x + 2) * VOXEL, (b.y + 2) * VOXEL, (b.z + 2) * VOXEL);
    const stage = Math.max(0, Math.min(this.crackTextures.length - 1, Math.floor(progress * this.crackTextures.length)));
    (this.crackMesh.material as THREE.MeshBasicMaterial).map = this.crackTextures[stage];
    this.crackMesh.visible = progress > 0;
  }

  /**
   * The voxels of a shape between two cells:
   * - "box" / "wall" / "roof": a and b are corners;
   * - "cylinder" / "cone": a is the centre of the base, the radius is how far b is sideways, and b's height is the top;
   * - "sphere" / "cube": a is the centre, the radius is how far b is.
   */
  shapeCells(kind: string, a: V3, b: V3, hollow = false): Voxel[] {
    const radius = Math.round(Math.hypot(b.x - a.x, b.z - a.z));
    const height = Math.abs(b.y - a.y) + 1;
    switch (kind) {
      case "box": return box(a, b, { hollow });
      case "wall": return wall(a, b);
      case "roof": return roof(a, b);
      case "cylinder": return cylinder({ x: a.x, y: Math.min(a.y, b.y), z: a.z }, radius, height, { hollow });
      case "cone": return cone({ x: a.x, y: Math.min(a.y, b.y), z: a.z }, radius, height);
      case "sphere": return sphere(a, Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z));
      case "cube": return cube(a, Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y), Math.abs(b.z - a.z)));
    }
    throw new Error(`There's no shape "${kind}". Shapes: ${SHAPES.join(", ")}.`);
  }
  /** Build a shape (only into empty space). Returns how many voxels were placed. */
  shape(kind: string, a: V3, b: V3, material: string | number, hollow = false): number {
    return this.buildList(this.shapeCells(kind, a, b, hollow), materialId(material), "build", a);
  }
  /** Remove the voxels of a shape (not bedrock). Returns how many were removed. */
  removeShape(kind: string, a: V3, b: V3, hollow = false): number {
    return this.removeList(this.shapeCells(kind, a, b, hollow), "remove", a);
  }

  // ---- paths ----

  /** The curve from cell a to cell b, bent to pass through `bend` (null or left out: straight). Up to 256 cells long. */
  path(a: V3, b: V3, bend: V3 | null = null): VoxelPath {
    return new VoxelPath(a, b, bend);
  }
  /**
   * The voxels a path puts down: `what` is a blueprint's name (swept along the curve) or a material (a ribbon
   * `width` cells across and `height` tall).
   */
  pathCells(a: V3, b: V3, bend: V3 | null, what: string | number, options: PathOptions = {}): { x: number; y: number; z: number; m: number }[] {
    const p = this.path(a, b, bend);
    if (typeof what === "string" && this.blueprints.has(what)) return sweepCells(p, sweepable(this.blueprint(what))).map((v) => ({ ...v.cell, m: v.m }));
    const m = materialId(what);
    return ribbonCells(p, options.width ?? 1, options.height ?? 1).map((c) => ({ ...c, m }));
  }
  /** Everything a path is made of: { brick: 40 }. */
  pathCost(a: V3, b: V3, bend: V3 | null, what: string | number, options: PathOptions = {}): Record<string, number> {
    return this.tally(this.pathCells(a, b, bend, what, options).map((v) => v.m));
  }
  /** What's missing from the inventory to build a path ({} when you have it all, or in creative). */
  pathMissing(a: V3, b: V3, bend: V3 | null, what: string | number, options: PathOptions = {}): Record<string, number> {
    const bag = this.bag();
    if (!bag) return {};
    const out: Record<string, number> = {};
    for (const [k, n] of Object.entries(this.tally(this.pathTodo(a, b, bend, what, options).map((v) => v.m)))) if (bag.count(k) < n) out[k] = n - bag.count(k);
    return out;
  }
  private pathTodo(a: V3, b: V3, bend: V3 | null, what: string | number, options: PathOptions) {
    const inside = this.insideBody();
    return this.pathCells(a, b, bend, what, options).filter((v) => this.isEmpty(this.grid.get(v.x, v.y, v.z)) && this.grid.canChange(v.x, v.y, v.z) && !inside(v));
  }
  /**
   * Build along a path (only into empty space). In survival it needs every material first, like a blueprint.
   * Returns the curve, so games can follow it (trains do).
   */
  buildPath(a: V3, b: V3, bend: V3 | null, what: string | number, options: PathOptions = {}): VoxelPath {
    const todo = this.pathTodo(a, b, bend, what, options);
    const bag = this.bag();
    if (bag) {
      if (Object.keys(this.pathMissing(a, b, bend, what, options)).length) return this.path(a, b, bend);
      for (const [k, n] of Object.entries(this.tally(todo.map((v) => v.m)))) bag.remove(k, n);
    }
    const keys = new Set<string>();
    for (const v of todo) for (const k of this.grid.set(v.x, v.y, v.z, v.m)) keys.add(k);
    this.redraw([...keys]);
    this.sim.wakeList(todo);
    if (todo.length) this.changed.emit(a, "path");
    return this.path(a, b, bend);
  }
  /** Carve out a path's ribbon (`width` × `height`, or a blueprint's size with `what`). Returns how many voxels went. */
  removePath(a: V3, b: V3, bend: V3 | null, options: PathOptions & { what?: string } = {}): number {
    let { width = 1, height = 1 } = options;
    if (options.what && this.blueprints.has(options.what)) [, height, width] = this.blueprint(options.what).size;
    return this.removeList(ribbonCells(this.path(a, b, bend), width, height), "remove", a);
  }

  // ---- survival ----

  /** True when there's an inventory to dig into and build from (see `inventory`). */
  get survival(): boolean {
    return this.bag() !== null;
  }
  private bag(): Inventory | null {
    const n = this.inventory ? this.getNode(this.inventory) : null;
    return n instanceof Inventory ? n : null;
  }
  /** The best tier of each tool kind the player carries (hand = 0). */
  private tiers(): Record<string, number> {
    const t: Record<string, number> = { any: 0 };
    for (const s of this.bag()?.slots ?? []) {
      if (!s) continue;
      const d = Items.get(s.item);
      if (typeof d.tool !== "string" || typeof d.tier !== "number") continue;
      t[d.tool] = Math.max(t[d.tool] ?? 0, d.tier);
      t.any = Math.max(t.any, d.tier);
    }
    return t;
  }
  private diggable(m: number, tiers: Record<string, number> | null): boolean {
    if (!m || this.palette.kind[m] === KIND.liquid) return false;
    if (!tiers) return m !== MATERIALS.bedrock;
    const info = DIG[materialName(m)];
    return !!info && (tiers[info.tool] ?? 0) >= info.tier;
  }
  /** Can the player dig this cell now? In survival that depends on their best tools (see DIG in grid.ts). */
  canDig(cell: V3): boolean {
    const v = { x: Math.floor(cell.x), y: Math.floor(cell.y), z: Math.floor(cell.z) };
    return this.grid.canChange(v.x, v.y, v.z) && this.diggable(this.grid.get(v.x, v.y, v.z), this.survival ? this.tiers() : null);
  }
  /**
   * For machines (a drill): take one voxel out of the world and say what it drops ("" if there's nothing there or
   * it's too hard for `tier`). It needs no tool and never touches the player's inventory.
   */
  extract(cell: V3, tier = 2): string {
    const v = { x: Math.floor(cell.x), y: Math.floor(cell.y), z: Math.floor(cell.z) };
    const m = this.grid.get(v.x, v.y, v.z);
    if (!m || this.palette.kind[m] === KIND.liquid || !this.grid.canChange(v.x, v.y, v.z)) return "";
    const info = DIG[materialName(m)];
    if (!info || info.tier > tier) return "";
    this.redraw(this.grid.set(v.x, v.y, v.z, 0));
    this.sim.wake(v.x, v.y, v.z);
    this.changed.emit(v, "dig");
    return info.drop ?? materialName(m);
  }

  /** Every material a blueprint is made of: { brick: 30, glass: 4 }. */
  blueprintCost(name: string): Record<string, number> {
    const out: Record<string, number> = {};
    for (const v of voxelsOf(this.blueprint(name), { x: 0, y: 0, z: 0 })) out[materialName(v.m)] = (out[materialName(v.m)] ?? 0) + 1;
    return out;
  }
  /** What's missing from the inventory to place a blueprint there ({} when you have it all, or in creative). */
  blueprintMissing(name: string, at: V3, turns = 0): Record<string, number> {
    const bag = this.bag();
    if (!bag) return {};
    const need = this.tally(this.blueprintTodo(name, at, turns).map((v) => v.m));
    const out: Record<string, number> = {};
    for (const [k, n] of Object.entries(need)) if (bag.count(k) < n) out[k] = n - bag.count(k);
    return out;
  }
  private tally(ids: number[]): Record<string, number> {
    const out: Record<string, number> = {};
    for (const m of ids) out[materialName(m)] = (out[materialName(m)] ?? 0) + 1;
    return out;
  }
  /** Give every material an item (a block of its colour) unless the game defined it already. */
  private defineItems() {
    const known = new Set(Items.all().map((d) => d.id));
    const define = (id: string, color: string) => {
      if (known.has(id)) return;
      Items.define({ id, name: id.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()), maxStack: 9999, model: "block", color, craftUnit: 64 }); // a crafting-grid cell takes a whole block's worth
      known.add(id);
    };
    for (const [name, id] of Object.entries(MATERIALS)) if (id && id !== MATERIALS.water && id !== MATERIALS.fire && id !== MATERIALS.bedrock) define(name, this.colors[id]);
    for (const info of Object.values(DIG)) if (info.drop) define(info.drop, info.drop === "coal" ? "#2b2b2f" : "#999999");
  }

  // ---- the living world ----

  /** Light a fire at a cell (in the air, or on something that burns). False if it can't burn there. */
  ignite(cell: V3): boolean {
    const ok = this.sim.ignite(Math.floor(cell.x), Math.floor(cell.y), Math.floor(cell.z));
    if (ok) {
      this.redraw(this.sim.takeChanged());
      this.changed.emit(cell, "fire");
    }
    return ok;
  }
  /** A bucket: take up to `max` voxels of the water connected to a cell (from the top). Returns how many. */
  scoop(cell: V3, max = 64): number {
    const n = this.sim.scoop(Math.floor(cell.x), Math.floor(cell.y), Math.floor(cell.z), max);
    this.redraw(this.sim.takeChanged());
    if (n) this.changed.emit(cell, "scoop");
    return n;
  }
  /** A bucket: pour `amount` voxels of water into the empty space at a cell. Returns how many went down. */
  pour(cell: V3, amount = 64): number {
    const n = this.sim.pour(Math.floor(cell.x), Math.floor(cell.y), Math.floor(cell.z), amount);
    this.redraw(this.sim.takeChanged());
    if (n) this.changed.emit(cell, "pour");
    return n;
  }

  // ---- previews ----

  /** Show a see-through preview of a shape. Returns how many voxels it has. */
  previewShape(kind: string, a: V3, b: V3, hollow = false, color = "#9fd4ff"): number {
    const list = this.shapeCells(kind, a, b, hollow);
    this.showPreview(list, color);
    return list.length;
  }
  /** Show a see-through preview of a blueprint placed at a cell, turned. Returns how many voxels it has. */
  previewBlueprint(name: string, at: V3, turns = 0, color = "#ffe08a"): number {
    const list = voxelsOf(this.blueprint(name), at, turns);
    this.showPreview(list, color);
    return list.length;
  }
  /** Show a see-through preview of a path (red in survival when something's missing). Returns how many voxels it has. */
  previewPath(a: V3, b: V3, bend: V3 | null, what: string | number, options: PathOptions = {}, color = "#9fe8a0"): number {
    const list = this.pathCells(a, b, bend, what, options);
    this.showPreview(list, Object.keys(this.pathMissing(a, b, bend, what, options)).length ? "#ff7a7a" : color);
    return list.length;
  }
  hidePreview(): void {
    if (this.preview) this.preview.visible = false;
  }
  get previewVisible(): boolean {
    return !!this.preview?.visible;
  }
  private showPreview(list: Voxel[], color: string) {
    const m = meshVoxels(list.length > 60000 ? list.slice(0, 60000) : list);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(m.positions, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(m.normals, 3));
    geo.setIndex(m.indices);
    if (!this.preview) {
      this.preview = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.35, depthWrite: false }));
      this.preview.name = "preview";
      this.preview.renderOrder = 10;
      this.object3d.add(this.preview);
    } else {
      this.preview.geometry.dispose();
      this.preview.geometry = geo;
    }
    (this.preview.material as THREE.MeshBasicMaterial).color.set(color);
    this.preview.visible = true;
  }

  // ---- blueprints ----

  /** Save what's between two cells as a named blueprint (replacing one with that name). */
  saveBlueprint(name: string, a: V3, b: V3): Blueprint {
    const bp = capture(this.grid, a, b, String(name));
    this.blueprints.set(bp.name, bp);
    return bp;
  }
  private blueprint(name: string): Blueprint {
    const bp = this.blueprints.get(name);
    if (!bp) throw new Error(`There's no blueprint "${name}". Blueprints: ${this.blueprintNames().join(", ") || "none yet"}.`);
    return bp;
  }
  /** Place a blueprint with its lowest corner at a cell, turned by quarter turns. Returns how many voxels were placed. */
  placeBlueprint(name: string, at: V3, turns = 0): number {
    const todo = this.blueprintTodo(name, at, turns);
    const bag = this.bag();
    if (bag) {
      // Survival: every part, or nothing.
      if (Object.keys(this.blueprintMissing(name, at, turns)).length) return 0;
      for (const [k, n] of Object.entries(this.tally(todo.map((v) => v.m)))) bag.remove(k, n);
    }
    const keys = new Set<string>();
    for (const v of todo) for (const k of this.grid.set(v.x, v.y, v.z, v.m)) keys.add(k);
    this.redraw([...keys]);
    this.sim.wakeList(todo);
    if (todo.length) this.changed.emit(at, "blueprint");
    return todo.length;
  }
  private blueprintTodo(name: string, at: V3, turns: number) {
    const inside = this.insideBody();
    return voxelsOf(this.blueprint(name), at, turns).filter((v) => this.grid.get(v.x, v.y, v.z) !== v.m && this.isEmpty(this.grid.get(v.x, v.y, v.z)) && this.grid.canChange(v.x, v.y, v.z) && !inside(v));
  }
  blueprintNames(): string[] {
    return [...this.blueprints.keys()];
  }
  removeBlueprint(name: string): void {
    this.blueprints.delete(name);
  }
  /** A blueprint as JSON text, to share or keep in a file. */
  exportBlueprint(name: string): string {
    return JSON.stringify(this.blueprint(name));
  }
  /** Add a blueprint from JSON (text or an object). */
  importBlueprint(json: unknown): Blueprint {
    const bp = blueprintFromJSON(typeof json === "string" ? JSON.parse(json) : json);
    this.blueprints.set(bp.name, bp);
    return bp;
  }

  // ---- making the world your own ----

  /** Make the world your own way: fn(cx, cy, cz, voxels) fills one chunk (see grid.ts). Redraws everything. */
  setGenerator(fn: ChunkGenerator): void {
    this.grid.generator = fn;
    // The background workers only know the built-in worlds, so a world of your own is made on the main thread.
    this.customGenerator = true;
    this.jobs?.dispose();
    this.jobs = null;
    for (const [k, s] of [...this.shown]) this.drop(k, s);
    this.grid.unloadExcept(new Set());
    this.ceilings.clear();
    this.floors.clear();
    this.farAt = "";
    this.queueDirty = true;
    if (this.started) this.update(1);
  }
  /** Give a material a colour ("#rrggbb"). */
  setColor(material: string | number, color: string): void {
    this.colors[materialId(material)] = color;
    this.palette = this.paletteNow();
    this.artDirty = true;
    this.jobsStale = true;
    for (const k of [...this.shown.keys()]) this.build(k);
  }
  /**
   * Give a material a look: { pattern, accent, variation, amount, scale } (see the Help). Patterns: plain, speckle,
   * grain, cracks, blades, ripples, glints, bricks, tiles.
   */
  setLook(material: string | number, look: Partial<Look>): void {
    this.looks[materialId(material)] = normalizeLook(look);
    (this.lookTable.image.data as Uint8Array).set(packLooks(this.looks));
    this.lookTable.needsUpdate = true;
    this.artDirty = true;
  }
  /** A material's look. */
  look(material: string | number): Look {
    return { ...(this.looks[materialId(material)] ?? normalizeLook({})) };
  }
  /** Add a new material with a colour (and a look). Returns its id. */
  addMaterial(name: string, color: string, look?: Partial<Look>): number {
    if (look) {
      const id = this.addMaterialOnly(name, color);
      this.setLook(id, look);
      return id;
    }
    return this.addMaterialOnly(name, color);
  }
  private addMaterialOnly(name: string, color: string): number {
    if (MATERIALS[name] !== undefined) return MATERIALS[name];
    const id = Math.max(...Object.values(MATERIALS)) + 1;
    if (id > 255) throw new Error("There can be at most 255 materials.");
    MATERIALS[name] = id;
    this.setColor(id, color);
    return id;
  }
  /** Names of all materials (not air). */
  materials(): string[] {
    return Object.keys(MATERIALS).filter((k) => MATERIALS[k] !== 0);
  }

  /** Everything changed, plus the blueprints. Keep it with SaveData. */
  save(): { world: ReturnType<VoxelGrid["save"]>; blueprints: Blueprint[]; moving: ReturnType<Simulation["save"]>; looted: string[] } {
    return { world: this.grid.save(), blueprints: [...this.blueprints.values()], moving: this.sim.save(), looted: [...this.looted] };
  }
  load(data: { world?: ReturnType<VoxelGrid["save"]>; blueprints?: Blueprint[]; moving?: ReturnType<Simulation["save"]>; looted?: string[] } | null | undefined): void {
    if (!data) return;
    this.looted = new Set(data.looted ?? []);
    this.grid.load(data.world);
    this.sim.load(data.moving);
    for (const b of data.blueprints ?? []) this.importBlueprint(b);
    for (const k of [...this.shown.keys()]) this.build(k);
  }
}

export default definePlugin({ nodes: [VoxelWorld, HeldItem, Sky] });
