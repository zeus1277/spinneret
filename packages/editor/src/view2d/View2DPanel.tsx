import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import {
  Area2D,
  Camera2D,
  CollisionShape2D,
  LightOccluder2D,
  PointLight2D,
  Node2D,
  Sprite2D,
  TileMapLayer,
  Viewport,
  camera2dView,
  type Node,
} from "@engine/runtime";
import { pickTarget, type EditorStore } from "../state/editorStore";
import type { ProjectActions } from "../App";
import { getDraggedPath, isDraggingPath } from "../dnd";
import { screenToWorld, worldToScreen, zoomAt, pickTopmost, snapAngle, nodes2dInDrawOrder, mapLocal, type View2D } from "./math";
import { TileMapDock, TOOLS, type TileTool } from "../tiles/TileMapDock";
import { applyBrush, beginStroke, fillCells, rectCells, type Brush, type Cell } from "../tiles/paint";

type Props = { store: EditorStore; project?: ProjectActions; active: boolean };

const COLORS = {
  axisX: "#e0605f99",
  axisY: "#7bc96f99",
  grid: "#ffffff10",
  pixel: "#ffffff0a",
  frame: "#9b7bff",
  select: "#ffb347",
  shape: "#4fe3d4",
  area: "#7cf08a",
  marker: "#c8d0e0",
  occluder: "#b07cff",
  light: "#ffd86680",
};

const tmp = new THREE.Vector3();

/** The four corners of a node's box in world space. */
function corners(n: Node2D, rect: { x: number; y: number; w: number; h: number }) {
  n.object3d.updateWorldMatrix(true, false);
  const m = n.object3d.matrixWorld;
  return [
    [rect.x, rect.y],
    [rect.x + rect.w, rect.y],
    [rect.x + rect.w, rect.y + rect.h],
    [rect.x, rect.y + rect.h],
  ].map(([x, y]) => {
    tmp.set(x, y, 0).applyMatrix4(m);
    return { x: tmp.x, y: tmp.y };
  });
}

/** Points in a node's own space → world. */
function toWorldPts(n: Node2D, pts: { x: number; y: number }[]) {
  n.object3d.updateWorldMatrix(true, false);
  const m = n.object3d.matrixWorld;
  return pts.map((p) => {
    tmp.set(p.x, p.y, 0).applyMatrix4(m);
    return { x: tmp.x, y: tmp.y };
  });
}

/** A cell's outline in world space: a square, or a diamond on iso maps. */
function cellOutline(map: TileMapLayer, x: number, y: number) {
  const [cw, ch] = map.cellPixelSize;
  const c = map.mapToLocal({ x, y });
  if (map.shape === "isometric")
    return toWorldPts(map, [
      { x: c.x, y: c.y - ch / 2 },
      { x: c.x + cw / 2, y: c.y },
      { x: c.x, y: c.y + ch / 2 },
      { x: c.x - cw / 2, y: c.y },
    ]);
  return corners(map, { x: c.x - cw / 2, y: c.y - ch / 2, w: cw, h: ch });
}

function boxOf(n: Node2D) {
  if (n instanceof Sprite2D) return n.localRect();
  if (n instanceof TileMapLayer) {
    const used = n.getUsedCells();
    if (!used.length) return { x: -6, y: -6, w: 12, h: 12 };
    if (n.shape === "isometric") {
      const [cw, ch] = n.cellPixelSize;
      const th = n.tileSize[1];
      const pts = used.map(([x, y]) => n.mapToLocal({ x, y }));
      const x0 = Math.min(...pts.map((p) => p.x)) - cw / 2, x1 = Math.max(...pts.map((p) => p.x)) + cw / 2;
      const y0 = Math.min(...pts.map((p) => p.y)) + ch / 2 - th, y1 = Math.max(...pts.map((p) => p.y)) + ch / 2;
      return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }
    const [tw, th] = n.cellPixelSize;
    const xs = used.map((c) => c[0]);
    const ys = used.map((c) => c[1]);
    const x0 = Math.min(...xs), y0 = Math.min(...ys);
    return { x: x0 * tw, y: y0 * th, w: (Math.max(...xs) - x0 + 1) * tw, h: (Math.max(...ys) - y0 + 1) * th };
  }
  if (n instanceof CollisionShape2D || n instanceof LightOccluder2D) {
    const [w, h] = n.shape.size;
    return { x: -w / 2, y: -h / 2, w, h };
  }
  return { x: -6, y: -6, w: 12, h: 12 };
}

/** Godot-style 2D editor view: pan, zoom, grid, click to select, drag to move/scale/rotate. */
export function View2DPanel({ store, project, active }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const activeRef = useRef(active);
  activeRef.current = active;
  const viewRef = useRef<View2D>({ centerX: 160, centerY: 90, zoom: 2 });
  const projectRef = useRef(project);
  projectRef.current = project;

  // Tile painting: which tool and brush, shared between the dock (React) and the mouse handlers.
  const [tileMap, setTileMap] = useState<TileMapLayer | null>(null);
  const [tileSetPath, setTileSetPath] = useState("");
  const [tool, setToolState] = useState<TileTool>("paint");
  const [brush, setBrushState] = useState<Brush>({ kind: "tile", tile: 0 });
  const paintRef = useRef({ tool, brush });
  paintRef.current = { tool, brush };
  const setTool = (t: TileTool) => {
    paintRef.current.tool = t;
    setToolState(t);
  };
  const setBrush = (b: Brush) => {
    paintRef.current.brush = b;
    setBrushState(b);
  };
  const toolRef = useRef({ setTool, setBrush });
  toolRef.current = { setTool, setBrush };
  useEffect(() => {
    const sync = () => {
      const s = store.getState().selected;
      setTileMap(s instanceof TileMapLayer ? s : null);
      // Re-render the dock when the layer's tileset is changed in the Inspector.
      setTileSetPath(s instanceof TileMapLayer ? s.tileSet : "");
    };
    sync();
    return store.subscribe(sync);
  }, [store]);

  useEffect(() => {
    const host = hostRef.current!;
    const canvas = canvasRef.current!;
    const overlay = overlayRef.current!;
    const ctx = overlay.getContext("2d")!;
    const viewport = new Viewport(canvas, store.getState().root);
    viewport.draw3D = false;
    viewport.scene2d.background = new THREE.Color("#2b3040");
    const cam = new THREE.OrthographicCamera(0, 1, 0, 1, -100000, 100000);
    viewport.camera2dOverride = cam;
    viewport.uiLayer && (viewport.uiLayer.style.display = "none");

    let W = 1;
    let H = 1;
    const fit = () => {
      W = host.clientWidth;
      H = host.clientHeight;
      viewport.resize(W, H);
      const dpr = window.devicePixelRatio || 1;
      overlay.width = W * dpr;
      overlay.height = H * dpr;
      overlay.style.width = `${W}px`;
      overlay.style.height = `${H}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const ro = new ResizeObserver(fit);
    ro.observe(host);
    fit();

    const view = () => viewRef.current;
    const toWorld = (sx: number, sy: number) => screenToWorld(view(), W, H, sx, sy);
    const toScreen = (x: number, y: number) => worldToScreen(view(), W, H, x, y);
    const display = () => projectRef.current?.display ?? { width: 320, height: 180 };

    // ---------- drawing the overlay ----------
    const poly = (pts: { x: number; y: number }[], color: string, dash: number[] = []) => {
      ctx.beginPath();
      pts.forEach((p, i) => {
        const s = toScreen(p.x, p.y);
        if (i === 0) ctx.moveTo(s.x, s.y);
        else ctx.lineTo(s.x, s.y);
      });
      ctx.closePath();
      ctx.setLineDash(dash);
      ctx.strokeStyle = color;
      ctx.stroke();
      ctx.setLineDash([]);
    };

    const handlesFor = (n: Node2D) => {
      const c = corners(n, boxOf(n));
      const top = { x: (c[0].x + c[1].x) / 2, y: (c[0].y + c[1].y) / 2 };
      const sTop = toScreen(top.x, top.y);
      const g = n.globalPosition;
      const sG = toScreen(g.x, g.y);
      // Rotation handle sits 24px beyond the top edge, away from the pivot.
      const dx = sTop.x - sG.x;
      const dy = sTop.y - sG.y;
      const len = Math.hypot(dx, dy) || 1;
      return {
        scale: toScreen(c[2].x, c[2].y),
        rotate: { x: sTop.x + (dx / len) * 24, y: sTop.y + (dy / len) * 24 },
        top: sTop,
      };
    };

    const drawGrid = () => {
      const v = view();
      const tl = toWorld(0, 0);
      const br = toWorld(W, H);
      const step = v.zoom >= 8 ? 1 : 16;
      ctx.lineWidth = 1;
      ctx.strokeStyle = step === 1 ? COLORS.pixel : COLORS.grid;
      if ((br.x - tl.x) / step < 400) {
        ctx.beginPath();
        for (let x = Math.floor(tl.x / step) * step; x <= br.x; x += step) {
          const s = toScreen(x, 0).x;
          ctx.moveTo(s, 0);
          ctx.lineTo(s, H);
        }
        for (let y = Math.floor(tl.y / step) * step; y <= br.y; y += step) {
          const s = toScreen(0, y).y;
          ctx.moveTo(0, s);
          ctx.lineTo(W, s);
        }
        ctx.stroke();
      }
      const o = toScreen(0, 0);
      ctx.strokeStyle = COLORS.axisX;
      ctx.beginPath();
      ctx.moveTo(0, o.y);
      ctx.lineTo(W, o.y);
      ctx.stroke();
      ctx.strokeStyle = COLORS.axisY;
      ctx.beginPath();
      ctx.moveTo(o.x, 0);
      ctx.lineTo(o.x, H);
      ctx.stroke();
    };

    let drag: Drag | null = null;

    // ---------- tile painting helpers ----------
    const paintingMap = () => {
      const s = store.getState().selected;
      return s instanceof TileMapLayer && paintRef.current.tool !== "select" ? s : null;
    };
    const cellAt = (map: TileMapLayer, sx: number, sy: number) => {
      const w = toWorld(sx, sy);
      return map.localToMap(mapLocal(map, w.x, w.y));
    };
    const cellBox = (map: TileMapLayer, cells: Cell[]) => {
      const [tw, th] = map.cellPixelSize;
      const xs = cells.map((c) => c[0]);
      const ys = cells.map((c) => c[1]);
      const x0 = Math.min(...xs), y0 = Math.min(...ys);
      return corners(map, { x: x0 * tw, y: y0 * th, w: (Math.max(...xs) - x0 + 1) * tw, h: (Math.max(...ys) - y0 + 1) * th });
    };
    let hover: { x: number; y: number } | null = null;

    const drawTileOverlay = (map: TileMapLayer) => {
      const [tw, th] = map.cellPixelSize;
      // Faint cell grid when cells are big enough on screen.
      if (map.shape === "isometric" && tw * view().zoom >= 8) {
        const cs = [cellAt(map, 0, 0), cellAt(map, W, 0), cellAt(map, 0, H), cellAt(map, W, H)];
        const x0 = Math.min(...cs.map((c) => c.x)) - 1, x1 = Math.max(...cs.map((c) => c.x)) + 1;
        const y0 = Math.min(...cs.map((c) => c.y)) - 1, y1 = Math.max(...cs.map((c) => c.y)) + 1;
        // Continuous cell coordinates (X, Y) → local point; cell borders are the half-way lines.
        const at = (X: number, Y: number) => ({ x: ((X - Y) * tw) / 2, y: ((X + Y) * th) / 2 });
        ctx.strokeStyle = "#ffffff14";
        ctx.beginPath();
        const line = (a: { x: number; y: number }, b: { x: number; y: number }) => {
          const [p, q] = toWorldPts(map, [a, b]).map((w) => toScreen(w.x, w.y));
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(q.x, q.y);
        };
        for (let x = x0; x <= x1 + 1; x++) line(at(x - 0.5, y0 - 0.5), at(x - 0.5, y1 + 0.5));
        for (let y = y0; y <= y1 + 1; y++) line(at(x0 - 0.5, y - 0.5), at(x1 + 0.5, y - 0.5));
        ctx.stroke();
      } else if (tw * view().zoom >= 8) {
        const a = cellAt(map, 0, 0), b = cellAt(map, W, H);
        ctx.strokeStyle = "#ffffff14";
        ctx.beginPath();
        for (let x = Math.min(a.x, b.x); x <= Math.max(a.x, b.x) + 1; x++) {
          const p = corners(map, { x: x * tw, y: 0, w: 0, h: 0 })[0];
          const sx = toScreen(p.x, p.y).x;
          ctx.moveTo(sx, 0);
          ctx.lineTo(sx, H);
        }
        for (let y = Math.min(a.y, b.y); y <= Math.max(a.y, b.y) + 1; y++) {
          const p = corners(map, { x: 0, y: y * th, w: 0, h: 0 })[0];
          const sy = toScreen(p.x, p.y).y;
          ctx.moveTo(0, sy);
          ctx.lineTo(W, sy);
        }
        ctx.stroke();
      }
      if (!hover) return;
      const cells: Cell[] = drag?.kind === "rect" ? rectCells(drag.start, hover) : [[hover.x, hover.y]];
      const t = paintRef.current.tool;
      const color = t === "erase" ? "#ff6b6b" : t === "pick" ? "#4fe3d4" : COLORS.select;
      const fillPoly = (box: { x: number; y: number }[]) => {
        ctx.fillStyle = color + "33";
        ctx.beginPath();
        box.forEach((p, i) => {
          const q = toScreen(p.x, p.y);
          i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y);
        });
        ctx.closePath();
        ctx.fill();
        poly(box, color);
      };
      if (map.shape === "isometric") for (const [x, y] of cells) fillPoly(cellOutline(map, x, y));
      else fillPoly(cellBox(map, cells));
    };

    const draw = () => {
      ctx.clearRect(0, 0, W, H);
      drawGrid();
      const { root, selected } = store.getState();
      // The game's screen size, starting at the origin (like Godot's blue rectangle).
      const d = display();
      poly(
        [
          { x: 0, y: 0 },
          { x: d.width, y: 0 },
          { x: d.width, y: d.height },
          { x: 0, y: d.height },
        ],
        COLORS.frame,
      );
      for (const n of nodes2dInDrawOrder(root)) {
        if (n instanceof PointLight2D) {
          // How far the light reaches.
          const g = n.globalPosition;
          const s = toScreen(g.x, g.y);
          ctx.beginPath();
          ctx.setLineDash([4, 4]);
          ctx.arc(s.x, s.y, n.range * view().zoom, 0, Math.PI * 2);
          ctx.strokeStyle = COLORS.light;
          ctx.stroke();
          ctx.setLineDash([]);
        }
        if (n instanceof CollisionShape2D || n instanceof LightOccluder2D) {
          const color = n instanceof LightOccluder2D ? COLORS.occluder : n.parent instanceof Area2D ? COLORS.area : COLORS.shape;
          if (n.shape.kind === "circle") {
            const g = n.globalPosition;
            const s = toScreen(g.x, g.y);
            ctx.beginPath();
            ctx.arc(s.x, s.y, (n.shape.size[0] / 2) * n.scale.x * view().zoom, 0, Math.PI * 2);
            ctx.strokeStyle = color;
            ctx.stroke();
          } else {
            poly(corners(n, boxOf(n)), color);
          }
        } else if (n instanceof Camera2D) {
          // What this camera will show, including its limits.
          const v = camera2dView(n, d.width, d.height);
          poly(
            [
              { x: v.left, y: v.top },
              { x: v.right, y: v.top },
              { x: v.right, y: v.bottom },
              { x: v.left, y: v.bottom },
            ],
            COLORS.frame,
            [6, 4],
          );
        } else if (!(n instanceof Sprite2D) && n !== root) {
          const g = toScreen(n.globalPosition.x, n.globalPosition.y);
          ctx.strokeStyle = COLORS.marker;
          ctx.beginPath();
          ctx.moveTo(g.x - 5, g.y);
          ctx.lineTo(g.x + 5, g.y);
          ctx.moveTo(g.x, g.y - 5);
          ctx.lineTo(g.x, g.y + 5);
          ctx.stroke();
        }
      }
      const pm = paintingMap();
      if (pm) drawTileOverlay(pm);
      if (selected instanceof Node2D && selected !== root) {
        poly(corners(selected, boxOf(selected)), COLORS.select, pm ? [4, 4] : []);
        if (!selected.owner && !pm) {
          const h = handlesFor(selected);
          ctx.fillStyle = COLORS.select;
          ctx.fillRect(h.scale.x - 4, h.scale.y - 4, 8, 8);
          ctx.beginPath();
          ctx.moveTo(h.top.x, h.top.y);
          ctx.lineTo(h.rotate.x, h.rotate.y);
          ctx.strokeStyle = COLORS.select;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(h.rotate.x, h.rotate.y, 5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    // ---------- rendering loop ----------
    let frame = 0;
    const loop = () => {
      frame = requestAnimationFrame(loop);
      if (!activeRef.current) return;
      viewport.root = store.getState().root;
      const v = view();
      cam.left = v.centerX - W / 2 / v.zoom;
      cam.right = v.centerX + W / 2 / v.zoom;
      cam.top = v.centerY - H / 2 / v.zoom;
      cam.bottom = v.centerY + H / 2 / v.zoom;
      cam.updateProjectionMatrix();
      viewport.render();
      draw();
    };
    loop();

    // ---------- mouse ----------
    type Drag =
      | { kind: "pan"; sx: number; sy: number; cx: number; cy: number }
      | { kind: "move"; node: Node2D; start: { x: number; y: number }; grab: { x: number; y: number } }
      | { kind: "scale"; node: Node2D; startScale: [number, number]; startDist: number }
      | { kind: "rotate"; node: Node2D; startDeg: number; startAngle: number }
      | { kind: "paint"; map: TileMapLayer; stroke: ReturnType<typeof beginStroke>; last: { x: number; y: number }; brush: Brush }
      | { kind: "rect"; map: TileMapLayer; start: { x: number; y: number }; brush: Brush };
    let spaceDown = false;

    const local = (e: PointerEvent | WheelEvent | DragEvent) => {
      const r = overlay.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };

    const onDown = (e: PointerEvent) => {
      overlay.setPointerCapture(e.pointerId);
      const p = local(e);
      const v = view();
      const erasing = e.button === 2 && e.shiftKey && paintingMap();
      if ((e.button === 1 || e.button === 2 || spaceDown) && !erasing) {
        drag = { kind: "pan", sx: p.x, sy: p.y, cx: v.centerX, cy: v.centerY };
        return;
      }
      const pm = paintingMap();
      if (pm && (e.button === 0 || (e.button === 2 && e.shiftKey))) {
        const c = cellAt(pm, p.x, p.y);
        const t = paintRef.current.tool;
        const brush: Brush = t === "erase" || e.button === 2 ? { kind: "erase" } : paintRef.current.brush;
        if (t === "pick") {
          const terrain = pm.getTerrain(c.x, c.y);
          const tile = pm.getCell(c.x, c.y);
          if (terrain >= 0) toolRef.current.setBrush({ kind: "terrain", terrain });
          else if (tile >= 0) toolRef.current.setBrush({ kind: "tile", tile });
          toolRef.current.setTool("paint");
        } else if (t === "fill") {
          const used = pm.getUsedCells();
          const a = cellAt(pm, 0, 0), b = cellAt(pm, W, H);
          const xs = [a.x, b.x, ...used.map((u) => u[0])], ys = [a.y, b.y, ...used.map((u) => u[1])];
          const bounds = { minX: Math.min(...xs) - 1, minY: Math.min(...ys) - 1, maxX: Math.max(...xs) + 1, maxY: Math.max(...ys) + 1 };
          const stroke = beginStroke(pm);
          applyBrush(pm, fillCells(pm, c, bounds), brush);
          stroke.end(store);
        } else if (t === "rect") {
          drag = { kind: "rect", map: pm, start: c, brush };
        } else {
          const stroke = beginStroke(pm);
          applyBrush(pm, [[c.x, c.y]], brush);
          drag = { kind: "paint", map: pm, stroke, last: c, brush };
        }
        return;
      }
      if (e.button !== 0) return;
      const { root, selected } = store.getState();
      if (selected instanceof Node2D && selected !== root && !selected.owner) {
        const h = handlesFor(selected);
        const g = toScreen(selected.globalPosition.x, selected.globalPosition.y);
        if (Math.hypot(p.x - h.rotate.x, p.y - h.rotate.y) < 9) {
          store.beginEdit(selected);
          drag = { kind: "rotate", node: selected, startDeg: selected.rotationDegrees, startAngle: Math.atan2(p.y - g.y, p.x - g.x) };
          return;
        }
        if (Math.abs(p.x - h.scale.x) < 7 && Math.abs(p.y - h.scale.y) < 7) {
          store.beginEdit(selected);
          drag = {
            kind: "scale",
            node: selected,
            startScale: selected.scale.toArray(),
            startDist: Math.max(1, Math.hypot(p.x - g.x, p.y - g.y)),
          };
          return;
        }
      }
      const w = toWorld(p.x, p.y);
      const hit = pickTopmost(root, w.x, w.y, v.zoom);
      const target = hit ? (pickTarget(hit) as Node) : null;
      store.select(target);
      if (target instanceof Node2D && target !== root && !target.owner) {
        store.beginEdit(target);
        drag = { kind: "move", node: target, start: target.globalPosition, grab: w };
      }
    };

    const onMove = (e: PointerEvent) => {
      const p = local(e);
      const pm = paintingMap();
      hover = pm ? cellAt(pm, p.x, p.y) : null;
      if (!drag) return;
      if (drag.kind === "rect") return;
      if (drag.kind === "paint") {
        // Fill in every cell between the last one and this one so fast strokes leave no gaps.
        const c = cellAt(drag.map, p.x, p.y);
        const n = Math.max(Math.abs(c.x - drag.last.x), Math.abs(c.y - drag.last.y));
        const cells: Cell[] = [];
        for (let i = 1; i <= n; i++)
          cells.push([Math.round(drag.last.x + ((c.x - drag.last.x) * i) / n), Math.round(drag.last.y + ((c.y - drag.last.y) * i) / n)]);
        applyBrush(drag.map, cells, drag.brush);
        drag.last = c;
        return;
      }
      if (drag.kind === "pan") {
        const v = view();
        viewRef.current = { ...v, centerX: drag.cx - (p.x - drag.sx) / v.zoom, centerY: drag.cy - (p.y - drag.sy) / v.zoom };
        return;
      }
      const n = drag.node;
      const g = toScreen(n.globalPosition.x, n.globalPosition.y);
      if (drag.kind === "move") {
        const w = toWorld(p.x, p.y);
        // Snap to whole pixels (hold Alt for free movement).
        const round = (x: number) => (e.altKey ? x : Math.round(x));
        n.globalPosition = { x: round(drag.start.x + w.x - drag.grab.x), y: round(drag.start.y + w.y - drag.grab.y) };
      } else if (drag.kind === "scale") {
        const f = Math.hypot(p.x - g.x, p.y - g.y) / drag.startDist;
        const r = (x: number) => Math.round(x * 100) / 100;
        n.scale.set(r(drag.startScale[0] * f), r(drag.startScale[1] * f));
      } else {
        const a = Math.atan2(p.y - g.y, p.x - g.x);
        const deg = drag.startDeg + ((a - drag.startAngle) * 180) / Math.PI;
        n.rotationDegrees = e.shiftKey ? snapAngle(deg, 15) : Math.round(deg);
      }
      store.touched();
    };

    const onUp = () => {
      if (drag?.kind === "paint") drag.stroke.end(store);
      else if (drag?.kind === "rect") {
        const stroke = beginStroke(drag.map);
        if (hover) applyBrush(drag.map, rectCells(drag.start, hover), drag.brush);
        stroke.end(store);
      } else if (drag && drag.kind !== "pan") store.endEdit(drag.node);
      drag = null;
    };
    const onLeave = () => (hover = null);

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = local(e);
      viewRef.current = zoomAt(view(), W, H, p.x, p.y, Math.pow(1.0015, -e.deltaY));
    };

    const onKey = (e: KeyboardEvent) => {
      if (!activeRef.current) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA" || t.closest(".monaco-editor"))) return;
      if (e.code === "Space") spaceDown = e.type === "keydown";
      if (e.type !== "keydown") return;
      const { selected, root } = store.getState();
      if (selected instanceof TileMapLayer && !e.metaKey && !e.ctrlKey) {
        const t = TOOLS.find((x) => x.key === e.key || x.key === e.key.toLowerCase());
        if (t) {
          toolRef.current.setTool(t.id);
          return;
        }
      }
      if ((e.key === "Delete" || e.key === "Backspace") && selected) store.deleteNode(selected);
      if (e.key.toLowerCase() === "f" && selected instanceof Node2D) {
        const g = selected.globalPosition;
        viewRef.current = { ...view(), centerX: g.x, centerY: g.y };
      }
      const nudge = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (nudge && selected instanceof Node2D && selected !== root && !selected.owner) {
        e.preventDefault();
        const step = e.shiftKey ? 8 : 1;
        const pos = selected.position.toArray();
        store.setProp(selected, "position", [pos[0] + nudge[0] * step, pos[1] + nudge[1] * step]);
      }
    };

    // Drop images and scenes from the FileSystem panel straight into the view.
    const onDragOver = (e: DragEvent) => {
      if (isDraggingPath(e)) e.preventDefault();
    };
    const onDrop = async (e: DragEvent) => {
      const path = getDraggedPath(e);
      const proj = projectRef.current;
      if (!path || !proj) return;
      e.preventDefault();
      const p = local(e);
      const w = toWorld(p.x, p.y);
      const { root, selected } = store.getState();
      const parent = selected instanceof Node2D && !selected.owner ? selected : root;
      const placed = await proj.dropFile(path, parent);
      const node = placed ?? store.getState().selected;
      if (node instanceof TileMapLayer) toolRef.current.setTool("paint");
      else if (node instanceof Node2D) node.globalPosition = { x: Math.round(w.x), y: Math.round(w.y) };
      store.touched();
    };

    overlay.addEventListener("pointerdown", onDown);
    overlay.addEventListener("pointermove", onMove);
    overlay.addEventListener("pointerup", onUp);
    overlay.addEventListener("pointerleave", onLeave);
    overlay.addEventListener("wheel", onWheel, { passive: false });
    overlay.addEventListener("contextmenu", (e) => e.preventDefault());
    overlay.addEventListener("dragover", onDragOver);
    overlay.addEventListener("drop", onDrop);
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);

    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      viewport.dispose();
    };
  }, [store]);

  return (
    <div className="view2d" ref={hostRef}>
      <canvas ref={canvasRef} />
      <canvas className="view2d-overlay" ref={overlayRef} />
      {tileMap && (
        <TileMapDock
          key={tileSetPath}
          map={tileMap}
          tool={tool}
          brush={brush}
          onTool={setTool}
          onBrush={setBrush}
          imageUrl={(p) => `/__project/raw?path=${encodeURIComponent(p)}`}
        />
      )}
      <div className="viewport-hint" style={tileMap ? { display: "none" } : undefined}>
        drag to move · corner ▪ scales · ● rotates (Shift snaps) · right/middle-drag or Space+drag pans · scroll zooms · F focus · arrows nudge
      </div>
    </div>
  );
}
