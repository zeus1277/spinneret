import { getDraggedPath, isDraggingPath } from "../dnd";
import { isSoundFile } from "../anim/ops";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  addFrame,
  addLayer,
  composite,
  deserialize,
  duplicateFrame,
  exportSheet,
  fill,
  getCel,
  hexToRGBA,
  History,
  line,
  moveLayer,
  pencil,
  pick,
  rect,
  removeFrame,
  removeLayer,
  rgbaToHex,
  serialize,
  type PixelDoc,
  type Tag,
} from "./model";
import { rgbaToCanvas, rgbaToPngBlob } from "./io";
import { registerBuffer, unregisterBuffer } from "../scripting/buffers";
import type { Tabs } from "../state/tabs";

type Tool = "pencil" | "eraser" | "line" | "rect" | "fill" | "picker";
const TOOLS: { id: Tool; icon: string; key: string; label: string }[] = [
  { id: "pencil", icon: "✏️", key: "b", label: "Pencil (B)" },
  { id: "eraser", icon: "🩹", key: "e", label: "Eraser (E) — or right-click with any tool" },
  { id: "line", icon: "╱", key: "l", label: "Line (L)" },
  { id: "rect", icon: "▭", key: "r", label: "Rectangle (R) — hold Shift to fill" },
  { id: "fill", icon: "🪣", key: "g", label: "Fill (G)" },
  { id: "picker", icon: "💧", key: "i", label: "Eyedropper (I)" },
];
const CLEAR = [0, 0, 0, 0];

export type PixelEditorProps = {
  path: string;
  tabs: Tabs;
  active: boolean;
  readText(path: string): Promise<string>;
  writeText(path: string, text: string): Promise<void>;
  writeBytes(path: string, data: Blob): Promise<void>;
  /** Called after the PNG is written so the scene shows the new pixels. */
  onExported(pngPath: string): void;
};

/** Where the exported files go: hero.pixel → hero.png + hero.sprite.json */
export const exportPaths = (pixelPath: string) => {
  const base = pixelPath.replace(/\.pixel$/, "");
  return { png: `${base}.png`, sprite: `${base}.sprite.json` };
};

/** The built-in pixel art editor: draw, animate, and save straight into the project. */
export default function PixelEditor({ path, tabs, active, readText, writeText, writeBytes, onExported }: PixelEditorProps) {
  const docRef = useRef<PixelDoc | null>(null);
  const histRef = useRef(new History());
  const [, setVersion] = useState(0);
  const bump = useCallback(() => setVersion((v) => v + 1), []);
  const [error, setError] = useState<string | null>(null);

  const [tool, setTool] = useState<Tool>("pencil");
  const [color, setColor] = useState("#1d1a2b");
  const [frame, setFrame] = useState(0);
  const [layer, setLayer] = useState(0);
  const [zoom, setZoom] = useState(16);
  const [onion, setOnion] = useState(true);
  const [playing, setPlaying] = useState<string | null>(null);
  const dirtyRef = useRef(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  const markDirty = () => {
    dirtyRef.current = true;
    tabs.setDirty(path, true);
    bump();
  };

  const save = useCallback(async () => {
    const d = docRef.current;
    if (!d) return;
    const { png, sprite } = exportPaths(path);
    const sheet = exportSheet(d, png);
    await writeText(path, serialize(d));
    await writeBytes(png, await rgbaToPngBlob(sheet.rgba, sheet.width, sheet.height));
    await writeText(sprite, JSON.stringify(sheet.sprite, null, 2) + "\n");
    dirtyRef.current = false;
    tabs.setDirty(path, false);
    onExported(png);
  }, [path]);

  // ---------- load ----------
  useEffect(() => {
    let cancelled = false;
    readText(path)
      .then((t) => {
        if (cancelled) return;
        docRef.current = deserialize(t);
        histRef.current = new History();
        bump();
      })
      .catch((e) => setError(String(e)));
    registerBuffer(path, {
      getText: () => (docRef.current ? serialize(docRef.current) : ""),
      isDirty: () => dirtyRef.current,
      markSaved: () => {
        dirtyRef.current = false;
        tabs.setDirty(path, false);
      },
      save,
    });
    return () => {
      cancelled = true;
      unregisterBuffer(path);
    };
  }, [path]);

  const d = docRef.current;
  const f = d ? Math.min(frame, d.frames.length - 1) : 0;
  const l = d ? Math.min(layer, d.layers.length - 1) : 0;

  // ---------- drawing the canvas ----------
  const draw = useCallback(() => {
    const doc = docRef.current;
    const c = canvasRef.current;
    if (!doc || !c) return;
    c.width = doc.width * zoom;
    c.height = doc.height * zoom;
    const ctx = c.getContext("2d")!;
    ctx.imageSmoothingEnabled = false;
    // checkerboard = transparent
    const cell = Math.max(4, zoom / 2);
    for (let y = 0; y < c.height; y += cell)
      for (let x = 0; x < c.width; x += cell) {
        ctx.fillStyle = (x / cell + y / cell) % 2 ? "#3a3f4e" : "#2f3341";
        ctx.fillRect(x, y, cell, cell);
      }
    const frameShown = playing ? frame : f;
    if (onion && !playing && frameShown > 0) {
      ctx.globalAlpha = 0.25;
      ctx.drawImage(rgbaToCanvas(composite(doc, frameShown - 1), doc.width, doc.height), 0, 0, c.width, c.height);
      ctx.globalAlpha = 1;
    }
    ctx.drawImage(rgbaToCanvas(composite(doc, frameShown), doc.width, doc.height), 0, 0, c.width, c.height);
    if (zoom >= 6) {
      ctx.strokeStyle = "#ffffff14";
      ctx.beginPath();
      for (let x = 0; x <= doc.width; x++) {
        ctx.moveTo(x * zoom + 0.5, 0);
        ctx.lineTo(x * zoom + 0.5, c.height);
      }
      for (let y = 0; y <= doc.height; y++) {
        ctx.moveTo(0, y * zoom + 0.5);
        ctx.lineTo(c.width, y * zoom + 0.5);
      }
      ctx.stroke();
    }
  }, [zoom, onion, f, frame, playing]);

  useEffect(draw);

  // Fit the sprite to the view when it first loads.
  useEffect(() => {
    const doc = docRef.current;
    const wrap = wrapRef.current;
    if (!doc || !wrap) return;
    const fit = Math.floor(Math.min((wrap.clientWidth - 40) / doc.width, (wrap.clientHeight - 40) / doc.height));
    setZoom(Math.max(1, Math.min(48, fit)));
  }, [docRef.current]);

  // ---------- preview playback ----------
  useEffect(() => {
    if (!playing || !d) return;
    const tag: Tag = d.tags.find((t) => t.name === playing) ?? { name: "all", from: 0, to: d.frames.length - 1, fps: 8, loop: true };
    let i = tag.from;
    setFrame(i);
    const id = setInterval(() => {
      i = i >= tag.to ? tag.from : i + 1;
      setFrame(i);
    }, 1000 / Math.max(1, tag.fps));
    return () => clearInterval(id);
  }, [playing]);

  // ---------- painting ----------
  const stroke = useRef<{ x: number; y: number; startX: number; startY: number; before: Uint8ClampedArray; erase: boolean } | null>(null);

  const cellAt = (e: React.PointerEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: Math.floor((e.clientX - r.left) / zoom), y: Math.floor((e.clientY - r.top) / zoom) };
  };

  const onDown = (e: React.PointerEvent) => {
    if (!d || playing) return;
    if (e.button === 1) return;
    e.preventDefault();
    (e.target as Element).setPointerCapture(e.pointerId);
    const { x, y } = cellAt(e);
    const erase = e.button === 2 || tool === "eraser";
    const c = erase ? CLEAR : hexToRGBA(color);
    const cel = getCel(d, f, l);
    if (tool === "picker" && !erase) {
      const p = pick(d, f, Math.min(d.width - 1, Math.max(0, x)), Math.min(d.height - 1, Math.max(0, y)));
      if (p[3]) setColor(rgbaToHex(p));
      return;
    }
    histRef.current.beginStroke(d, f, l);
    if (tool === "fill" && !erase) {
      if (fill(cel, d.width, d.height, x, y, c)) markDirty();
      histRef.current.endStroke();
      draw();
      return;
    }
    stroke.current = { x, y, startX: x, startY: y, before: cel.slice(), erase };
    if (pencil(cel, d.width, d.height, x, y, c)) markDirty();
    draw();
  };

  const onMove = (e: React.PointerEvent) => {
    const s = stroke.current;
    if (!s || !d) return;
    const { x, y } = cellAt(e);
    if (x === s.x && y === s.y) return;
    const cel = getCel(d, f, l);
    const c = s.erase ? CLEAR : hexToRGBA(color);
    if (tool === "line" || tool === "rect") {
      // Shapes preview live: start again from the pixels before the drag.
      cel.set(s.before);
      if (tool === "line") line(cel, d.width, d.height, s.startX, s.startY, x, y, c);
      else rect(cel, d.width, d.height, s.startX, s.startY, x, y, c, e.shiftKey);
    } else {
      line(cel, d.width, d.height, s.x, s.y, x, y, c);
    }
    s.x = x;
    s.y = y;
    markDirty();
    draw();
  };

  const onUp = () => {
    if (!stroke.current) return;
    stroke.current = null;
    histRef.current.endStroke();
    bump();
  };

  // ---------- structure changes (undoable) ----------
  const change = (fn: (doc: PixelDoc) => void) => {
    if (!d) return;
    histRef.current.record(d, () => fn(d));
    markDirty();
  };

  // ---------- keyboard ----------
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) return;
      const doc = docRef.current;
      if (!doc) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "s") {
        e.preventDefault();
        save().catch((err) => alert(String(err)));
      } else if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) histRef.current.redo(doc);
        else histRef.current.undo(doc);
        markDirty();
      } else if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        histRef.current.redo(doc);
        markDirty();
      } else if (!mod) {
        const found = TOOLS.find((x) => x.key === e.key.toLowerCase());
        if (found) setTool(found.id);
        if (e.key === ",") setFrame((v) => Math.max(0, v - 1));
        if (e.key === ".") setFrame((v) => Math.min(doc.frames.length - 1, v + 1));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, save]);

  if (error) return <div className="hint">Couldn't open {path}: {error}</div>;
  if (!d) return <div className="hint">Loading {path}…</div>;

  const thumbs = d.frames.map((_, i) => rgbaToCanvas(composite(d, i), d.width, d.height).toDataURL());

  return (
    <div className="pixel-editor">
      <div className="px-tools">
        {TOOLS.map((t) => (
          <button key={t.id} className={tool === t.id ? "on" : ""} title={t.label} onClick={() => setTool(t.id)}>
            {t.icon}
          </button>
        ))}
        <div className="px-swatch" style={{ background: color }} title="Current color" />
      </div>

      <div
        className="px-canvas-wrap"
        ref={wrapRef}
        onWheel={(e) => setZoom((z) => Math.max(1, Math.min(64, Math.round(z * (e.deltaY < 0 ? 1.25 : 0.8)) || 1)))}
      >
        <canvas
          ref={canvasRef}
          className="px-canvas"
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onContextMenu={(e) => e.preventDefault()}
        />
        <div className="px-status">
          {d.width}×{d.height} · frame {f + 1}/{d.frames.length} · {zoom}× zoom · scroll to zoom · right-click erases · , . change frame
        </div>
      </div>

      <div className="px-side">
        <div className="panel-title">
          Color <div className="spacer" />
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
        </div>
        <div className="px-palette">
          {d.palette.map((c, i) => (
            <div
              key={i}
              className={"px-chip" + (c === color ? " on" : "")}
              style={{ background: c }}
              title={c}
              onClick={() => setColor(c)}
              onContextMenu={(e) => {
                e.preventDefault();
                change((doc) => doc.palette.splice(i, 1));
              }}
            />
          ))}
          <div className="px-chip add" title="Add current color to palette (right-click a color to remove)" onClick={() => !d.palette.includes(color) && change((doc) => doc.palette.push(color))}>
            ＋
          </div>
        </div>

        <div className="panel-title">
          Layers <div className="spacer" />
          <button title="New layer" onClick={() => change((doc) => setLayer(addLayer(doc, undefined, l + 1)))}>＋</button>
          <button title="Move up" disabled={l >= d.layers.length - 1} onClick={() => change((doc) => (moveLayer(doc, l, l + 1), setLayer(l + 1)))}>↑</button>
          <button title="Move down" disabled={l <= 0} onClick={() => change((doc) => (moveLayer(doc, l, l - 1), setLayer(l - 1)))}>↓</button>
          <button title="Delete layer" disabled={d.layers.length <= 1} onClick={() => change((doc) => removeLayer(doc, l))}>🗑</button>
        </div>
        <div className="px-layers">
          {[...d.layers.keys()].reverse().map((i) => (
            <div key={i} className={"tree-row" + (i === l ? " selected" : "")} onClick={() => setLayer(i)}>
              <span
                className="icon"
                title="Show/hide"
                onClick={(e) => {
                  e.stopPropagation();
                  change((doc) => (doc.layers[i].visible = !doc.layers[i].visible));
                }}
              >
                {d.layers[i].visible ? "👁" : "◌"}
              </span>
              <span
                onDoubleClick={() => {
                  const name = prompt("Layer name:", d.layers[i].name)?.trim();
                  if (name) change((doc) => (doc.layers[i].name = name));
                }}
              >
                {d.layers[i].name}
              </span>
            </div>
          ))}
        </div>

        <div className="panel-title">
          Animations <div className="spacer" />
          <button
            title="New animation from the current frame"
            onClick={() => {
              const name = prompt("Animation name (e.g. idle, run, jump):", "")?.trim();
              if (name && !d.tags.some((t) => t.name === name)) change((doc) => doc.tags.push({ name, from: f, to: f, fps: 8, loop: true }));
            }}
          >
            ＋
          </button>
        </div>
        <div className="px-tags">
          {d.tags.length === 0 && <div className="hint small">Name groups of frames (idle, run…) so AnimatedSprite2D can play them.</div>}
          {d.tags.map((t, i) => (
            <div key={t.name} className="px-tag">
              <b>{t.name}</b>
              <label>
                from <input type="number" min={1} max={d.frames.length} value={t.from + 1} onChange={(e) => change((doc) => (doc.tags[i].from = Math.max(0, Math.min(doc.frames.length - 1, +e.target.value - 1))))} />
              </label>
              <label>
                to <input type="number" min={1} max={d.frames.length} value={t.to + 1} onChange={(e) => change((doc) => (doc.tags[i].to = Math.max(doc.tags[i].from, Math.min(doc.frames.length - 1, +e.target.value - 1))))} />
              </label>
              <label>
                fps <input type="number" min={1} max={60} value={t.fps} onChange={(e) => change((doc) => (doc.tags[i].fps = Math.max(1, +e.target.value || 1)))} />
              </label>
              <label title="Loop">
                <input type="checkbox" checked={t.loop} onChange={(e) => change((doc) => (doc.tags[i].loop = e.target.checked))} /> loop
              </label>
              <button className="small" title="Preview" onClick={() => setPlaying(playing === t.name ? null : t.name)}>
                {playing === t.name ? "■" : "▶"}
              </button>
              <button className="small" title="Delete animation" onClick={() => change((doc) => doc.tags.splice(i, 1))}>
                🗑
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="px-frames">
        <div className="px-frame-buttons">
          <button title="New empty frame" onClick={() => change((doc) => setFrame(addFrame(doc, f + 1)))}>＋</button>
          <button title="Duplicate frame" onClick={() => change((doc) => setFrame(duplicateFrame(doc, f)))}>⎘</button>
          <button title="Delete frame" disabled={d.frames.length <= 1} onClick={() => change((doc) => (removeFrame(doc, f), setFrame(Math.max(0, f - 1))))}>🗑</button>
          <button title="Play all frames" onClick={() => setPlaying(playing ? null : "__all")}>{playing ? "■" : "▶"}</button>
          <label title="Show the previous frame faintly while drawing">
            <input type="checkbox" checked={onion} onChange={(e) => setOnion(e.target.checked)} /> onion skin
          </label>
          <div className="spacer" />
          <button className="play" title="Save (Ctrl/Cmd+S) — writes .pixel, .png and .sprite.json" onClick={() => save().catch((e) => alert(String(e)))}>
            Save
          </button>
        </div>
        <div className="px-strip">
          {thumbs.map((src, i) => (
            <div
              key={i}
              className={"px-thumb" + (i === (playing ? frame : f) ? " on" : "")}
              onClick={() => (setPlaying(null), setFrame(i))}
              title="Drag a sound file here to play it when this frame shows"
              onDragOver={(e) => {
                if (isDraggingPath(e)) e.preventDefault();
              }}
              onDrop={(e) => {
                const path = getDraggedPath(e);
                if (!path || !isSoundFile(path)) return;
                e.preventDefault();
                change((doc) => (doc.frames[i].sound = path));
              }}
            >
              <img src={src} alt={`frame ${i + 1}`} />
              <span>{i + 1}</span>
              {d.frames[i]?.sound && (
                <span
                  className="px-sound"
                  title={`🔊 ${d.frames[i].sound} plays on this frame. Click to remove.`}
                  onClick={(e) => {
                    e.stopPropagation();
                    change((d2) => delete d2.frames[i].sound);
                  }}
                >
                  🔊
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
