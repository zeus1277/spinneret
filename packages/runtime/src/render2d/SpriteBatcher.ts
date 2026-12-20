import * as THREE from "three";
import { Node } from "../Node";
import { Node2D, elevationOf } from "../nodes2d/Node2D";
import { Sprite2D } from "../nodes2d/Sprite2D";
import { parallaxCopies } from "../nodes2d/Parallax2D";
import { TileMapLayer } from "../tiles/TileMapLayer";

/** Something in the 2D pass that draws itself (tilemaps, particles) but takes its turn in the sprite order. */
export interface CustomDrawable2D extends Node2D {
  prepareDraw(): void;
  setRenderOrder(order: number): void;
}
export function isCustomDrawable(n: Node): n is CustomDrawable2D {
  const d = n as Partial<CustomDrawable2D>;
  return n instanceof Node2D && typeof d.prepareDraw === "function" && typeof d.setRenderOrder === "function";
}
/** One row of a tilemap drawn under a Y Sort parent. */
export type TileRowDrawable = { rowY: number; layer: TileMapLayer; prepareDraw(): void; setRenderOrder(order: number): void };
export type Drawable = Sprite2D | CustomDrawable2D | TileRowDrawable;

export const MAX_TEXTURES = 8;
export const MAX_SPRITES = 4096;

/**
 * Every visible sprite in the order it should be drawn: lower zIndex first (children add
 * their parent's zIndex, like Godot), ties broken by tree order; ySort parents order their
 * children by height on screen.
 */
export function collectSprites(root: Node): Sprite2D[] {
  return collectDrawables(root).filter((d): d is Sprite2D => d instanceof Sprite2D);
}

/** Sprites and tilemaps together, in the order they're drawn. */
export function collectDrawables(root: Node): Drawable[] {
  const out: { s: Drawable; z: number; i: number }[] = [];
  let order = 0;
  const visit = (n: Node, z: number) => {
    if (n instanceof Node2D) {
      if (!n.visible) return;
      z += n.zIndex;
      if (n instanceof Sprite2D) {
        if (n.textureObject) out.push({ s: n, z, i: order++ });
      } else if (n instanceof TileMapLayer) {
        // Under a Y Sort parent a tilemap is drawn row by row (see below); otherwise as one piece.
        const rows = n.parent instanceof Node2D && n.parent.ySort;
        n.setRowMode(rows);
        if (!rows) out.push({ s: n, z, i: order++ });
      } else if (isCustomDrawable(n)) out.push({ s: n, z, i: order++ });
    }
    if (!(n instanceof Node2D && n.ySort)) {
      for (const c of n.children) visit(c, z);
      return;
    }
    // Y Sort: children and every tilemap row, by ground y, then elevation (rows before things standing on them).
    type Entry = { y: number; elev: number; rank: number; i: number; node?: Node; row?: TileRowDrawable };
    const entries: Entry[] = [];
    n.children.forEach((c, i) => {
      if (c instanceof TileMapLayer && c.visible) {
        const elev = elevationOf(c);
        for (const row of c.rowDrawables()) entries.push({ y: row.rowY, elev, rank: 0, i, row });
      }
      entries.push({ y: yOf(c), elev: elevationOf(c), rank: 1, i, node: c });
    });
    entries.sort((a, b) => a.y - b.y || a.elev - b.elev || a.rank - b.rank || a.i - b.i);
    for (const e of entries) {
      if (e.node) visit(e.node, z);
      else out.push({ s: e.row!, z: z + (e.row!.layer.zIndex ?? 0), i: order++ });
    }
  };
  visit(root, 0);
  out.sort((a, b) => a.z - b.z || a.i - b.i);
  return out.map((e) => e.s);
}

function yOf(n: Node): number {
  return n instanceof Node2D ? n.globalPosition.y : 0;
}


export type Batch = { textures: THREE.Texture[]; start: number; count: number };

/** Group sprites, in order, into as few draws as possible (up to 8 images per draw, like Pixi). */
export function planBatches(sprites: Sprite2D[], opts: { maxTextures?: number; maxSprites?: number } = {}): Batch[] {
  const maxT = opts.maxTextures ?? MAX_TEXTURES;
  const maxS = opts.maxSprites ?? MAX_SPRITES;
  const batches: Batch[] = [];
  let cur: Batch | null = null;
  sprites.forEach((s, i) => {
    const t = s.textureObject!;
    const needsNew = !cur || cur.count >= maxS || (!cur.textures.includes(t) && cur.textures.length >= maxT);
    if (needsNew) {
      cur = { textures: [], start: i, count: 0 };
      batches.push(cur);
    }
    if (!cur!.textures.includes(t)) cur!.textures.push(t);
    cur!.count++;
  });
  return batches;
}

const vertexShader = /* glsl */ `
  attribute float texIndex;
  attribute vec4 tint;
  varying vec2 vUv;
  varying vec4 vTint;
  varying float vTex;
  void main() {
    vUv = uv;
    vTint = tint;
    vTex = texIndex;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D textures[${MAX_TEXTURES}];
  varying vec2 vUv;
  varying vec4 vTint;
  varying float vTex;
  vec4 pick() {
    int i = int(vTex + 0.5);
    ${Array.from({ length: MAX_TEXTURES }, (_, i) => `if (i == ${i}) return texture2D(textures[${i}], vUv);`).join("\n    ")}
    return vec4(0.0);
  }
  void main() {
    vec4 c = pick() * vTint;
    if (c.a < 0.01) discard;
    gl_FragColor = c;
    #include <colorspace_fragment>
  }
`;

const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
blank.needsUpdate = true;

function makeMesh(): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const g = new THREE.BufferGeometry();
  const n = MAX_SPRITES * 4;
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute("tint", new THREE.BufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute("texIndex", new THREE.BufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage));
  const idx = new Uint32Array(MAX_SPRITES * 6);
  for (let i = 0; i < MAX_SPRITES; i++) idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  const m = new THREE.ShaderMaterial({
    uniforms: { textures: { value: Array.from({ length: MAX_TEXTURES }, () => blank) } },
    vertexShader,
    fragmentShader,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  return mesh;
}

const corner = new THREE.Vector3();
const color = new THREE.Color();

/** Draws all Sprite2D nodes in a few big draw calls. The Viewport calls update() every frame. */
export class SpriteBatcher {
  readonly group = new THREE.Group();
  private meshes: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[] = [];

  update(root: Node): void {
    let order = 0;
    let used = 0;
    let run: Sprite2D[] = [];
    let offs: { x: number; y: number }[] = [];
    // Sprites between two tilemaps are batched together; tilemaps get their own slot in the order.
    const flush = () => {
      for (const batch of planBatches(run)) {
        let mesh = this.meshes[used];
        if (!mesh) {
          mesh = makeMesh();
          this.meshes.push(mesh);
          this.group.add(mesh);
        }
        used++;
        mesh.visible = true;
        mesh.renderOrder = order++;
        const texs = mesh.material.uniforms.textures.value as THREE.Texture[];
        for (let t = 0; t < MAX_TEXTURES; t++) texs[t] = batch.textures[t] ?? blank;
        this.fill(mesh.geometry, run, offs, batch);
      }
      run = [];
      offs = [];
    };
    for (const d of collectDrawables(root)) {
      if (d instanceof Sprite2D && d.shader) d.prepareDraw(); // a shaded sprite draws itself (or hides its mesh)
      if (d instanceof Sprite2D && !d.usesShader()) {
        // A sprite inside a repeating Parallax2D is drawn once per copy.
        const lift = elevationOf(d);
        for (const o of parallaxCopies(d)) {
          run.push(d);
          offs.push(lift ? { x: o.x, y: o.y - lift } : o);
        }
      }
      else {
        flush();
        if (!(d instanceof Sprite2D)) d.prepareDraw();
        d.setRenderOrder(order++);
      }
    }
    flush();
    for (let b = used; b < this.meshes.length; b++) this.meshes[b].visible = false;
  }

  private fill(g: THREE.BufferGeometry, sprites: Sprite2D[], offs: { x: number; y: number }[], batch: Batch) {
    const pos = g.getAttribute("position") as THREE.BufferAttribute;
    const uv = g.getAttribute("uv") as THREE.BufferAttribute;
    const tint = g.getAttribute("tint") as THREE.BufferAttribute;
    const ti = g.getAttribute("texIndex") as THREE.BufferAttribute;
    for (let k = 0; k < batch.count; k++) {
      const s = sprites[batch.start + k];
      const off = offs[batch.start + k] ?? { x: 0, y: 0 };
      s.object3d.updateWorldMatrix(true, false);
      const m = s.object3d.matrixWorld;
      const r = s.localRect();
      const { u0, v0, u1, v1 } = s.frameUV();
      const [ul, ur] = s.flipH ? [u1, u0] : [u0, u1];
      // Images are stored bottom-up (flipY), so image-space v turns into 1 - v.
      const [vt, vb] = s.flipV ? [1 - v1, 1 - v0] : [1 - v0, 1 - v1];
      const xs = [r.x, r.x + r.w, r.x + r.w, r.x];
      const ys = [r.y, r.y, r.y + r.h, r.y + r.h];
      const us = [ul, ur, ur, ul];
      const vs = [vt, vt, vb, vb];
      color.set(s.modulate);
      const a = Number(s.opacity);
      const alpha = Number.isFinite(a) ? Math.min(1, Math.max(0, a)) : 1;
      const tex = batch.textures.indexOf(s.textureObject!);
      for (let c = 0; c < 4; c++) {
        const v = k * 4 + c;
        corner.set(xs[c], ys[c], 0).applyMatrix4(m);
        pos.setXYZ(v, corner.x + off.x, corner.y + off.y, 0);
        uv.setXY(v, us[c], vs[c]);
        tint.setXYZW(v, color.r, color.g, color.b, alpha);
        ti.setX(v, tex);
      }
    }
    g.setDrawRange(0, batch.count * 6);
    for (const a of [pos, uv, tint, ti]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, batch.count * 4 * a.itemSize);
      a.needsUpdate = true;
    }
  }

  dispose(): void {
    for (const m of this.meshes) {
      m.geometry.dispose();
      m.material.dispose();
    }
    this.meshes = [];
    this.group.clear();
  }
}
