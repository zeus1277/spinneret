import { useEffect, useReducer, useRef } from "react";
import type { TileMapLayer } from "@engine/runtime";
import type { Brush } from "./paint";

export type TileTool = "select" | "paint" | "rect" | "fill" | "erase" | "pick";

export const TOOLS: { id: TileTool; icon: string; label: string; key: string }[] = [
  { id: "select", icon: "↖", label: "Select / move (Esc)", key: "Escape" },
  { id: "paint", icon: "✎", label: "Paint (D)", key: "d" },
  { id: "rect", icon: "▭", label: "Rectangle (R)", key: "r" },
  { id: "fill", icon: "◩", label: "Bucket fill (B)", key: "b" },
  { id: "erase", icon: "⌫", label: "Erase (E) — or right-click while painting", key: "e" },
  { id: "pick", icon: "⊙", label: "Pick tile from map (I)", key: "i" },
];

type Props = {
  map: TileMapLayer;
  tool: TileTool;
  brush: Brush;
  onTool(t: TileTool): void;
  onBrush(b: Brush): void;
  imageUrl(path: string): string;
};

/** Bottom dock in the 2D view while a TileMapLayer is selected: tools, terrains and the tile palette. */
export function TileMapDock({ map, tool, brush, onTool, onBrush, imageUrl }: Props) {
  const [, rerender] = useReducer((x: number) => x + 1, 0);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ts = map.loadedTileSet;

  // The tileset loads asynchronously; redraw once it arrives (or changes).
  useEffect(() => {
    let alive = true;
    map.loaded.then(() => alive && rerender());
    return () => {
      alive = false;
    };
  }, [map, map.tileSet]);

  const zoom = 2;
  useEffect(() => {
    const c = canvasRef.current;
    if (!c || !ts) return;
    const img = new Image();
    img.onload = () => {
      c.width = img.width * zoom;
      c.height = img.height * zoom;
      const ctx = c.getContext("2d")!;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, 0, 0, c.width, c.height);
      if (brush.kind === "tile") {
        const [tw, th] = ts.data.tileSize;
        ctx.strokeStyle = "#ffb347";
        ctx.lineWidth = 2;
        ctx.strokeRect((brush.tile % ts.columns) * tw * zoom + 1, Math.floor(brush.tile / ts.columns) * th * zoom + 1, tw * zoom - 2, th * zoom - 2);
      }
    };
    img.src = imageUrl(ts.data.texture);
  }, [ts, brush]);

  return (
    <div className="tilemap-dock" onPointerDown={(e) => e.stopPropagation()}>
      <div className="tm-tools">
        {TOOLS.map((t) => (
          <button key={t.id} className={tool === t.id ? "on" : ""} title={t.label} onClick={() => onTool(t.id)}>
            {t.icon}
          </button>
        ))}
      </div>
      {!map.tileSet ? (
        <div className="hint">Pick a TileSet for this layer in the Inspector, or make one with 🧱＋ in FileSystem.</div>
      ) : !ts ? (
        <div className="hint">Loading {map.tileSet}…</div>
      ) : (
        <>
          {ts.data.terrains.length > 0 && (
            <div className="tm-terrains">
              {ts.data.terrains.map((t, i) => (
                <button
                  key={i}
                  className={brush.kind === "terrain" && brush.terrain === i ? "on" : ""}
                  title="Paint this terrain — edges and corners pick themselves"
                  onClick={() => (onBrush({ kind: "terrain", terrain: i }), tool === "select" || tool === "erase" || tool === "pick" ? onTool("paint") : null)}
                >
                  <span className="swatch" style={{ background: t.color }} /> {t.name}
                </button>
              ))}
            </div>
          )}
          <div className="tm-palette">
            <canvas
              ref={canvasRef}
              title="Click a tile to paint with it"
              onClick={(e) => {
                const r = (e.target as HTMLCanvasElement).getBoundingClientRect();
                const [tw, th] = ts.data.tileSize;
                const col = Math.floor((e.clientX - r.left) / (tw * zoom));
                const row = Math.floor((e.clientY - r.top) / (th * zoom));
                if (col < 0 || row < 0 || col >= ts.columns || row >= ts.rows) return;
                onBrush({ kind: "tile", tile: row * ts.columns + col });
                if (tool === "select" || tool === "erase" || tool === "pick") onTool("paint");
              }}
            />
          </div>
        </>
      )}
    </div>
  );
}
