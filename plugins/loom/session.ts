/**
 * Loom's editing session: the model being edited, the mode (object / edit), what's selected, the tool that's
 * following the mouse (G, R, S, E, I, Ctrl+B — like Blender's "modal" tools), and undo. No drawing happens here:
 * the editor window (editor.tsx) draws the session and turns keys and mouse moves into these calls.
 */
import * as M from "./mesh";
import type { Mesh, Vec } from "./mesh";
import * as V from "./voxels";
import type { Cell, VoxelData } from "./voxels";
import * as T from "./texture";
import type { SavedTexture, Texture } from "./texture";
import { cramped, hasUVs, movePaint, padEdges, smartUnwrap } from "./uv";

export type Material = { name: string; color: string; roughness: number; metalness: number };
export type LoomObject = {
  name: string;
  position: Vec;
  rotation: Vec;
  scale: Vec;
  mesh: Mesh;
  mirror: boolean;
  smooth: boolean;
  /** A voxel object keeps its cubes here (its mesh stays empty; it's made from these when drawn). */
  voxels?: VoxelData;
  /** A painted texture (paint mode), drawn with the mesh's UVs. */
  texture?: SavedTexture;
};
export type Brush = { color: string; size: number; hardness: number; opacity: number };
export type VoxelTool = "add" | "erase" | "paint" | "box" | "fill";
export type LoomDoc = { version: 1; materials: Material[]; objects: LoomObject[] };
export type Mode = "object" | "edit" | "paint";
export type SelectMode = "vert" | "edge" | "face";
export type ModalKind = "grab" | "rotate" | "scale" | "extrude" | "inset" | "bevel";
export type Axis = "x" | "y" | "z" | null;
export type Shape = "cube" | "plane" | "cylinder" | "sphere" | "torus" | "voxels";

const SHAPES: Record<Exclude<Shape, "voxels">, () => Mesh> = { cube: () => M.cube(), plane: () => M.plane(), cylinder: () => M.cylinder(), sphere: () => M.uvSphere(), torus: () => M.torus() };
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export function newDoc(): LoomDoc {
  return {
    version: 1,
    materials: [{ name: "Material", color: "#c8c8c8", roughness: 0.6, metalness: 0 }],
    objects: [{ name: "Cube", position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], mesh: M.cube(), mirror: false, smooth: false }],
  };
}

const isVec = (v: unknown) => Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === "number" && Number.isFinite(x));
/** Read a .loom file (an empty file is a new model). */
export function parseDoc(text: string): LoomDoc {
  if (!text.trim()) return newDoc();
  const bad = (why: string) => new Error(`That file isn't a Loom model (${why}).`);
  let j: unknown;
  try {
    j = JSON.parse(text);
  } catch {
    throw bad("it isn't valid JSON");
  }
  const d = j as Partial<LoomDoc>;
  if (!d || !Array.isArray(d.objects)) throw bad("it has no list of objects");
  if (typeof d.version === "number" && d.version > 1) throw new Error("This model was made with a newer Loom. Update Spinneret to open it.");
  if (!Array.isArray(d.materials) || !d.materials.length) throw bad("it has no materials");
  for (const o of d.objects) {
    if (typeof o?.name !== "string" || !isVec(o.position) || !isVec(o.rotation) || !isVec(o.scale)) throw bad("an object is missing its name or transform");
    if (!Array.isArray(o.mesh?.verts) || !Array.isArray(o.mesh?.faces) || !o.mesh.verts.every(isVec)) throw bad(`"${o.name}" has no proper mesh`);
    for (const f of o.mesh.faces) if (!Array.isArray(f?.v) || !f.v.every((x) => Number.isInteger(x) && x >= 0 && x < o.mesh.verts.length)) throw bad(`"${o.name}" has a face that points nowhere`);
    if (o.texture !== undefined && (!Number.isInteger(o.texture?.w) || !Number.isInteger(o.texture?.h) || typeof o.texture?.rgba !== "string" || !T.isWhole(o.texture))) throw bad(`"${o.name}" has a broken texture`);
    if (o.voxels !== undefined && (typeof o.voxels?.size !== "number" || !Array.isArray(o.voxels.palette) || !(o.voxels.size > 0) || !o.voxels.cells || typeof o.voxels.cells !== "object")) throw bad(`"${o.name}" has broken voxels`);
  }
  const num = (v: unknown, or: number) => (typeof v === "number" && Number.isFinite(v) ? v : or);
  const count = d.materials.length;
  /** Leave out what can't be drawn: collapsed faces, UVs that don't fit, materials that don't exist. */
  const repair = (m: Mesh): Mesh => {
    const faces = m.faces.map((f) => ({
      v: f.v,
      mat: Number.isInteger(f.mat) && f.mat >= 0 && f.mat < count ? f.mat : 0,
      ...(Array.isArray(f.uv) && f.uv.length === f.v.length && f.uv.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)) ? { uv: f.uv } : {}),
    }));
    const fixed = { verts: m.verts, faces };
    return faces.some((f) => f.v.length < 3 || new Set(f.v).size !== f.v.length) ? M.compact(fixed) : M.clone(fixed);
  };
  return {
    version: 1,
    materials: d.materials.map((m) => ({ name: String(m.name ?? "Material"), color: String(m.color ?? "#c8c8c8"), roughness: num(m.roughness, 0.6), metalness: num(m.metalness, 0) })),
    objects: d.objects.map((o) => ({
      name: o.name,
      position: [...o.position] as Vec,
      rotation: [...o.rotation] as Vec,
      scale: [...o.scale] as Vec,
      mesh: repair(o.mesh),
      mirror: !!o.mirror,
      smooth: !!o.smooth,
      ...(o.texture ? { texture: { w: o.texture.w, h: o.texture.h, rgba: o.texture.rgba } } : {}),
      ...(o.voxels ? { voxels: { size: o.voxels.size, palette: [...o.voxels.palette], cells: { ...o.voxels.cells } } } : {}),
    })),
  };
}
export const docToText = (d: LoomDoc) => JSON.stringify(d);

/**
 * One step of undo. Meshes, textures and voxels are never changed in place (tools make new ones), so a step only
 * holds on to the old ones: keeping 200 steps of a big painted model costs next to nothing.
 */
type Snap = { doc: LoomDoc; active: number; selectMode: SelectMode; sel: Selection };
type Selection = { verts: Set<number>; edges: Set<string>; faces: Set<number> };
const copyDoc = (d: LoomDoc): LoomDoc => ({ version: d.version, materials: d.materials.map((m) => ({ ...m })), objects: d.objects.map((o) => ({ ...o })) });
const noSel = (): Selection => ({ verts: new Set(), edges: new Set(), faces: new Set() });
const HISTORY = 200;

/** Are two models the same? (Quick: it compares which meshes and textures they use, not every number in them.) */
export function sameDoc(a: LoomDoc, b: LoomDoc): boolean {
  const same = (x: object, y: object) => {
    const p = x as Record<string, unknown>, q = y as Record<string, unknown>;
    return [...new Set([...Object.keys(p), ...Object.keys(q)])].every((k) => p[k] === q[k] || (isVec(p[k]) && isVec(q[k]) && (p[k] as Vec).every((v, i) => v === (q[k] as Vec)[i])));
  };
  return a.materials.length === b.materials.length && a.objects.length === b.objects.length && a.materials.every((m, i) => same(m, b.materials[i])) && a.objects.every((o, i) => same(o, b.objects[i]));
}

type Modal = { kind: ModalKind; axis: Axis; before: Snap; base: LoomDoc; pivot: Vec; viewAxis: Vec; normal?: Vec; faces?: number[]; verts?: number[]; edges?: [number, number][]; value: unknown };

export class LoomSession {
  doc: LoomDoc;
  active = 0;
  mode: Mode = "object";
  selectMode: SelectMode = "vert";
  sel: Selection = noSel();
  modal: Modal | null = null;
  /** Voxel objects in edit mode: what a click does, and the palette colour it uses. */
  voxelTool: VoxelTool = "add";
  voxelColor = 1;
  /** The box tool's first corner (until the second click). */
  boxStart: Cell | null = null;
  /** Paint mode's brush: size is its radius in texture pixels; hardness 1 = a sharp edge. */
  brush: Brush = { color: "#d04040", size: 8, hardness: 0.7, opacity: 1 };
  private texCache: { obj: LoomObject; saved: SavedTexture; tex: Texture } | null = null;
  private strokeBefore: Snap | null = null;
  private past: Snap[] = [];
  private future: Snap[] = [];
  private last = { key: "", at: 0 };
  private listeners = new Set<() => void>();

  constructor(doc: LoomDoc) {
    this.doc = doc;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private emit() {
    for (const l of this.listeners) l();
  }

  /** The model as it is now, safe to hold on to (later changes don't reach it). */
  copy(): LoomDoc {
    return copyDoc(this.doc);
  }
  /** Put another version of the model in (as one undo step). */
  replace(doc: LoomDoc) {
    this.mode = "object";
    this.change(() => {
      this.doc = copyDoc(doc);
      this.active = Math.min(this.active, doc.objects.length - 1);
      this.sel = noSel();
    });
  }

  obj(): LoomObject | null {
    return this.doc.objects[this.active] ?? null;
  }
  mesh(): Mesh | null {
    return this.obj()?.mesh ?? null;
  }

  // ---- history ----
  private snap(): Snap {
    return { doc: copyDoc(this.doc), active: this.active, selectMode: this.selectMode, sel: { verts: new Set(this.sel.verts), edges: new Set(this.sel.edges), faces: new Set(this.sel.faces) } };
  }
  private restore(s: Snap) {
    this.doc = copyDoc(s.doc); // a copy, so the step stays as it was
    this.active = Math.min(s.active, this.doc.objects.length - 1);
    this.selectMode = s.selectMode;
    this.sel = { verts: new Set(s.sel.verts), edges: new Set(s.sel.edges), faces: new Set(s.sel.faces) };
    if (this.mode !== "object" && !this.obj()) this.mode = "object";
    if (this.mode === "paint" && !this.obj()?.texture) this.mode = "object";
    this.boxStart = null;
    this.texCache = null;
    this.clampSelection();
  }
  private remember(s: Snap) {
    this.past.push(s);
    if (this.past.length > HISTORY) this.past.shift();
    this.future = [];
    this.last.key = "";
  }
  /** Finish whatever the mouse is in the middle of. */
  settle() {
    if (this.modal) this.confirm();
    if (this.strokeBefore) this.endStroke();
  }
  /**
   * Run a change as one undo step. If it fails half way, the model goes back to how it was. Quick changes with the
   * same `key` (dragging a colour, typing a number) join into one step.
   */
  private change(fn: () => void, key = "") {
    this.settle();
    const before = this.snap();
    try {
      fn();
      this.keepPaint();
    } catch (e) {
      this.restore(before);
      this.emit();
      throw e;
    }
    const now = Date.now();
    if (!(key && key === this.last.key && now - this.last.at < 500)) this.remember(before);
    this.last = { key, at: now };
    this.emit();
  }
  /** A painted model whose new faces have no place on the texture yet: lay it out again, with its paint. */
  private keepPaint(o = this.obj()) {
    if (o?.texture && !o.voxels && o.mesh.faces.length && !hasUVs(o.mesh)) this.layOut(o);
  }
  private layOut(o: LoomObject) {
    const next = smartUnwrap(o.mesh);
    if (o.texture) o.texture = T.encode(movePaint(T.decode(o.texture), o.mesh, next, (f) => this.doc.materials[o.mesh.faces[f]?.mat ?? 0]?.color ?? "#ffffff"));
    o.mesh = next;
    this.texCache = null;
  }
  /** How many steps undo can go back. */
  get undoSteps() {
    return this.past.length;
  }
  get canUndo() {
    return this.past.length > 0;
  }
  get canRedo() {
    return this.future.length > 0;
  }
  undo() {
    if (this.modal) return this.cancel();
    if (this.strokeBefore) this.endStroke();
    const s = this.past.pop();
    if (!s) return;
    this.last.key = "";
    this.future.push(this.snap());
    this.restore(s);
    this.emit();
  }
  redo() {
    if (this.modal || this.strokeBefore) return;
    const s = this.future.pop();
    if (!s) return;
    this.last.key = "";
    this.past.push(this.snap());
    this.restore(s);
    this.emit();
  }

  // ---- modes and selection ----
  setMode(mode: Mode) {
    this.settle();
    if (mode !== "object" && !this.obj()) return;
    if (mode === "paint") {
      const o = this.obj()!;
      if (o.voxels) return; // voxels are painted with the voxel paint tool
      // painting needs UVs and a texture: make them the first time (or after the shape changed)
      if (!o.mesh.faces.length) return;
      if (!o.texture || cramped(o.mesh))
        this.change(() => {
          if (cramped(o.mesh)) this.layOut(o);
          if (!o.texture) o.texture = T.encode(T.newTexture(256, 256, this.doc.materials[o.mesh.faces[0]?.mat ?? 0]?.color ?? "#ffffff"));
        });
    }
    this.mode = mode;
    this.emit();
  }

  // ---- painting ----
  /** The active object's texture, ready to paint on (null if it has none). */
  texture(): Texture | null {
    const o = this.obj();
    if (!o?.texture) return null;
    if (this.texCache?.obj !== o || this.texCache.saved !== o.texture) this.texCache = { obj: o, saved: o.texture, tex: T.decode(o.texture) };
    return this.texCache.tex;
  }
  private saveTexture() {
    const o = this.obj(), t = this.texture();
    if (!o || !t) return;
    padEdges(t, o.mesh);
    o.texture = T.encode(t);
    this.texCache = { obj: o, saved: o.texture, tex: t };
  }
  /** Unwrap the active object again (after changing its shape). The painting moves with the faces. */
  unwrap() {
    const o = this.obj();
    if (!o || o.voxels || !o.mesh.faces.length) return;
    this.change(() => this.layOut(o));
  }
  /** A brush stroke: begin, paint at UV spots as the mouse moves, end. The whole stroke is one undo step. */
  beginStroke() {
    if (this.mode !== "paint" || !this.texture()) return;
    this.settle();
    this.strokeBefore = this.snap();
  }
  /** `tell`: let the listeners know (leave it out while painting many spots at once, then call changed()). */
  paintAt(uv: [number, number], tell = true) {
    const t = this.texture();
    if (this.mode !== "paint" || !t) return;
    T.dab(t, uv[0], uv[1], this.brush.size, this.brush.color, this.brush.hardness, this.brush.opacity);
    if (tell) this.emit();
  }
  /** Tell the listeners something changed. */
  changed() {
    this.emit();
  }
  endStroke() {
    if (!this.strokeBefore) return;
    this.saveTexture();
    this.remember(this.strokeBefore);
    this.strokeBefore = null;
    this.emit();
  }
  /** Fill one face with the brush colour. */
  fillFace(i: number) {
    const m = this.mesh(), t = this.texture();
    if (this.mode !== "paint" || !m?.faces[i]?.uv || !t) return;
    this.change(() => {
      T.fillPolygon(t, m.faces[i].uv!, this.brush.color);
      this.saveTexture();
    });
  }
  toggleEdit() {
    this.setMode(this.mode === "edit" ? "object" : "edit");
  }
  setActive(i: number) {
    if (i < 0 || i >= this.doc.objects.length || this.mode !== "object") return;
    this.settle();
    if (i !== this.active) this.sel = noSel(); // a selection belongs to its object
    this.active = i;
    this.emit();
  }
  /** The selected vertices, whatever the select mode. */
  selVerts(): number[] {
    const m = this.mesh();
    if (!m) return [];
    if (this.selectMode === "vert") return [...this.sel.verts];
    if (this.selectMode === "edge") return [...new Set([...this.sel.edges].flatMap((k) => k.split(",").map(Number)))];
    return M.vertsOfFaces(m, [...this.sel.faces]);
  }
  /** Faces that are selected (in vertex or edge mode: faces whose corners are all selected). */
  selFaces(): number[] {
    const m = this.mesh();
    if (!m) return [];
    if (this.selectMode === "face") return [...this.sel.faces];
    const vs = new Set(this.selVerts());
    return m.faces.map((f, i) => (f.v.every((v) => vs.has(v)) ? i : -1)).filter((i) => i >= 0);
  }
  /** Edges that are selected (in vertex or face mode: edges with both ends selected). */
  selEdges(): [number, number][] {
    const m = this.mesh();
    if (!m) return [];
    if (this.selectMode === "edge") return [...this.sel.edges].map((k) => k.split(",").map(Number) as [number, number]);
    const vs = new Set(this.selVerts());
    return M.edges(m).filter(([a, b]) => vs.has(a) && vs.has(b));
  }
  setSelectMode(mode: SelectMode) {
    if (mode === this.selectMode) return;
    const m = this.mesh();
    const verts = new Set(this.selVerts());
    this.selectMode = mode;
    this.sel = noSel();
    if (m) {
      if (mode === "vert") this.sel.verts = verts;
      if (mode === "edge") for (const [a, b] of M.edges(m)) if (verts.has(a) && verts.has(b)) this.sel.edges.add(M.edgeKey(a, b));
      if (mode === "face") m.faces.forEach((f, i) => f.v.every((v) => verts.has(v)) && this.sel.faces.add(i));
    }
    this.emit();
  }
  /** Select a vertex, edge ("a,b") or face. With `add` (Shift), it toggles it and keeps the rest. */
  select(kind: SelectMode, id: number | string, add = false) {
    if (kind !== this.selectMode) this.setSelectMode(kind);
    const set = (kind === "vert" ? this.sel.verts : kind === "edge" ? this.sel.edges : this.sel.faces) as Set<number | string>;
    if (!add) {
      set.clear();
      set.add(id);
    } else if (set.has(id)) set.delete(id);
    else set.add(id);
    this.emit();
  }
  selectNone() {
    this.sel = noSel();
    this.emit();
  }
  selectAll() {
    const m = this.mesh();
    if (!m) return;
    this.sel = noSel();
    if (this.selectMode === "vert") m.verts.forEach((_, i) => this.sel.verts.add(i));
    if (this.selectMode === "edge") for (const [a, b] of M.edges(m)) this.sel.edges.add(M.edgeKey(a, b));
    if (this.selectMode === "face") m.faces.forEach((_, i) => this.sel.faces.add(i));
    this.emit();
  }
  /** A: select everything, or nothing if something is selected. */
  toggleAll() {
    if (this.selVerts().length) this.selectNone();
    else this.selectAll();
  }
  private selectVerts(vs: number[]) {
    this.sel = noSel();
    this.selectMode = "vert";
    for (const v of vs) this.sel.verts.add(v);
  }
  private selectFaces(fs: number[]) {
    this.sel = { verts: new Set(), edges: new Set(), faces: new Set(fs) };
    this.selectMode = "face";
  }
  private clampSelection() {
    const m = this.mesh();
    const nv = m?.verts.length ?? 0, nf = m?.faces.length ?? 0;
    this.sel.verts = new Set([...this.sel.verts].filter((v) => v < nv));
    this.sel.faces = new Set([...this.sel.faces].filter((f) => f < nf));
    const valid = new Set(m ? M.edges(m).map(([a, b]) => M.edgeKey(a, b)) : []);
    this.sel.edges = new Set([...this.sel.edges].filter((e) => valid.has(e)));
  }

  // ---- tools that follow the mouse ----
  /** Start G / R / S / E / I / Ctrl+B. `viewAxis`: the direction the camera looks (R turns round it unless an axis is locked). */
  begin(kind: ModalKind, opts: { viewAxis?: Vec } = {}) {
    this.settle();
    const o = this.obj();
    if (!o) return;
    const before = this.snap();
    const edit = this.mode === "edit";
    if (edit && (o.voxels || !this.selVerts().length)) return;
    const modal: Modal = { kind, axis: null, before, base: copyDoc(this.doc), pivot: edit ? M.centerOf(o.mesh, this.selVerts()) : [...o.position] as Vec, viewAxis: opts.viewAxis ?? [0, 0, -1], value: null };
    if (!edit && (kind === "extrude" || kind === "inset" || kind === "bevel")) return;
    if (kind === "extrude") {
      const faces = this.selFaces();
      if (!faces.length) return;
      const r = M.extrudeFaces(o.mesh, faces, 0);
      o.mesh = r.mesh;
      modal.base = copyDoc(this.doc);
      modal.normal = r.normal;
      modal.verts = r.verts;
      modal.faces = r.faces;
      this.selectFaces(r.faces);
    }
    if (kind === "inset") modal.faces = this.selFaces();
    if (kind === "bevel") modal.edges = this.selEdges();
    if ((kind === "inset" && !modal.faces?.length) || (kind === "bevel" && !modal.edges?.length)) return;
    this.modal = modal;
    this.emit();
  }
  /** X / Y / Z while a tool runs: lock it to that axis (again to unlock). */
  setAxis(axis: Axis) {
    if (!this.modal) return;
    this.modal.axis = this.modal.axis === axis ? null : axis;
    this.update(this.modal.value as never);
  }
  /** The tool's amount from the mouse: grab → an offset [x, y, z]; rotate → an angle (radians); scale → a factor; extrude → a distance; inset → 0–1; bevel → a width. */
  update(value: Vec | number) {
    const md = this.modal;
    if (!md || value === null || value === undefined) return;
    if (Array.isArray(value) ? !isVec(value) : !Number.isFinite(value)) return; // never let a bad number into the model
    md.value = value;
    this.doc = copyDoc(md.base);
    const o = this.obj()!;
    const edit = this.mode === "edit";
    const ax = md.axis ? ({ x: 0, y: 1, z: 2 } as const)[md.axis] : -1;
    const verts = edit ? (md.kind === "extrude" ? md.verts! : this.selVerts()) : [];
    switch (md.kind) {
      case "grab": {
        const d = [...(value as Vec)] as Vec;
        if (ax >= 0) for (let k = 0; k < 3; k++) if (k !== ax) d[k] = 0;
        if (edit) o.mesh = M.translate(o.mesh, verts, d);
        else o.position = [o.position[0] + d[0], o.position[1] + d[1], o.position[2] + d[2]];
        break;
      }
      case "rotate": {
        const axis: Vec = ax === 0 ? [1, 0, 0] : ax === 1 ? [0, 1, 0] : ax === 2 ? [0, 0, 1] : md.viewAxis;
        const a = value as number;
        if (edit) o.mesh = M.rotate(o.mesh, verts, axis, a, md.pivot);
        else o.rotation = M.turn(o.rotation, axis, a);
        break;
      }
      case "scale": {
        const f = value as number;
        const s: Vec = ax >= 0 ? ([1, 1, 1].map((x, k) => (k === ax ? f : x)) as Vec) : [f, f, f];
        if (edit) o.mesh = M.scale(o.mesh, verts, s, md.pivot);
        else o.scale = [o.scale[0] * s[0], o.scale[1] * s[1], o.scale[2] * s[2]];
        break;
      }
      case "extrude":
        o.mesh = M.translate(o.mesh, md.verts!, md.normal!.map((x) => x * (value as number)) as Vec);
        break;
      case "inset": {
        const r = M.insetFaces(o.mesh, md.faces!, Math.min(0.95, Math.max(0, value as number)));
        o.mesh = r.mesh;
        this.selectFaces(r.faces);
        break;
      }
      case "bevel":
        o.mesh = M.bevelEdges(o.mesh, md.edges!, Math.max(0.001, value as number));
        this.sel = noSel();
        break;
    }
    this.emit();
  }
  /** Enter or left click: keep what the tool did (one undo step). A tool that hasn't done anything leaves nothing behind. */
  confirm() {
    const md = this.modal;
    if (!md) return;
    if (md.value === null || (md.kind === "extrude" && md.value === 0)) return this.cancel();
    this.modal = null;
    this.remember(md.before);
    this.keepPaint();
    this.clampSelection();
    this.emit();
  }
  /** Esc or right click: put everything back as it was, selection too. */
  cancel() {
    const md = this.modal;
    if (!md) return;
    this.modal = null;
    this.restore(md.before);
    this.emit();
  }

  // ---- one-step tools ----
  /** Ctrl+R: cut a loop across the ring of quads that starts at this edge. */
  loopCut(edge: [number, number], t = 0.5) {
    const o = this.obj();
    if (!o || this.mode !== "edit") return;
    this.change(() => {
      const r = M.loopCut(o.mesh, edge, t);
      o.mesh = r.mesh;
      this.selectVerts(r.verts);
    });
  }
  /** M: merge the selected vertices at their middle. */
  merge() {
    const o = this.obj();
    if (!o || this.mode !== "edit" || this.selVerts().length < 2) return;
    this.change(() => {
      o.mesh = M.mergeAtCenter(o.mesh, this.selVerts());
      this.selectNone();
    });
  }
  /** X / Delete: in edit mode delete the selected faces (or the faces using the selected vertices or edges); in object mode the object. */
  deleteSelected() {
    if (this.mode === "object") return this.deleteObject();
    const o = this.obj();
    if (!o || this.mode !== "edit" || !this.selVerts().length) return;
    this.change(() => {
      if (this.selectMode === "vert") o.mesh = M.deleteVerts(o.mesh, this.selVerts());
      else if (this.selectMode === "face") o.mesh = M.deleteFaces(o.mesh, [...this.sel.faces]);
      else {
        const es = new Set(this.sel.edges);
        o.mesh = M.deleteFaces(o.mesh, o.mesh.faces.map((f, i) => (f.v.some((v, k) => es.has(M.edgeKey(v, f.v[(k + 1) % f.v.length]))) ? i : -1)).filter((i) => i >= 0));
      }
      this.selectNone();
    });
  }
  /** Make the faces point outwards again. */
  recalcNormals() {
    const o = this.obj();
    if (!o || o.voxels) return;
    this.change(() => (o.mesh = M.recalcNormals(o.mesh)));
  }
  /** Shift+A: a new object in object mode, or a new part of the mesh in edit mode. */
  add(shape: Shape) {
    if (shape === "voxels") {
      if (this.mode !== "object") this.setMode("object");
      this.change(() => {
        this.doc.objects.push({ name: this.uniqueName("Voxels"), position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], mesh: { verts: [], faces: [] }, mirror: false, smooth: false, voxels: V.setCells(V.newVoxels(), [[0, 0, 0]], 1) });
        this.sel = noSel();
        this.active = this.doc.objects.length - 1;
      });
      return;
    }
    const make = SHAPES[shape];
    if (!make) return;
    if (this.mode === "paint") this.setMode("object");
    this.change(() => {
      const piece = make();
      if (this.mode === "edit" && this.obj() && !this.obj()!.voxels) {
        const o = this.obj()!;
        const base = o.mesh.verts.length;
        o.mesh = { verts: [...o.mesh.verts, ...piece.verts], faces: [...o.mesh.faces, ...piece.faces.map((f) => ({ v: f.v.map((x) => x + base), mat: f.mat }))] };
        this.selectVerts(piece.verts.map((_, i) => base + i));
      } else {
        this.doc.objects.push({ name: this.uniqueName(cap(shape)), position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], mesh: piece, mirror: false, smooth: shape === "sphere" || shape === "torus" || shape === "cylinder" });
        this.sel = noSel();
        this.active = this.doc.objects.length - 1;
      }
    });
  }
  private uniqueName(base: string) {
    const names = new Set(this.doc.objects.map((o) => o.name));
    if (!names.has(base)) return base;
    for (let i = 1; ; i++) {
      const n = `${base}.${String(i).padStart(3, "0")}`;
      if (!names.has(n)) return n;
    }
  }
  /** Shift+D: a copy of the object. */
  duplicateObject() {
    const o = this.obj();
    if (!o || this.mode !== "object") return;
    this.change(() => {
      const copy: LoomObject = { ...o };
      copy.name = this.uniqueName(o.name.replace(/\.\d{3}$/, ""));
      this.doc.objects.push(copy);
      this.sel = noSel();
      this.active = this.doc.objects.length - 1;
    });
  }
  deleteObject() {
    if (!this.obj()) return;
    this.change(() => {
      this.doc.objects.splice(this.active, 1);
      this.sel = noSel();
      this.active = Math.min(this.active, this.doc.objects.length - 1);
    });
  }

  // ---- voxel objects ----

  /** A click on a voxel object in edit mode: `cell` is the voxel clicked (none on the ground), `place` the empty cell in front of the face clicked. */
  voxelClick(hit: { cell: Cell | null; place: Cell }) {
    const o = this.obj();
    if (!o?.voxels || this.mode !== "edit") return;
    const v = o.voxels, mirror = o.mirror, color = this.voxelColor;
    const set = (next: VoxelData) => this.change(() => (o.voxels = next));
    switch (this.voxelTool) {
      case "add":
        return set(V.setCells(v, [hit.place], color, mirror));
      case "erase":
        if (hit.cell) set(V.setCells(v, [hit.cell], null, mirror));
        return;
      case "paint":
        if (hit.cell) set(V.paintCells(v, [hit.cell], color, mirror));
        return;
      case "fill":
        if (hit.cell) set(V.fill(v, hit.cell, color, mirror));
        return;
      case "box":
        if (!this.boxStart) {
          this.boxStart = [...hit.place] as Cell;
          this.emit();
          return;
        }
        {
          const a = this.boxStart;
          this.boxStart = null;
          set(V.setCells(v, V.boxCells(a, hit.place), color, mirror));
        }
        return;
    }
  }
  setVoxelTool(t: VoxelTool) {
    this.voxelTool = t;
    this.boxStart = null;
    this.emit();
  }
  setVoxelColor(i: number) {
    this.voxelColor = i;
    this.emit();
  }
  setPaletteColor(i: number, color: string) {
    const o = this.obj();
    if (!o?.voxels || i < 0 || i >= o.voxels.palette.length) return;
    this.change(() => {
      const palette = [...o.voxels!.palette];
      palette[i] = color;
      o.voxels = { ...o.voxels!, palette };
    }, `palette ${i}`);
  }
  /** A new palette colour (up to 255). Returns its index. */
  addPaletteColor(color: string): number {
    const o = this.obj();
    if (!o?.voxels || o.voxels.palette.length >= 255) return -1;
    this.change(() => (o.voxels = { ...o.voxels!, palette: [...o.voxels!.palette, color] }));
    return o.voxels.palette.length - 1;
  }
  setVoxelSize(size: number) {
    const o = this.obj();
    if (!o?.voxels || !(size > 0)) return;
    this.change(() => (o.voxels = { ...o.voxels!, size }));
  }
  /** Put a .vox model in as a new voxel object. */
  importVox(bytes: Uint8Array, name = "Imported") {
    const voxels = V.importVox(bytes);
    if (this.mode !== "object") this.setMode("object");
    this.change(() => {
      this.doc.objects.push({ name: this.uniqueName(name), position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], mesh: { verts: [], faces: [] }, mirror: false, smooth: false, voxels });
        this.sel = noSel();
      this.active = this.doc.objects.length - 1;
    });
  }

  // ---- properties ----
  setObject(p: Partial<Omit<LoomObject, "mesh">>) {
    const o = this.obj();
    if (!o) return;
    for (const v of [p.position, p.rotation, p.scale]) if (v && !isVec(v)) return;
    this.change(() => Object.assign(o, p), `object ${this.active} ${Object.keys(p)}`);
  }
  addMaterial(name = "Material", color = "#c8c8c8"): number {
    this.change(() => this.doc.materials.push({ name, color, roughness: 0.6, metalness: 0 }));
    return this.doc.materials.length - 1;
  }
  setMaterial(i: number, p: Partial<Material>) {
    if (!this.doc.materials[i]) return;
    this.change(() => Object.assign(this.doc.materials[i], p), `material ${i} ${Object.keys(p)}`);
  }
  /** Give the selected faces a material (in object mode: the whole object). */
  assignMaterial(i: number) {
    const o = this.obj();
    if (!o || !this.doc.materials[i]) return;
    const faces = this.mode === "edit" ? this.selFaces() : o.mesh.faces.map((_, k) => k);
    if (!faces.length) return;
    this.change(() => (o.mesh = M.setMaterial(o.mesh, faces, i)));
  }
}
