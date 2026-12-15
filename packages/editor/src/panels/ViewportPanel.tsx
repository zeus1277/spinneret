import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { TransformControls } from "three/examples/jsm/controls/TransformControls.js";
import { Viewport, Node3D, type Node } from "@engine/runtime";
import { pickTarget, type EditorStore } from "../state/editorStore";
import type { ProjectActions } from "../App";
import { getDraggedPath, isDraggingPath } from "../dnd";
import { EditorIcons } from "../editorIcons";

/** Find the node a clicked three.js object belongs to. */
function nodeOf(obj: THREE.Object3D | null): Node | null {
  for (let o = obj; o; o = o.parent) if (o.userData.node) return o.userData.node as Node;
  return null;
}

function typingInField(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA");
}

export function ViewportPanel({ store, project, active = true }: { store: EditorStore; project?: ProjectActions; active?: boolean }) {
  const activeRef = useRef(active);
  activeRef.current = active;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const modeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const viewport = new Viewport(canvas, store.getState().root);
    // Like Godot, the 3D view shows 3D only; 2D has its own tab.
    viewport.draw2D = false;

    // The editor looks through its own camera, not the game's.
    const editorCam = new THREE.PerspectiveCamera(60, 1, 0.05, 2000);
    editorCam.position.set(4, 3.5, 6);
    viewport.cameraOverride = editorCam;

    const grid = new THREE.GridHelper(20, 20, "#888", "#555");
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.5;
    viewport.scene.add(grid);

    // Clicking UI in the editor selects it instead of pressing it.
    const onUiPointer = (e: Event) => {
      let el = e.target as (HTMLElement & { __node?: Node }) | null;
      while (el && !el.__node) el = el.parentElement as typeof el;
      if (!el?.__node) return;
      e.preventDefault();
      e.stopPropagation();
      store.select(pickTarget(el.__node));
    };
    viewport.uiLayer?.addEventListener("pointerdown", onUiPointer, true);

    const icons = new EditorIcons();
    viewport.scene.add(icons.group);

    const orbit = new OrbitControls(editorCam, canvas);
    orbit.enableDamping = true;

    const gizmo = new TransformControls(editorCam, canvas);
    viewport.scene.add(gizmo.getHelper());
    let justDragged = false;
    gizmo.addEventListener("dragging-changed", (e) => {
      orbit.enabled = !e.value;
      const s = store.getState().selected;
      if (e.value) justDragged = true;
      if (s instanceof Node3D) {
        if (e.value) store.beginEdit(s);
        else store.endEdit(s);
      }
    });
    gizmo.addEventListener("objectChange", () => store.touched());

    const outline = new THREE.BoxHelper(new THREE.Object3D(), "#ffb347");
    outline.visible = false;
    viewport.scene.add(outline);

    const setMode = (mode: "translate" | "rotate" | "scale") => {
      gizmo.setMode(mode);
      if (modeRef.current) modeRef.current.dataset.mode = mode;
    };

    const syncSelection = () => {
      const { root, selected } = store.getState();
      viewport.root = root;
      // Parts of a prefab can't be moved here (edit the original), so no gizmo for them.
      if (selected instanceof Node3D && selected.parent !== null && !selected.owner) {
        gizmo.attach(selected.object3d);
        outline.setFromObject(selected.object3d);
        outline.visible = true;
      } else {
        gizmo.detach();
        outline.visible = false;
      }
    };
    syncSelection();
    const unsubscribe = store.subscribe(syncSelection);

    // Click (not drag) to select.
    const ray = new THREE.Raycaster();
    let down: { x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => {
      down = { x: e.clientX, y: e.clientY };
      justDragged = false;
    };
    const onUp = (e: PointerEvent) => {
      if (!down || justDragged) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      down = null;
      if (moved > 4) return;
      const rect = canvas.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );
      ray.setFromCamera(ndc, editorCam);
      const hit = ray
        .intersectObjects(viewport.scene.children, true)
        .map((h) => nodeOf(h.object))
        .find((n) => n !== null);
      store.select(hit ? pickTarget(hit) : null);
    };
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointerup", onUp);

    const onKey = (e: KeyboardEvent) => {
      if (!activeRef.current || typingInField(e) || e.ctrlKey || e.metaKey) return;
      const k = e.key.toLowerCase();
      if (k === "w") setMode("translate");
      if (k === "e") setMode("rotate");
      if (k === "r") setMode("scale");
      if (k === "delete" || k === "backspace") {
        const s = store.getState().selected;
        if (s) store.deleteNode(s);
      }
      if (k === "f") {
        const s = store.getState().selected;
        if (s instanceof Node3D) {
          const p = new THREE.Vector3();
          s.object3d.getWorldPosition(p);
          orbit.target.copy(p);
        }
      }
    };
    window.addEventListener("keydown", onKey);

    const fit = () => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      viewport.resize(w, h);
    };
    const observer = new ResizeObserver(fit);
    observer.observe(canvas);
    fit();

    let frame = 0;
    const loop = () => {
      frame = requestAnimationFrame(loop);
      if (!activeRef.current) return;
      orbit.update();
      icons.update(store.getState().root);
      if (outline.visible) outline.update();
      viewport.render();
    };
    loop();

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      unsubscribe();
      window.removeEventListener("keydown", onKey);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointerup", onUp);
      gizmo.detach();
      gizmo.dispose();
      orbit.dispose();
      viewport.dispose();
    };
  }, [store]);

  return (
    <div
      className="viewport"
      onDragOver={(e) => {
        if (isDraggingPath(e) || e.dataTransfer.types.includes("Files")) e.preventDefault();
      }}
      onDrop={async (e) => {
        if (!project) return;
        e.preventDefault();
        const root = store.getState().root;
        const path = getDraggedPath(e);
        if (path) return project.dropFile(path, root);
        if (e.dataTransfer.files.length) {
          const saved = await project.uploadFiles([...e.dataTransfer.files]).catch((err) => {
            alert(String(err));
            return [] as string[];
          });
          for (const p of saved) await project.dropFile(p, root);
        }
      }}
    >
      <canvas ref={canvasRef} />
      <div className="viewport-hint" ref={modeRef} data-mode="translate">
        <b>W</b> move · <b>E</b> rotate · <b>R</b> scale · <b>F</b> focus · drag to orbit · right-drag pan · scroll zoom
      </div>
    </div>
  );
}
