import { useEffect, useRef } from "react";
import * as THREE from "three";
import {
  Area2D,
  Camera2D,
  CollisionShape2D,
  Node2D,
  Sprite2D,
  Viewport,
  type Node,
} from "@engine/runtime";
import { pickTarget, type EditorStore } from "../state/editorStore";
import type { ProjectActions } from "../App";
import { getDraggedPath, isDraggingPath } from "../dnd";
import { screenToWorld, worldToScreen, zoomAt, pickTopmost, snapAngle, nodes2dInDrawOrder, type View2D } from "./math";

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

function boxOf(n: Node2D) {
  if (n instanceof Sprite2D) return n.localRect();
  if (n instanceof CollisionShape2D) {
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
        if (n instanceof CollisionShape2D) {
          const color = n.parent instanceof Area2D ? COLORS.area : COLORS.shape;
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
          const g = n.globalPosition;
          const w = d.width / (n.zoom || 1);
          const h = d.height / (n.zoom || 1);
          poly(
            [
              { x: g.x - w / 2, y: g.y - h / 2 },
              { x: g.x + w / 2, y: g.y - h / 2 },
              { x: g.x + w / 2, y: g.y + h / 2 },
              { x: g.x - w / 2, y: g.y + h / 2 },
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
      if (selected instanceof Node2D && selected !== root) {
        poly(corners(selected, boxOf(selected)), COLORS.select);
        if (!selected.owner) {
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
      | { kind: "rotate"; node: Node2D; startDeg: number; startAngle: number };
    let drag: Drag | null = null;
    let spaceDown = false;

    const local = (e: PointerEvent | WheelEvent | DragEvent) => {
      const r = overlay.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };

    const onDown = (e: PointerEvent) => {
      overlay.setPointerCapture(e.pointerId);
      const p = local(e);
      const v = view();
      if (e.button === 1 || e.button === 2 || spaceDown) {
        drag = { kind: "pan", sx: p.x, sy: p.y, cx: v.centerX, cy: v.centerY };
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
      if (!drag) return;
      const p = local(e);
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
      if (drag && drag.kind !== "pan") store.endEdit(drag.node);
      drag = null;
    };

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
      if (node instanceof Node2D) node.globalPosition = { x: Math.round(w.x), y: Math.round(w.y) };
      store.touched();
    };

    overlay.addEventListener("pointerdown", onDown);
    overlay.addEventListener("pointermove", onMove);
    overlay.addEventListener("pointerup", onUp);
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
      <div className="viewport-hint">
        drag to move · corner ▪ scales · ● rotates (Shift snaps) · right/middle-drag or Space+drag pans · scroll zooms · F focus · arrows nudge
      </div>
    </div>
  );
}
