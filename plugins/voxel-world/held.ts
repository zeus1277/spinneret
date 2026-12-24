/**
 * HeldItem: what you hold in a first-person view, bottom right of the screen: your hand, a tool (pickaxe, axe,
 * shovel…) made of pixels like a block game's, or a little block of the material in your hand with its block art.
 * Put it under the Camera3D. `swing()` swings it once; `mining = true` keeps swinging (while you hold the button).
 */
import * as THREE from "three";
import { ItemModels, Node3D, Items, modelBounds, type PropDef } from "@engine/runtime";
import { MATERIALS } from "./grid";
import { TEX } from "./textures";

/** Items with models are drawn with their models' corner colours. */
const HELD_MODEL_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });

/** Pixel pictures of tools: H = head (the item's colour), S = stick (wood), D = a darker edge of the head. */
const SHAPES: Record<string, string[]> = {
  pick: [
    "..DHHHHHHD..",
    ".DHHHHHHHHD.",
    "DH...SS...HD",
    "D....SS....D",
    ".....SS.....",
    ".....SS.....",
    ".....SS.....",
    ".....SS.....",
    ".....SS.....",
    ".....SS.....",
    ".....SS.....",
    ".....SS.....",
  ],
  axe: [
    "...DHHH.....",
    "..DHHHHSS...",
    "..DHHHHSS...",
    "..DHHHHSS...",
    "...DHH.SS...",
    ".......SS...",
    ".......SS...",
    ".......SS...",
    ".......SS...",
    ".......SS...",
    ".......SS...",
    ".......SS...",
  ],
  shovel: [
    "....DHHD....",
    "...DHHHHD...",
    "...DHHHHD...",
    "...DHHHHD...",
    "....DHHD....",
    ".....SS.....",
    ".....SS.....",
    ".....SS.....",
    ".....SS.....",
    ".....SS.....",
    ".....SS.....",
    ".....SS.....",
  ],
  stick: [
    "..........SS",
    ".........SS.",
    "........SS..",
    ".......SS...",
    "......SS....",
    ".....SS.....",
    "....SS......",
    "...SS.......",
    "..SS........",
    ".SS.........",
    "SS..........",
    "S...........",
  ],
};

/** One mesh from a pixel picture: each pixel a little box, one pixel deep. */
function pixelModel(rows: string[], colors: Record<string, string>, pixel: number): THREE.Mesh {
  const geos: THREE.BufferGeometry[] = [];
  const cols: number[] = [];
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      const c = colors[ch];
      if (!c) return;
      const g = new THREE.BoxGeometry(pixel, pixel, pixel);
      g.translate((x - row.length / 2 + 0.5) * pixel, (rows.length / 2 - y - 0.5) * pixel, 0);
      geos.push(g);
      const col = new THREE.Color(c);
      for (let i = 0; i < g.attributes.position.count; i++) cols.push(col.r, col.g, col.b);
    }),
  );
  const merged = mergeBoxes(geos);
  merged.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
  return new THREE.Mesh(merged, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
}
function mergeBoxes(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], idx: number[] = [];
  let base = 0;
  for (const g of geos) {
    pos.push(...(g.attributes.position.array as Float32Array));
    nor.push(...(g.attributes.normal.array as Float32Array));
    for (const i of g.index!.array as Uint16Array) idx.push(i + base);
    base += g.attributes.position.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  out.setIndex(idx);
  return out;
}
const darker = (hex: string) => "#" + new THREE.Color(hex).multiplyScalar(0.7).getHexString();

/** What the world tells the held item about a material's block art. */
export interface BlockArtSource {
  blockPictures(material: string): { top: Uint8Array; side: Uint8Array; bottom: Uint8Array } | null;
}

export class HeldItem extends Node3D {
  static override readonly typeName: string = "HeldItem";
  static override props: PropDef[] = [...Node3D.props, { name: "item", kind: "string" }, { name: "world", kind: "string" }, { name: "skin", kind: "color" }, { name: "sway", kind: "number" }];
  /** The item in your hand ("" = your empty hand). */
  item = "";
  /** The VoxelWorld (for drawing blocks with their art). */
  world = "../../World";
  /** The colour of your hand. */
  skin = "#c9946a";
  /** Keep swinging (while mining). */
  mining = false;

  private shown: string | null = null;
  private model: THREE.Object3D | null = null;
  private swingT = 1;

  /** Swing once (hitting, placing). */
  swing(): void {
    if (this.swingT >= 0.6) this.swingT = 0;
  }

  override _engineStart(): void {
    this.object3d.position.set(0.42, -0.38, -0.62);
  }

  /** How much the item bobs as you walk and lags behind as you turn (0 = held still). */
  sway = 1;
  private lastPos: THREE.Vector3 | null = null;
  private modelsSeen = -1;
  private lastQuat = new THREE.Quaternion();
  private walk = 0;
  private bob = 0;
  private lag = new THREE.Vector2();
  private change = 0;

  override _engineProcess(delta: number): void {
    if (this.shown !== this.item || this.modelsSeen !== ItemModels.version) {
      this.modelsSeen = ItemModels.version;
      this.rebuild();
      this.change = 1; // a new item comes up from below
    }
    if (this.mining && this.swingT >= 1) this.swingT = 0;
    this.swingT = Math.min(1, this.swingT + delta / 0.28);
    // walking: how fast the camera moves over the ground; turning: how much it turned since last frame
    const cam = this.object3d.parent;
    let speed = 0;
    if (cam && delta > 0) {
      const p = cam.getWorldPosition(new THREE.Vector3());
      const q = cam.getWorldQuaternion(new THREE.Quaternion());
      if (this.lastPos) {
        speed = Math.hypot(p.x - this.lastPos.x, p.z - this.lastPos.z) / delta;
        // the turn, seen from the camera: left/right and up/down
        const dq = this.lastQuat.clone().invert().multiply(q);
        const e = new THREE.Euler().setFromQuaternion(dq, "YXZ");
        this.lag.x += (-e.y * 2.2 - this.lag.x) * Math.min(1, delta * 10);
        this.lag.y += (-e.x * 2.2 - this.lag.y) * Math.min(1, delta * 10);
      }
      this.lastPos = p;
      this.lastQuat.copy(q);
    }
    const moving = Math.min(1, speed / 4.5);
    this.bob += (moving - this.bob) * Math.min(1, delta * 8);
    this.walk += delta * (6 + speed * 1.2) * (this.bob > 0.02 ? 1 : 0);
    this.lag.multiplyScalar(Math.max(0, 1 - delta * 6));
    this.change = Math.max(0, this.change - delta / 0.22);
    if (this.model) {
      // a swing: forward and down, then back
      const s = Math.sin(this.swingT * Math.PI);
      const k = this.sway;
      const bx = Math.sin(this.walk) * 0.035 * this.bob * k;
      const by = -Math.abs(Math.cos(this.walk)) * 0.03 * this.bob * k;
      this.model.rotation.x = -s * 0.9 + this.lag.y * 0.5 * k;
      this.model.rotation.y = this.lag.x * 0.6 * k;
      this.model.rotation.z = bx * 1.5;
      this.model.position.x = bx + this.lag.x * 0.05 * k;
      this.model.position.y = -s * 0.08 + by - this.change * this.change * 0.35 + this.lag.y * 0.04 * k;
      this.model.position.z = -s * 0.1;
    }
  }

  private rebuild() {
    this.shown = this.item;
    if (this.model) {
      this.object3d.remove(this.model);
      this.model.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    }
    this.model = this.build(this.item);
    this.object3d.add(this.model);
  }

  private build(item: string): THREE.Object3D {
    const group = new THREE.Group();
    if (!item) {
      // the hand: an arm reaching in from the bottom right
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.13, 0.55), new THREE.MeshStandardMaterial({ color: this.skin, roughness: 0.9 }));
      arm.position.set(0.05, -0.05, 0.1);
      arm.rotation.set(0.35, -0.25, 0.1);
      group.add(arm);
      return group;
    }
    // an item with a model of its own (made in Loom): held like a tool (flat ones) or a block (chunky ones)
    const geo = ItemModels.geometry(item);
    const model = ItemModels.get(item);
    if (geo && model) {
      const { size } = modelBounds(model);
      const metres = size.map((n) => n * model.size);
      const flat = size[2] <= Math.max(2, Math.min(size[0], size[1]) / 4);
      const k = (flat ? 0.5 : 0.28) / Math.max(...metres, 0.01);
      const mesh = new THREE.Mesh(geo, HELD_MODEL_MAT);
      mesh.scale.setScalar(k);
      if (flat) {
        mesh.rotation.set(0, -1.25, 0.55); // side on, head up and forward, like a block game's
        mesh.position.set(0, -0.12, 0);
      } else {
        mesh.rotation.set(0.2, 0.7, 0);
        mesh.position.set(0, -0.13, 0);
      }
      group.add(mesh);
      return group;
    }
    // a block of a material: a small cube with the block's pictures
    const world = this.world ? (this.getNode(this.world) as unknown as BlockArtSource | null) : null;
    const pics = MATERIALS[item] !== undefined ? world?.blockPictures?.(item) : null;
    if (pics) {
      const tex = (d: Uint8Array) => {
        const t = new THREE.DataTexture(d, TEX, TEX, THREE.RGBAFormat);
        t.magFilter = t.minFilter = THREE.NearestFilter;
        t.flipY = true;
        t.colorSpace = THREE.SRGBColorSpace;
        t.needsUpdate = true;
        return new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 });
      };
      const side = tex(pics.side), top = tex(pics.top), bottom = tex(pics.bottom);
      const cube = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.26, 0.26), [side, side, top, bottom, side, side]);
      cube.rotation.set(0.2, 0.7, 0);
      group.add(cube);
      return group;
    }
    let def: Record<string, unknown> = {};
    try {
      def = Items.get(item) as unknown as Record<string, unknown>;
    } catch {
      // not an item: a plain cube
    }
    const color = typeof def.color === "string" ? def.color : "#9a9a9a";
    const shape = SHAPES[String(def.model ?? def.tool ?? "")];
    if (shape) {
      const m = pixelModel(shape, { H: color, D: darker(color), S: "#8a6236" }, 0.035);
      m.rotation.set(0, -0.35, 0.6); // held at an angle, head up and forward
      m.position.set(0, 0.1, 0);
      group.add(m);
      return group;
    }
    const lump = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.22), new THREE.MeshStandardMaterial({ color, roughness: 0.7 }));
    lump.rotation.set(0.2, 0.6, 0);
    group.add(lump);
    return group;
  }
}
