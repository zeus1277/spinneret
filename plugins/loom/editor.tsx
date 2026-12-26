/**
 * Loom's window: a Blender-style modeller for .loom files. The work happens in session.ts (and mesh.ts); this file
 * draws the session with three.js and turns keys and the mouse into session calls.
 *
 * Keys (as in Blender): Tab edit mode · 1 2 3 vertex / edge / face · click select, Shift+click add · A all/none ·
 * G move · R rotate · S scale (then X Y Z to lock an axis; click or Enter keeps it, right click or Esc cancels) ·
 * E extrude · I inset · Ctrl+B bevel · Ctrl+R loop cut · M merge · X / Delete delete · Shift+A add · Shift+D copy ·
 * Ctrl+Z / Ctrl+Shift+Z undo / redo · Ctrl+S save. View: middle-drag or Alt+drag orbit, add Shift to pan,
 * wheel zoom, numpad 1 / 3 / 7 front / side / top, Home shows everything, Alt+Z see (and select) through the model.
 * Voxel models (Shift+A → Voxel model): in edit mode a click adds, erases or paints cubes with the chosen tool.
 * Paint mode (P): paint straight onto the model; [ and ] change the brush size.
 */
import { useEffect, useReducer, useRef, useState } from "react";
import * as THREE from "three";
import type { FileEditorProps } from "@engine/editor";
import * as M from "./mesh";
import { LoomSession, docToText, newDoc, parseDoc, sameDoc, type LoomDoc, type LoomObject, type ModalKind, type Shape, type VoxelTool } from "./session";
import { applyTransform, exportGLB, geometryOf, materialsFor, materialsOf, refreshTexture } from "./export";
import * as Recovery from "./recovery";
import type { Texture } from "./texture";
import type { Cell } from "./voxels";
import { addToBlocksFile, toGameBlock } from "./game";

const ORANGE = new THREE.Color("#ffa133");
const shapes: Shape[] = ["cube", "plane", "cylinder", "sphere", "torus", "voxels"];
const shapeName = (sh: Shape) => (sh === "voxels" ? "Voxel model" : sh[0].toUpperCase() + sh.slice(1));
const VOXEL_TOOLS: [VoxelTool, string, string][] = [
  ["add", "Add", "Click a cube's side to add one there (or the ground to start)"],
  ["erase", "Erase", "Click a cube to remove it"],
  ["paint", "Paint", "Click a cube to give it the chosen colour"],
  ["box", "Box", "Click two corners to fill a box with the chosen colour"],
  ["fill", "Fill", "Click a cube to recolour all the touching cubes of its colour"],
];
/** Is a UV point inside a face's UV corners? */
function inside(p: [number, number], poly: [number, number][]) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
const HINT: Record<ModalKind, string> = {
  grab: "Move: drag the mouse · X Y Z lock an axis · click or Enter keeps it · right click or Esc cancels",
  rotate: "Rotate: circle the mouse round the middle · X Y Z lock an axis",
  scale: "Scale: move the mouse away from or toward the middle · X Y Z lock an axis",
  extrude: "Extrude: move the mouse to pull the faces out",
  inset: "Inset: move the mouse toward the middle",
  bevel: "Bevel: move the mouse away from the middle to widen it",
};

/** A number box you can type in freely: the model follows while it's a real number, and a half-typed one changes nothing. */
function NumberBox({ value, step, onValue }: { value: number; step: number; onValue(v: number): void }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <input
      type="number"
      step={step}
      value={text ?? value}
      onChange={(e) => {
        setText(e.target.value);
        const v = parseFloat(e.target.value);
        if (Number.isFinite(v)) onValue(v);
      }}
      onBlur={() => setText(null)}
    />
  );
}

/** A simple Blender-like orbit camera. */
class Orbit {
  target = new THREE.Vector3();
  yaw = Math.PI / 4;
  pitch = 0.5;
  dist = 8;
  constructor(public cam: THREE.PerspectiveCamera) {
    this.apply();
  }
  apply() {
    const c = Math.cos(this.pitch);
    this.cam.position.set(this.target.x + Math.sin(this.yaw) * c * this.dist, this.target.y + Math.sin(this.pitch) * this.dist, this.target.z + Math.cos(this.yaw) * c * this.dist);
    this.cam.lookAt(this.target);
  }
  orbit(dx: number, dy: number) {
    this.yaw -= dx * 0.008;
    this.pitch = Math.max(-1.55, Math.min(1.55, this.pitch + dy * 0.008));
    this.apply();
  }
  pan(dx: number, dy: number) {
    const k = this.dist * 0.0016;
    const right = new THREE.Vector3().setFromMatrixColumn(this.cam.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(this.cam.matrixWorld, 1);
    this.target.addScaledVector(right, -dx * k).addScaledVector(up, dy * k);
    this.apply();
  }
  zoom(delta: number) {
    this.dist = Math.max(0.3, Math.min(400, this.dist * Math.exp(delta * 0.001)));
    this.apply();
  }
  view(yaw: number, pitch: number) {
    this.yaw = yaw;
    this.pitch = pitch;
    this.apply();
  }
}

export function LoomEditor({ path, active, readText, writeText, writeBytes, setDirty }: FileEditorProps) {
  const [session, setSession] = useState<LoomSession | null>(null);
  const [error, setError] = useState("");
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const [addOpen, setAddOpen] = useState(false);
  const [loopMode, setLoopMode] = useState(false);
  const [status, setStatus] = useState("");
  const [paintTool, setPaintTool] = useState<"brush" | "fill">("brush");
  const paintToolRef = useRef<"brush" | "fill">("brush");
  paintToolRef.current = paintTool;
  const voxFile = useRef<HTMLInputElement>(null);
  const [send, setSend] = useState({ name: "", kind: "block" as "block" | "blueprint", tool: "pick", tier: 0 });
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<{ draw(): void; pickAt(x: number, y: number, add: boolean): void; edgeAt(x: number, y: number): [number, number] | null; viewDir(): M.Vec; frame(): void } | null>(null);
  const loopRef = useRef(false);
  const saveRef = useRef<() => Promise<void>>(async () => {});
  const toggleXray = () => {
    xrayRef.current = !xrayRef.current;
    setXray(xrayRef.current);
    view.current?.draw();
  };
  const toolRef = useRef<(kind: ModalKind) => void>(() => {});
  /** The model as it was last saved, and a fingerprint of the file on disk. */
  const saved = useRef<LoomDoc | null>(null);
  const disk = useRef("");
  const dirty = useRef(false);
  const saving = useRef<Promise<void>>(Promise.resolve());
  const activeRef = useRef(active);
  activeRef.current = active;
  const [rescue, setRescue] = useState<Recovery.Rescue | null>(null);
  const [xray, setXray] = useState(false);
  const xrayRef = useRef(false);

  // load the file
  useEffect(() => {
    let live = true;
    setError("");
    setRescue(null);
    void (async () => {
      try {
        // A file that can't be read is an error, never an empty model: saving that would wipe the real one.
        const text = await readText(path);
        const doc = text.trim() ? parseDoc(text) : newDoc();
        const found = await Recovery.find(path, text);
        if (!live) return;
        const next = new LoomSession(doc);
        saved.current = next.copy();
        disk.current = Recovery.fingerprint(text);
        dirty.current = false;
        setSession(next);
        setRescue(found);
      } catch (e) {
        if (live) setError(`Couldn't open this model. The file hasn't been touched. ${(e as Error).message}`);
      }
    })();
    return () => void (live = false);
  }, [path]);

  const showDirty = (on: boolean) => {
    if (dirty.current === on) return;
    dirty.current = on;
    setDirty(on);
  };
  useEffect(() => {
    if (!session) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const rescueCopy = () => {
      timer = undefined;
      if (dirty.current) void Recovery.keep(path, { base: disk.current, text: docToText(session.doc), at: Date.now() });
    };
    const stop = session.subscribe(() => {
      // only changes to the model count as unsaved (selecting things doesn't)
      showDirty(!sameDoc(session.doc, saved.current!));
      if (dirty.current) timer ??= setTimeout(rescueCopy, 3000);
      redraw();
      view.current?.draw();
    });
    // closing the window or going to another page: ask first, and keep a copy either way
    const leaving = (e: BeforeUnloadEvent) => {
      if (!dirty.current) return;
      rescueCopy();
      e.preventDefault();
    };
    window.addEventListener("beforeunload", leaving);
    return () => {
      stop();
      clearTimeout(timer);
      rescueCopy();
      window.removeEventListener("beforeunload", leaving);
    };
  }, [session]);

  const saveNow = async () => {
    if (!session) return;
    session.settle();
    const doc = session.copy(), text = docToText(doc);
    try {
      const now = await readText(path).catch(() => null);
      if (now !== null && Recovery.fingerprint(now) !== disk.current && !window.confirm(`${path} was changed outside Loom since you opened it. Save over it with your version?`)) return setStatus("Not saved: the file was changed outside Loom.");
      setStatus("Saving…");
      await writeText(path, text);
    } catch (e) {
      return setStatus(`⚠ NOT saved: ${(e as Error).message}. Your work is still here; try again.`);
    }
    saved.current = doc;
    disk.current = Recovery.fingerprint(text);
    showDirty(!sameDoc(session.doc, doc));
    setRescue(null);
    void Recovery.forget(path);
    const glb = path.replace(/\.loom$/i, ".glb");
    try {
      await writeBytes(glb, await exportGLB(doc));
      setStatus(`Saved, and exported ${glb.split("/").pop()} for your scenes`);
    } catch (e) {
      setStatus(`⚠ Saved, but the .glb couldn't be exported: ${(e as Error).message}`);
    }
  };
  /** One save at a time, in order. */
  const save = () => (saving.current = saving.current.then(saveNow));

  saveRef.current = save;

  // the 3D view
  useEffect(() => {
    if (!session || !host.current) return;
    const el = host.current;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#2b2d31");
    scene.add(new THREE.HemisphereLight("#e8f0ff", "#3a3530", 1.6));
    const sun = new THREE.DirectionalLight("#ffffff", 1.8);
    sun.position.set(4, 8, 5);
    scene.add(sun);
    const grid = new THREE.GridHelper(20, 20, "#5a5d66", "#3c3e44");
    scene.add(grid);
    const axes = new THREE.Group();
    axes.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-10, 0.001, 0), new THREE.Vector3(10, 0.001, 0)]), new THREE.LineBasicMaterial({ color: "#c0504d" })));
    axes.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.001, -10), new THREE.Vector3(0, 0.001, 10)]), new THREE.LineBasicMaterial({ color: "#6a9a3a" })));
    scene.add(axes);
    const cam = new THREE.PerspectiveCamera(50, 1, 0.05, 1000);
    const orbit = new Orbit(cam);
    const models = new THREE.Group();
    const overlay = new THREE.Group();
    scene.add(models, overlay);
    const ray = new THREE.Raycaster();

    const size = () => {
      const w = el.clientWidth || 1, h = el.clientHeight || 1;
      renderer.setSize(w, h);
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
    };
    const objMatrix = (i: number) => {
      const o = new THREE.Object3D();
      applyTransform(o, session.doc.objects[i]);
      o.updateMatrixWorld(true);
      return o.matrixWorld.clone();
    };
    const toScreen = (p: THREE.Vector3) => {
      const v = p.clone().project(cam);
      return { x: ((v.x + 1) / 2) * el.clientWidth, y: ((1 - v.y) / 2) * el.clientHeight, behind: v.z > 1 };
    };

    // What's on the graphics card is kept while the model still uses it and freed as soon as it doesn't. Meshes and
    // textures are never changed in place, so "the same one" is enough to know nothing changed.
    const ids = new WeakMap<object, number>();
    let count = 0;
    const id = (x: object) => ids.get(x) ?? (ids.set(x, ++count), count);
    let kept = new Map<string, { value: unknown; free(): void }>(), used = new Map<string, { value: unknown; free(): void }>();
    const cached = <T,>(key: string, make: () => T, free: (v: T) => void): T => {
      const have = used.get(key) ?? kept.get(key);
      if (have) return used.set(key, have), have.value as T;
      const value = make();
      used.set(key, { value, free: () => free(value) });
      return value;
    };
    const sweep = () => {
      for (const [k, v] of kept) if (!used.has(k)) v.free();
      kept = used;
      used = new Map();
    };
    const shapeKey = (o: LoomObject) => `${id(o.voxels ?? o.mesh)}:${o.smooth}:${o.mirror}`;
    const geometry = (o: LoomObject) => cached(`shape ${shapeKey(o)}`, () => geometryOf(o), (g) => g.dispose());
    const materials = (o: LoomObject, live: Texture | null) => {
      const list = cached(
        `paint ${o.voxels ? "voxels" : o.texture ? `${id(live ?? o.texture)}:${id(o.mesh)}` : ""} ${JSON.stringify(session.doc.materials)}`,
        () => materialsFor(session.doc, o, materialsOf(session.doc), live),
        (l) => {
          l[0]?.map?.dispose();
          for (const m of l) m.dispose();
        },
      );
      const map = list[0]?.map as THREE.DataTexture | null;
      if (live && map) refreshTexture(map, live);
      return list;
    };

    let waiting = 0;
    /** Draw on the next frame (many changes in between are drawn once). */
    const draw = () => {
      if (!waiting && activeRef.current) waiting = requestAnimationFrame(drawNow);
    };
    const drawNow = () => {
      if (waiting) cancelAnimationFrame(waiting);
      waiting = 0;
      models.clear();
      overlay.traverse((c) => {
        const d = c as THREE.Mesh;
        if (!d.userData.kept) d.geometry?.dispose();
        (d.material as THREE.Material | undefined)?.dispose();
      });
      overlay.clear();
      session.doc.objects.forEach((o, i) => {
        const mesh = new THREE.Mesh(geometry(o), materials(o, i === session.active && session.mode === "paint" ? session.texture() : null));
        applyTransform(mesh, o);
        mesh.userData.index = i;
        models.add(mesh);
        if (i === session.active && session.mode === "object") {
          const outline = new THREE.LineSegments(cached(`edges ${shapeKey(o)}`, () => new THREE.EdgesGeometry(mesh.geometry, 30), (g) => g.dispose()), new THREE.LineBasicMaterial({ color: ORANGE }));
          outline.userData.kept = true;
          applyTransform(outline, o);
          overlay.add(outline);
        }
      });
      const o = session.obj();
      if (o?.voxels && session.mode === "edit" && session.boxStart) {
        // the box tool's first corner
        const sz = o.voxels.size;
        const mk = new THREE.Mesh(new THREE.BoxGeometry(sz * 1.05, sz * 1.05, sz * 1.05), new THREE.MeshBasicMaterial({ color: ORANGE, wireframe: true }));
        const g = new THREE.Group();
        applyTransform(g, o);
        mk.position.set(...(session.boxStart.map((c) => (c + 0.5) * sz) as [number, number, number]));
        g.add(mk);
        overlay.add(g);
      }
      if (o && !o.voxels && session.mode === "edit") {
        const m = o.mesh;
        const g = new THREE.Group();
        applyTransform(g, o);
        const sv = new Set(session.selVerts());
        const se = new Set(session.selEdges().map(([a, b]) => M.edgeKey(a, b)));
        const pos: number[] = [], col: number[] = [];
        for (const [a, b] of M.edges(m)) {
          pos.push(...m.verts[a], ...m.verts[b]);
          const c = se.has(M.edgeKey(a, b)) ? ORANGE : new THREE.Color("#111317");
          col.push(c.r, c.g, c.b, c.r, c.g, c.b);
        }
        const lg = new THREE.BufferGeometry();
        lg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        lg.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
        g.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: !xrayRef.current })));
        if (session.selectMode === "vert") {
          const pg = new THREE.BufferGeometry();
          const pc: number[] = [];
          m.verts.forEach((_, i) => {
            const c = sv.has(i) ? ORANGE : new THREE.Color("#111317");
            pc.push(c.r, c.g, c.b);
          });
          pg.setAttribute("position", new THREE.Float32BufferAttribute(m.verts.flat(), 3));
          pg.setAttribute("color", new THREE.Float32BufferAttribute(pc, 3));
          g.add(new THREE.Points(pg, new THREE.PointsMaterial({ size: 7, sizeAttenuation: false, vertexColors: true, depthTest: !xrayRef.current })));
        }
        const faces = session.selFaces();
        if (faces.length) {
          const fp: number[] = [];
          for (const f of faces) {
            const v = m.faces[f].v;
            for (const t of M.triangulate(m, v)) for (const k of t) fp.push(...m.verts[v[k]]);
          }
          const fg = new THREE.BufferGeometry();
          fg.setAttribute("position", new THREE.Float32BufferAttribute(fp, 3));
          g.add(new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ color: ORANGE, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 })));
        }
        overlay.add(g);
      }
      sweep();
      renderer.render(scene, cam);
    };
    // the graphics card can be taken away for a moment (sleep, a driver update): draw again when it's back
    const onLost = (e: Event) => e.preventDefault();
    renderer.domElement.addEventListener("webglcontextlost", onLost);
    renderer.domElement.addEventListener("webglcontextrestored", draw);

    // picking
    const aim = (x: number, y: number) => {
      if (waiting) drawNow(); // aim at what's really there now
      ray.setFromCamera(new THREE.Vector2((x / el.clientWidth) * 2 - 1, -(y / el.clientHeight) * 2 + 1), cam);
    };
    /** Can you see this spot, or is the model in front of it? */
    const inSight = (p: THREE.Vector3) => {
      if (xrayRef.current) return true;
      const d = cam.position.distanceTo(p);
      ray.set(cam.position, p.clone().sub(cam.position).normalize());
      return !ray.intersectObjects(models.children, false).some((h) => h.distance < d * 0.998 - 1e-4);
    };
    const activeHit = () => {
      const m = models.children.find((c) => c.userData.index === session.active);
      return m ? ray.intersectObject(m, false)[0] : undefined;
    };
    /** Which cube is under the mouse, and where a new one would go (on the ground if there's no cube). */
    const voxelAt = (x: number, y: number): { cell: Cell | null; place: Cell } | null => {
      const o = session.obj();
      if (!o?.voxels) return null;
      aim(x, y);
      const sz = o.voxels.size;
      const inv = objMatrix(session.active).invert();
      const hit = activeHit();
      const cellOf = (p: THREE.Vector3) => [Math.floor(p.x / sz), Math.floor(p.y / sz), Math.floor(p.z / sz)] as Cell;
      if (hit?.face) {
        const p = hit.point.clone().applyMatrix4(inv), n = hit.face.normal.clone().multiplyScalar(sz / 2);
        return { cell: cellOf(p.clone().sub(n)), place: cellOf(p.clone().add(n)) };
      }
      // the ground (the object's y = 0)
      const r = ray.ray.clone().applyMatrix4(inv);
      if (Math.abs(r.direction.y) < 1e-6) return null;
      const t = -r.origin.y / r.direction.y;
      if (t < 0) return null;
      const p = r.at(t, new THREE.Vector3());
      return { cell: null, place: [Math.floor(p.x / sz), 0, Math.floor(p.z / sz)] };
    };
    /** The texture spot under the mouse (paint mode). */
    const uvAt = (x: number, y: number): [number, number] | null => {
      aim(x, y);
      const hit = activeHit();
      return hit?.uv ? [hit.uv.x, hit.uv.y] : null;
    };
    const paintDown = (x: number, y: number) => {
      const uv = uvAt(x, y);
      if (!uv) return false;
      if (paintToolRef.current === "fill") {
        const faces = session.mesh()!.faces;
        const i = faces.findIndex((f) => f.uv && inside(uv, f.uv));
        if (i >= 0) session.fillFace(i);
        return false;
      }
      session.beginStroke();
      session.paintAt(uv);
      return true;
    };
    const pickAt = (x: number, y: number, add: boolean) => {
      aim(x, y);
      if (session.mode === "paint") return;
      if (session.mode === "edit" && session.obj()?.voxels) {
        const v = voxelAt(x, y);
        if (v) session.voxelClick(v);
        return;
      }
      if (session.mode === "object") {
        const hit = ray.intersectObjects(models.children, false)[0];
        if (hit) session.setActive(hit.object.userData.index);
        return;
      }
      const o = session.obj();
      if (!o) return;
      const mw = objMatrix(session.active);
      const m = o.mesh;
      if (session.selectMode === "vert") {
        const near: { i: number; d: number; p: THREE.Vector3 }[] = [];
        m.verts.forEach((v, i) => {
          const p = new THREE.Vector3(...v).applyMatrix4(mw), s = toScreen(p);
          const d = Math.hypot(s.x - x, s.y - y);
          if (!s.behind && d < 14) near.push({ i, d, p });
        });
        const best = near.sort((a, b) => a.d - b.d).find((c) => inSight(c.p))?.i ?? -1;
        if (best >= 0) session.select("vert", best, add);
        else if (!add) session.selectNone();
      } else if (session.selectMode === "edge") {
        const e = edgeAt(x, y);
        if (e) session.select("edge", M.edgeKey(e[0], e[1]), add);
        else if (!add) session.selectNone();
      } else {
        const tri: number[] = [], faceOf: number[] = [];
        m.faces.forEach((f, fi) => {
          for (const t of M.triangulate(m, f.v)) {
            for (const k of t) tri.push(...m.verts[f.v[k]]);
            faceOf.push(fi);
          }
        });
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(tri, 3));
        const pm = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
        applyTransform(pm, o);
        pm.updateMatrixWorld(true);
        const hit = ray.intersectObject(pm, false)[0];
        g.dispose();
        (pm.material as THREE.Material).dispose();
        if (hit && hit.faceIndex !== undefined && hit.faceIndex !== null) session.select("face", faceOf[hit.faceIndex], add);
        else if (!add) session.selectNone();
      }
    };
    const edgeAt = (x: number, y: number): [number, number] | null => {
      const o = session.obj();
      if (!o || o.voxels) return null;
      if (waiting) drawNow();
      const mw = objMatrix(session.active);
      const near: { e: [number, number]; d: number; p: THREE.Vector3 }[] = [];
      for (const [a, b] of M.edges(o.mesh)) {
        const A = new THREE.Vector3(...o.mesh.verts[a]).applyMatrix4(mw), B = new THREE.Vector3(...o.mesh.verts[b]).applyMatrix4(mw);
        const p = toScreen(A), q = toScreen(B);
        if (p.behind || q.behind) continue;
        const dx = q.x - p.x, dy = q.y - p.y, l2 = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((x - p.x) * dx + (y - p.y) * dy) / l2));
        const d = Math.hypot(p.x + dx * t - x, p.y + dy * t - y);
        if (d < 10) near.push({ e: [a, b], d, p: A.lerp(B, t) });
      }
      return near.sort((a, b) => a.d - b.d).find((c) => inSight(c.p))?.e ?? null;
    };
    /** The way the camera looks (in edit mode, as the object's own mesh sees it). */
    const viewDir = (): M.Vec => {
      const d = cam.getWorldDirection(new THREE.Vector3());
      // looking (nearly) straight along an axis, turn exactly round that axis
      const main = d.toArray().findIndex((x) => Math.abs(x) > 0.999);
      if (main >= 0) d.setComponent(main, Math.sign(d.getComponent(main))).setComponent((main + 1) % 3, 0).setComponent((main + 2) % 3, 0);
      if (session.mode === "edit") d.transformDirection(objMatrix(session.active).invert());
      return [d.x, d.y, d.z];
    };
    const frame = () => {
      drawNow();
      const box = new THREE.Box3().setFromObject(models);
      if (box.isEmpty()) return;
      const s = box.getBoundingSphere(new THREE.Sphere());
      orbit.target.copy(s.center);
      orbit.dist = Math.max(0.4, s.radius * 2.8);
      orbit.apply();
      draw();
    };
    view.current = { draw, pickAt, edgeAt, viewDir, frame };

    // the mouse
    let drag: { button: number; x: number; y: number; alt: boolean; shift: boolean } | null = null;
    let modalStart: { x: number; y: number; pivot: { x: number; y: number }; world: THREE.Vector3 } | null = null;
    const pivotScreen = () => {
      const md = session.modal!;
      const p = new THREE.Vector3(...md.pivot);
      if (session.mode === "edit") p.applyMatrix4(objMatrix(session.active));
      return { s: toScreen(p), w: p };
    };
    const modalValue = (x: number, y: number) => {
      const md = session.modal;
      if (!md || !modalStart) return;
      const piv = modalStart.pivot;
      const d0 = Math.hypot(modalStart.x - piv.x, modalStart.y - piv.y) || 1;
      const d1 = Math.hypot(x - piv.x, y - piv.y);
      const perPixel = (cam.position.distanceTo(modalStart.world) * 2 * Math.tan((cam.fov * Math.PI) / 360)) / el.clientHeight;
      switch (md.kind) {
        case "grab": {
          const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
          let w = right.multiplyScalar((x - modalStart.x) * perPixel).add(up.multiplyScalar(-(y - modalStart.y) * perPixel));
          if (session.mode === "edit") {
            const inv = objMatrix(session.active).invert();
            const o0 = new THREE.Vector3().applyMatrix4(inv);
            w = w.applyMatrix4(inv).sub(o0);
          }
          session.update([w.x, w.y, w.z]);
          break;
        }
        case "rotate":
          {
            // follow the mouse round the middle, whichever side the locked axis is seen from
            const v = viewDir(), toward = md.axis ? v[{ x: 0, y: 1, z: 2 }[md.axis]] < 0 : false;
            const a = Math.atan2(y - piv.y, x - piv.x) - Math.atan2(modalStart.y - piv.y, modalStart.x - piv.x);
            session.update(toward ? -a : a);
          }
          break;
        case "scale":
          session.update(d1 / d0);
          break;
        case "inset":
          session.update(Math.max(0, Math.min(0.95, (d0 - d1) / d0)));
          break;
        case "bevel":
          session.update(Math.max(0.001, (d1 - d0) * perPixel + 0.05));
          break;
        case "extrude": {
          // one step along the normal, as it looks on screen (a scaled object's steps look longer)
          const tip = new THREE.Vector3(...md.pivot).add(new THREE.Vector3(...(md.normal ?? [0, 1, 0]))).applyMatrix4(objMatrix(session.active));
          const a = toScreen(modalStart.world), b = toScreen(tip);
          const sx = b.x - a.x, sy = b.y - a.y, sl = Math.hypot(sx, sy);
          const step = tip.distanceTo(modalStart.world) / perPixel || 1;
          // looking straight down the normal there's no "along" on screen: up and down pulls it instead
          session.update(sl > step * 0.15 ? ((x - modalStart.x) * sx + (y - modalStart.y) * sy) / (sl * sl) : (modalStart.y - y) / step);
          break;
        }
      }
    };
    const startModal = (kind: ModalKind, x: number, y: number) => {
      session.begin(kind, { viewAxis: viewDir() });
      if (!session.modal) return;
      const p = pivotScreen();
      modalStart = { x, y, pivot: p.s, world: p.w };
      // start a bit away from the middle so scaling and insetting have room
      if (Math.hypot(x - p.s.x, y - p.s.y) < 30) modalStart.x = p.s.x + 60;
      setStatus(HINT[kind]);
    };
    let mouse = { x: 0, y: 0 };
    let painting = false;
    let brushAt = { x: 0, y: 0 };
    const onDown = (e: PointerEvent) => {
      el.focus();
      const r = el.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      if (session.modal) {
        if (e.button === 0) session.confirm();
        if (e.button === 2) session.cancel();
        modalStart = null;
        setStatus("");
        return;
      }
      if (loopRef.current && e.button === 0) {
        const edge = edgeAt(x, y);
        if (edge) session.loopCut(edge);
        loopRef.current = false;
        setLoopMode(false);
        setStatus("");
        return;
      }
      if (session.mode === "paint" && e.button === 0 && !e.altKey) {
        painting = paintDown(x, y);
        brushAt = { x, y };
        el.setPointerCapture(e.pointerId);
        return;
      }
      drag = { button: e.button, x: e.clientX, y: e.clientY, alt: e.altKey, shift: e.shiftKey };
      el.setPointerCapture(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      mouse = { x: e.clientX - r.left, y: e.clientY - r.top };
      if (session.modal) return modalValue(mouse.x, mouse.y);
      if (painting) {
        // the mouse jumps between moves: paint along the way, so a quick stroke has no gaps
        const dx = mouse.x - brushAt.x, dy = mouse.y - brushAt.y, n = Math.max(1, Math.min(60, Math.ceil(Math.hypot(dx, dy) / 3)));
        for (let k = 1; k <= n; k++) {
          const uv = uvAt(brushAt.x + (dx * k) / n, brushAt.y + (dy * k) / n);
          if (uv) session.paintAt(uv, k === n);
        }
        session.changed();
        brushAt = { ...mouse };
        return;
      }
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (drag.button === 1 || (drag.button === 0 && drag.alt)) {
        if (e.shiftKey) orbit.pan(dx, dy);
        else orbit.orbit(dx, dy);
        drag.x = e.clientX;
        drag.y = e.clientY;
        draw();
      }
    };
    const onUp = (e: PointerEvent) => {
      if (painting) {
        painting = false;
        session.endStroke();
        return;
      }
      if (drag && drag.button === 0 && !drag.alt && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) pickAt(mouse.x, mouse.y, e.shiftKey);
      drag = null;
    };
    // the system took the mouse away mid-drag: finish cleanly
    const onGone = () => {
      if (painting) session.endStroke();
      painting = false;
      drag = null;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      orbit.zoom(e.deltaY);
      draw();
    };
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;
      const stop = () => {
        e.preventDefault();
        e.stopPropagation();
      };
      if ((e.target as HTMLElement).tagName === "INPUT") return;
      if (session.modal) {
        if (k === "x" || k === "y" || k === "z") {
          session.setAxis(k);
          modalValue(mouse.x, mouse.y);
        }
        else if (k === "enter") session.confirm();
        else if (k === "escape") session.cancel();
        else return;
        if (!session.modal) setStatus("");
        return stop();
      }
      if (mod && k === "s") return stop(), void saveRef.current();
      if (e.altKey && e.code === "KeyZ") return stop(), toggleXray();
      if (mod && k === "z") return stop(), e.shiftKey ? session.redo() : session.undo();
      if (mod && k === "y") return stop(), session.redo();
      if (mod && k === "r") {
        stop();
        if (session.mode !== "edit") return;
        loopRef.current = true;
        setLoopMode(true);
        return setStatus("Loop cut: click an edge to cut a loop across it · Esc cancels");
      }
      if (mod && k === "b") return stop(), startModal("bevel", mouse.x, mouse.y);
      if (mod) return;
      if (k === "escape" && loopRef.current) {
        loopRef.current = false;
        setLoopMode(false);
        return setStatus("");
      }
      if (e.code === "Numpad1") return stop(), orbit.view(0, 0), draw();
      if (e.code === "Numpad3") return stop(), orbit.view(Math.PI / 2, 0), draw();
      if (e.code === "Numpad7") return stop(), orbit.view(0, 1.55), draw();
      if (k === "home") return stop(), frame();
      if (k === "tab") return stop(), session.toggleEdit();
      if (k === "p" && !e.shiftKey) return stop(), session.setMode(session.mode === "paint" ? "object" : "paint");
      if (session.mode === "paint") {
        if (k === "[" || k === "]") {
          stop();
          session.brush = { ...session.brush, size: Math.max(1, Math.min(64, session.brush.size + (k === "]" ? 2 : -2))) };
          return redraw();
        }
        return;
      }
      if (session.mode === "edit" && session.obj()?.voxels) {
        const t = ({ "1": "add", "2": "erase", "3": "paint", "4": "box", "5": "fill" } as Record<string, VoxelTool>)[k];
        if (t) return stop(), session.setVoxelTool(t);
        if (k === "a" && e.shiftKey) return stop(), setAddOpen(true);
        return;
      }
      if (session.mode === "edit" && (k === "1" || k === "2" || k === "3")) return stop(), session.setSelectMode(k === "1" ? "vert" : k === "2" ? "edge" : "face");
      if (k === "a" && e.shiftKey) return stop(), setAddOpen(true);
      if (k === "a") return stop(), e.altKey ? session.selectNone() : session.toggleAll();
      if (k === "d" && e.shiftKey) return stop(), session.duplicateObject(), startModal("grab", mouse.x, mouse.y);
      if (k === "g") return stop(), startModal("grab", mouse.x, mouse.y);
      if (k === "r") return stop(), startModal("rotate", mouse.x, mouse.y);
      if (k === "s") return stop(), startModal("scale", mouse.x, mouse.y);
      if (k === "e" && session.mode === "edit") return stop(), startModal("extrude", mouse.x, mouse.y);
      if (k === "i" && session.mode === "edit") return stop(), startModal("inset", mouse.x, mouse.y);
      if (k === "m" && session.mode === "edit") return stop(), session.merge();
      if (k === "x" || k === "delete") return stop(), session.deleteSelected();
    };
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onGone);
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("keydown", onKey);
    el.addEventListener("contextmenu", (e) => e.preventDefault());
    const ro = new ResizeObserver(() => {
      size();
      draw();
    });
    ro.observe(el);
    size();
    frame();
    draw();
    toolRef.current = (kind) => {
      const r = el.getBoundingClientRect();
      startModal(kind, mouse.x || r.width / 2 + 80, mouse.y || r.height / 2);
      el.focus();
    };
    return () => {
      cancelAnimationFrame(waiting);
      ro.disconnect();
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onGone);
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("keydown", onKey);
      sweep();
      sweep(); // nothing is in use any more: free it all
      renderer.domElement.removeEventListener("webglcontextlost", onLost);
      renderer.dispose();
      renderer.forceContextLoss(); // browsers only allow a few 3D views at once
      el.removeChild(renderer.domElement);
      view.current = null;
    };
  }, [session]);

  useEffect(() => {
    if (active) {
      view.current?.draw();
      host.current?.focus();
    }
  }, [active]);

  const s = session;
  const o = s?.obj();
  const num = (v: number) => Math.round(v * 1000) / 1000;
  const vecInput = (label: string, key: "position" | "rotation" | "scale") =>
    o && (
      <div className="loom-row">
        <span>{label}</span>
        {[0, 1, 2].map((k) => (
          <NumberBox
            key={`${s!.active} ${k}`}
            step={key === "rotation" ? 15 : 0.1}
            value={num(o[key][k])}
            onValue={(x) => {
              const v = [...o[key]] as M.Vec;
              v[k] = x;
              s!.setObject({ [key]: v });
            }}
          />
        ))}
      </div>
    );
  const button = (label: string, title: string, run: () => void, on = false, disabled = false) => (
    <button
      className={on ? "on" : ""}
      title={title}
      disabled={disabled}
      onClick={() => {
        run();
        host.current?.focus(); // keys keep working in the view
      }}
    >
      {label}
    </button>
  );
  const edit = s?.mode === "edit";
  const paint = s?.mode === "paint";
  const vox = !!o?.voxels;
  const meshEdit = edit && !vox;
  const importVox = async (f: File) => {
    try {
      s!.importVox(new Uint8Array(await f.arrayBuffer()), f.name.replace(/\.vox$/i, ""));
      setStatus(`Imported ${f.name}`);
    } catch (e) {
      setStatus((e as Error).message);
    }
  };

  return (
    <div className="loom">
      <style>{CSS}</style>
      {error && <div className="loom-error">{error}</div>}
      {s && rescue && (
        <div className="loom-rescue">
          Spinneret closed before this model was saved. There are unsaved changes from {new Date(rescue.at).toLocaleString()}.
          <button
            onClick={() => {
              try {
                s.replace(parseDoc(rescue.text));
                setStatus("Brought back your unsaved changes. Save to keep them, or undo to go back.");
              } catch (e) {
                setStatus((e as Error).message);
              }
              setRescue(null);
              host.current?.focus();
            }}
          >
            Bring them back
          </button>
          <button
            onClick={() => {
              void Recovery.forget(path);
              setRescue(null);
            }}
          >
            Throw them away
          </button>
        </div>
      )}
      <div className="loom-bar">
        {s && (
          <>
            {button("Object", "Object mode (Tab)", () => s.setMode("object"), !edit && !paint)}
            {button("Edit", "Edit mode (Tab)", () => s.setMode("edit"), edit)}
            {!vox && button("Paint", "Paint mode (P): paint colours and details onto the model", () => s.setMode("paint"), paint)}
            <span className="loom-sep" />
            {edit && vox && (
              <>
                {VOXEL_TOOLS.map(([t, label, title], i) => (
                  <span key={t}>{button(label, `${title} (${i + 1})`, () => s.setVoxelTool(t), s.voxelTool === t)}</span>
                ))}
                <span className="loom-sep" />
              </>
            )}
            {paint && (
              <>
                {button("Brush", "Paint with the brush", () => setPaintTool("brush"), paintTool === "brush")}
                {button("Fill", "Click a face to fill it with the colour", () => setPaintTool("fill"), paintTool === "fill")}
                <input type="color" title="Brush colour" value={s.brush.color} onChange={(e) => ((s.brush = { ...s.brush, color: e.target.value }), redraw())} />
                <label className="loom-slider" title="Brush size ([ and ])">
                  Size <input type="range" min={1} max={64} value={s.brush.size} onChange={(e) => ((s.brush = { ...s.brush, size: Number(e.target.value) }), redraw())} />
                </label>
                <label className="loom-slider" title="1 = a sharp edge, 0 = soft">
                  Hard <input type="range" min={0} max={1} step={0.05} value={s.brush.hardness} onChange={(e) => ((s.brush = { ...s.brush, hardness: Number(e.target.value) }), redraw())} />
                </label>
                <label className="loom-slider" title="How strongly a stroke covers">
                  Strength <input type="range" min={0.05} max={1} step={0.05} value={s.brush.opacity} onChange={(e) => ((s.brush = { ...s.brush, opacity: Number(e.target.value) }), redraw())} />
                </label>
                {button("Unwrap", "Lay the model's faces out on the texture again, evenly. The paint moves with them.", () => s.unwrap())}
                <span className="loom-sep" />
              </>
            )}
            {meshEdit && (
              <>
                {button("Vertex", "Select vertices (1)", () => s.setSelectMode("vert"), s.selectMode === "vert")}
                {button("Edge", "Select edges (2)", () => s.setSelectMode("edge"), s.selectMode === "edge")}
                {button("Face", "Select faces (3)", () => s.setSelectMode("face"), s.selectMode === "face")}
                {button("X-ray", "See and select through the model (Alt+Z)", toggleXray, xray)}
                <span className="loom-sep" />
              </>
            )}
            <span className="loom-add">
              {button("Add ▾", "Add a shape (Shift+A)", () => setAddOpen(!addOpen))}
              {addOpen && (
                <div className="loom-menu">
                  {shapes.map((sh) => (
                    <div
                      key={sh}
                      onClick={() => {
                        s.add(sh);
                        setAddOpen(false);
                        host.current?.focus();
                      }}
                    >
                      {shapeName(sh)}
                    </div>
                  ))}
                  <div
                    onClick={() => {
                      setAddOpen(false);
                      voxFile.current?.click();
                    }}
                  >
                    Import .vox…
                  </div>
                </div>
              )}
            </span>
            {button("Move", "Move (G)", () => toolRef.current("grab"))}
            {button("Rotate", "Rotate (R)", () => toolRef.current("rotate"))}
            {button("Scale", "Scale (S)", () => toolRef.current("scale"))}
            {meshEdit && (
              <>
                {button("Extrude", "Extrude faces (E)", () => toolRef.current("extrude"))}
                {button("Inset", "Inset faces (I)", () => toolRef.current("inset"))}
                {button("Bevel", "Bevel edges (Ctrl+B)", () => toolRef.current("bevel"))}
                {button("Loop cut", "Loop cut (Ctrl+R): then click an edge", () => {
                  loopRef.current = true;
                  setLoopMode(true);
                  setStatus("Loop cut: click an edge to cut a loop across it · Esc cancels");
                }, loopMode)}
                {button("Merge", "Merge the selected vertices at their middle (M)", () => s.merge())}
                {button("Normals", "Make the faces point outwards", () => s.recalcNormals())}
              </>
            )}
            {button("Delete", "Delete (X)", () => s.deleteSelected())}
            <span className="loom-sep" />
            {button("↶", "Undo (Ctrl+Z)", () => s.undo(), false, !s.canUndo)}
            {button("↷", "Redo (Ctrl+Shift+Z)", () => s.redo(), false, !s.canRedo)}
            {button("Save", "Save (Ctrl+S): writes the .loom and a .glb for your scenes", () => void save())}
          </>
        )}
      </div>
      <input
        ref={voxFile}
        type="file"
        accept=".vox"
        style={{ display: "none" }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void importVox(f);
          e.target.value = "";
        }}
      />
      <div className="loom-body">
        <div className="loom-view" ref={host} tabIndex={0} />
        {s && (
          <div className="loom-side">
            <h4>Objects</h4>
            {s.doc.objects.map((ob, i) => (
              <div key={i} className={"loom-item" + (i === s.active ? " on" : "")} onClick={() => s.setActive(i)}>
                ▣ {ob.name}
              </div>
            ))}
            {o && (
              <>
                <h4>Object</h4>
                <div className="loom-row">
                  <span>Name</span>
                  <input value={o.name} onChange={(e) => s.setObject({ name: e.target.value })} />
                </div>
                {vecInput("Position", "position")}
                {vecInput("Rotation", "rotation")}
                {vecInput("Scale", "scale")}
                <label className="loom-check">
                  <input type="checkbox" checked={o.mirror} onChange={(e) => s.setObject({ mirror: e.target.checked })} /> Mirror on X (model one half)
                </label>
                <label className="loom-check">
                  <input type="checkbox" checked={o.smooth} onChange={(e) => s.setObject({ smooth: e.target.checked })} /> Smooth shading
                </label>
                <div className="loom-stats">
                  {vox ? `${Object.keys(o.voxels!.cells).length} cubes` : `${o.mesh.verts.length} vertices · ${o.mesh.faces.length} faces`}
                </div>
              </>
            )}
            {o?.voxels && (
              <>
                <h4>Palette</h4>
                <div className="loom-palette">
                  {o.voxels.palette.map((c, i) => (
                    <span key={i} className={"loom-swatch" + (i === s.voxelColor ? " on" : "")} style={{ background: c }} title={`Colour ${i}`} onClick={() => s.setVoxelColor(i)} />
                  ))}
                  <span className="loom-swatch loom-plus" title="Add a colour" onClick={() => s.setVoxelColor(s.addPaletteColor("#ffffff"))}>
                    ＋
                  </span>
                </div>
                <div className="loom-row">
                  <span>Colour</span>
                  <input type="color" value={o.voxels.palette[s.voxelColor] ?? "#ffffff"} onChange={(e) => s.setPaletteColor(s.voxelColor, e.target.value)} />
                </div>
                <div className="loom-row">
                  <span>Cube size</span>
                  <input type="number" step={0.01} min={0.001} value={num(o.voxels.size)} onChange={(e) => Number(e.target.value) > 0 && s.setVoxelSize(Number(e.target.value))} />
                </div>
                <h4>Send to game</h4>
                <div className="loom-row">
                  <span>Name</span>
                  <input value={send.name || o.name} onChange={(e) => setSend({ ...send, name: e.target.value })} />
                </div>
                <div className="loom-row">
                  <span>As</span>
                  <select value={send.kind} onChange={(e) => setSend({ ...send, kind: e.target.value as "block" | "blueprint" })}>
                    <option value="block">A block (1 m)</option>
                    <option value="blueprint">A blueprint</option>
                  </select>
                </div>
                {send.kind === "block" && (
                  <div className="loom-row">
                    <span>Mined with</span>
                    <select value={send.tool} onChange={(e) => setSend({ ...send, tool: e.target.value })}>
                      <option value="any">anything</option>
                      <option value="pick">a pick</option>
                      <option value="axe">an axe</option>
                      <option value="shovel">a shovel</option>
                    </select>
                    <select value={send.tier} title="The tool tier it needs (0 = by hand)" onChange={(e) => setSend({ ...send, tier: Number(e.target.value) })}>
                      {[0, 1, 2, 3].map((t) => (
                        <option key={t} value={t}>{["hand", "wood", "stone", "iron"][t]}</option>
                      ))}
                    </select>
                  </div>
                )}
                <button
                  className="loom-send"
                  title="Put this model into the game: a block shows up in the creative bag, a blueprint in the paste tool"
                  onClick={async () => {
                    try {
                      const def = toGameBlock(o.voxels!, { name: send.name || o.name, kind: send.kind, ...(send.kind === "block" ? { tool: send.tool, tier: send.tier } : {}) });
                      // no blocks.json yet is fine; one that can't be read must not be replaced
                      const old = await readText("blocks.json").catch((e: Error) => {
                        if (/\b404\b/.test(e.message)) return null;
                        throw e;
                      });
                      await writeText("blocks.json", addToBlocksFile(old, def));
                      setStatus(`Sent "${def.name}" to the game as a ${def.kind}: it's there the next time you press Play.` + (def.warning ? " " + def.warning : ""));
                    } catch (e) {
                      setStatus((e as Error).message);
                    }
                  }}
                >
                  🎮 Send to game
                </button>
              </>
            )}
            <h4>Materials</h4>
            {s.doc.materials.map((m, i) => (
              <div key={i} className="loom-row">
                <input type="color" value={m.color} onChange={(e) => s.setMaterial(i, { color: e.target.value })} />
                <input value={m.name} onChange={(e) => s.setMaterial(i, { name: e.target.value })} />
                <button title={edit ? "Give this to the selected faces" : "Give this to the whole object"} onClick={() => s.assignMaterial(i)}>
                  Use
                </button>
              </div>
            ))}
            <button onClick={() => s.addMaterial(`Material ${s.doc.materials.length + 1}`, "#7aa6d9")}>＋ Material</button>
          </div>
        )}
      </div>
      <div className="loom-status">{s?.modal ? HINT[s.modal.kind] : status || (paint ? `Paint mode · drag to paint · [ ] brush size (${s?.brush.size}) · P or Tab to leave · Alt+drag to orbit` : edit && vox ? (s?.boxStart ? "Box: click the other corner" : "Voxel editing · 1 add · 2 erase · 3 paint · 4 box · 5 fill · Mirror on X copies to the other side · Tab object mode") : edit ? "Edit mode · 1 2 3 vertex / edge / face · G R S E I · Ctrl+B bevel · Ctrl+R loop cut · Tab object mode" : "Object mode · click to select · G R S · Shift+A add · Shift+D copy · Tab edit · middle-drag or Alt+drag to orbit")}</div>
    </div>
  );
}

const CSS = `
.loom { position: absolute; inset: 0; display: flex; flex-direction: column; background: #1f2023; color: #ddd; font: 13px system-ui, sans-serif; }
.loom-bar { display: flex; flex-wrap: wrap; gap: 4px; padding: 6px; background: #2a2b2f; border-bottom: 1px solid #111; align-items: center; }
.loom-bar button, .loom-side button { background: #3a3c42; color: #ddd; border: 1px solid #222; border-radius: 4px; padding: 3px 8px; cursor: pointer; }
.loom-bar button.on { background: #ff8c1a; color: #111; }
.loom-bar button:disabled { opacity: 0.4; }
.loom-sep { width: 1px; height: 20px; background: #444; margin: 0 4px; }
.loom-add { position: relative; }
.loom-menu { position: absolute; top: 26px; left: 0; background: #2a2b2f; border: 1px solid #111; z-index: 5; min-width: 110px; }
.loom-menu div { padding: 5px 10px; cursor: pointer; }
.loom-menu div:hover { background: #ff8c1a; color: #111; }
.loom-body { flex: 1; display: flex; min-height: 0; }
.loom-view { flex: 1; position: relative; outline: none; overflow: hidden; }
.loom-view canvas { display: block; }
.loom-side { width: 240px; overflow: auto; padding: 8px; background: #26272b; border-left: 1px solid #111; }
.loom-side h4 { margin: 10px 0 4px; font-size: 12px; color: #9aa; text-transform: uppercase; }
.loom-item { padding: 3px 6px; cursor: pointer; border-radius: 3px; }
.loom-item.on { background: #ff8c1a33; color: #ffb766; }
.loom-row { display: flex; gap: 4px; align-items: center; margin: 3px 0; }
.loom-row span { width: 56px; color: #aaa; }
.loom-row input { width: 50px; flex: 1; background: #1b1c1f; color: #ddd; border: 1px solid #333; border-radius: 3px; padding: 2px 4px; min-width: 0; }
.loom-row input[type=color] { flex: 0 0 28px; padding: 0; height: 22px; }
.loom-check { display: block; margin: 4px 0; }
.loom-stats { color: #888; margin-top: 6px; }
.loom-status { padding: 4px 8px; background: #2a2b2f; border-top: 1px solid #111; color: #aab; }
.loom-slider { display: flex; gap: 4px; align-items: center; color: #aab; }
.loom-slider input { width: 70px; }
.loom-bar input[type=color] { width: 30px; height: 24px; padding: 0; border: 1px solid #222; background: none; }
.loom-palette { display: flex; flex-wrap: wrap; gap: 3px; }
.loom-swatch { width: 20px; height: 20px; border-radius: 3px; border: 1px solid #111; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
.loom-swatch.on { outline: 2px solid #ff8c1a; }
.loom-plus { background: #3a3c42; color: #ddd; }
.loom-send { margin-top: 6px; width: 100%; padding: 7px; border-radius: 6px; border: 1px solid #5a8f3a; background: #2c6b3a; color: #fff; cursor: pointer; font-weight: 600; }
.loom-send:hover { background: #378a49; }
.loom-row select { background: #1d1f24; color: #ddd; border: 1px solid #333; border-radius: 4px; padding: 2px; }
.loom-error { padding: 8px; background: #5a1f1f; }
.loom-rescue { padding: 8px; background: #4a3a14; display: flex; gap: 8px; align-items: center; }
.loom-rescue button { background: #3a3c42; color: #ddd; border: 1px solid #222; border-radius: 4px; padding: 3px 8px; cursor: pointer; }
`;

export default LoomEditor;
