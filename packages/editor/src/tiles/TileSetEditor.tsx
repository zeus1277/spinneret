import { useCallback, useEffect, useRef, useState } from "react";
import type { TileSetData } from "@engine/runtime";
import { registerBuffer, unregisterBuffer } from "../scripting/buffers";
import type { Tabs } from "../state/tabs";
import { addTerrain, blockTerrain, removeTerrain, setTileMask, tileMask, toggleOneWay, toggleSolid } from "./tilesetEdit";

export type TileSetEditorProps = {
  path: string;
  tabs: Tabs;
  active: boolean;
  readText(path: string): Promise<string>;
  writeText(path: string, text: string): Promise<void>;
  /** Image URL for a project path (served by the dev server). */
  imageUrl(path: string): string;
  onSaved(path: string): void;
};

const SIDES = [
  { bit: 1, label: "N", dx: 0, dy: -1 },
  { bit: 2, label: "E", dx: 1, dy: 0 },
  { bit: 4, label: "S", dx: 0, dy: 1 },
  { bit: 8, label: "W", dx: -1, dy: 0 },
];

/** Edit a .tileset.json: tile size, which tiles are solid, and terrains for auto-tiling. */
export default function TileSetEditor({ path, tabs, active, readText, writeText, imageUrl, onSaved }: TileSetEditorProps) {
  const [ts, setTs] = useState<TileSetData | null>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [selected, setSelected] = useState(0);
  const [terrain, setTerrain] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const dirty = useRef(false);
  const tsRef = useRef<TileSetData | null>(null);
  tsRef.current = ts;
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const save = useCallback(async () => {
    if (!tsRef.current) return;
    await writeText(path, JSON.stringify(tsRef.current, null, 2) + "\n");
    dirty.current = false;
    tabs.setDirty(path, false);
    onSaved(path);
  }, [path]);

  useEffect(() => {
    readText(path)
      .then((t) => setTs(JSON.parse(t)))
      .catch((e) => setError(String(e)));
    registerBuffer(path, {
      getText: () => JSON.stringify(tsRef.current, null, 2),
      isDirty: () => dirty.current,
      markSaved: () => {
        dirty.current = false;
        tabs.setDirty(path, false);
      },
      save,
    });
    return () => unregisterBuffer(path);
  }, [path]);

  useEffect(() => {
    if (!ts?.texture) return;
    const i = new Image();
    i.onload = () => setImg(i);
    i.onerror = () => setError(`Couldn't load ${ts.texture}`);
    i.src = imageUrl(ts.texture) + "&v=" + Date.now();
  }, [ts?.texture]);

  const edit = (fn: (d: TileSetData) => void) => {
    if (!ts) return;
    const next: TileSetData = structuredClone(ts);
    fn(next);
    setTs(next);
    dirty.current = true;
    tabs.setDirty(path, true);
  };

  const [tw, th] = ts?.tileSize ?? [16, 16];
  const columns = img ? Math.max(1, Math.floor(img.width / tw)) : 1;
  const rows = img ? Math.max(1, Math.floor(img.height / th)) : 1;
  const zoom = img ? Math.max(1, Math.min(8, Math.floor(560 / Math.max(img.width, img.height)))) : 4;

  // Draw the sheet with its grid, solid tiles and terrain connections.
  useEffect(() => {
    const c = canvasRef.current;
    if (!c || !img || !ts) return;
    c.width = img.width * zoom;
    c.height = img.height * zoom;
    const ctx = c.getContext("2d")!;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = "#2f3341";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    ctx.strokeStyle = "#ffffff30";
    for (let x = 0; x <= columns; x++) {
      ctx.beginPath();
      ctx.moveTo(x * tw * zoom + 0.5, 0);
      ctx.lineTo(x * tw * zoom + 0.5, rows * th * zoom);
      ctx.stroke();
    }
    for (let y = 0; y <= rows; y++) {
      ctx.beginPath();
      ctx.moveTo(0, y * th * zoom + 0.5);
      ctx.lineTo(columns * tw * zoom, y * th * zoom + 0.5);
      ctx.stroke();
    }
    const cell = (i: number) => ({ x: (i % columns) * tw * zoom, y: Math.floor(i / columns) * th * zoom, w: tw * zoom, h: th * zoom });
    for (const [k, v] of Object.entries(ts.tiles)) {
      if (!v.solid) continue;
      const r = cell(Number(k));
      ctx.fillStyle = "#ff4d4d33";
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.fillStyle = "#ff6b6b";
      ctx.fillRect(r.x + 2, r.y + 2, 5, 5);
      if (v.oneWay) {
        ctx.fillStyle = "#4fa3e8";
        ctx.fillRect(r.x, r.y, r.w, 3);
      }
    }
    const t = ts.terrains[terrain];
    if (t) {
      ctx.strokeStyle = t.color;
      ctx.fillStyle = t.color;
      ctx.lineWidth = 2;
      for (const [m, tile] of Object.entries(t.tiles)) {
        const r = cell(tile);
        const cx = r.x + r.w / 2;
        const cy = r.y + r.h / 2;
        ctx.beginPath();
        ctx.arc(cx, cy, 2.5, 0, Math.PI * 2);
        ctx.fill();
        for (const s of SIDES) {
          if (!(Number(m) & s.bit)) continue;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + (s.dx * r.w) / 2.2, cy + (s.dy * r.h) / 2.2);
          ctx.stroke();
        }
      }
      ctx.lineWidth = 1;
    }
    const s = cell(selected);
    ctx.strokeStyle = "#ffb347";
    ctx.lineWidth = 2;
    ctx.strokeRect(s.x + 1, s.y + 1, s.w - 2, s.h - 2);
    ctx.lineWidth = 1;
  });

  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        save().catch((err) => alert(String(err)));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, save]);

  if (error) return <div className="hint">{error}</div>;
  if (!ts) return <div className="hint">Loading {path}…</div>;

  const mask = tileMask(ts, terrain, selected);
  /** The tile under the mouse (read from the event, so double-clicks hit the tile just clicked). */
  const tileAt = (e: React.MouseEvent) => {
    const r = (e.target as HTMLCanvasElement).getBoundingClientRect();
    const col = Math.floor((e.clientX - r.left) / (tw * zoom));
    const row = Math.floor((e.clientY - r.top) / (th * zoom));
    return col >= 0 && row >= 0 && col < columns && row < rows ? row * columns + col : null;
  };
  const t = ts.terrains[terrain];

  return (
    <div className="tileset-editor">
      <div className="ts-sheet">
        <canvas
          ref={canvasRef}
          className="ts-canvas"
          onClick={(e) => {
            const i = tileAt(e);
            if (i !== null) setSelected(i);
          }}
          onDoubleClick={(e) => {
            const i = tileAt(e);
            if (i !== null) edit((d) => toggleSolid(d, i));
          }}
        />
        <div className="hint small">Click a tile to select it · double-click toggles Solid (red) · lines show which sides connect in the selected terrain</div>
      </div>
      <div className="ts-side">
        <div className="panel-title">
          TileSet <div className="spacer" />
          <button className="play" onClick={() => save().catch((e) => alert(String(e)))} title="Save (Ctrl/Cmd+S)">
            Save
          </button>
        </div>
        <div className="prop">
          <span>Image</span>
          <span className="hint small">{ts.texture}</span>
        </div>
        <div className="prop">
          <span>Tile size</span>
          <div className="vec3">
            <input type="number" min={1} value={tw} onChange={(e) => edit((d) => (d.tileSize = [Math.max(1, +e.target.value || 1), th]))} />
            <input type="number" min={1} value={th} onChange={(e) => edit((d) => (d.tileSize = [tw, Math.max(1, +e.target.value || 1)]))} />
          </div>
        </div>

        <div className="panel-title">Tile {selected}</div>
        <div className="prop">
          <span>Solid</span>
          <input type="checkbox" checked={!!ts.tiles[String(selected)]?.solid} onChange={() => edit((d) => toggleSolid(d, selected))} />
        </div>
        <div className="prop" title="Only blocks from above: players jump up through it and land on top">
          <span>One-way</span>
          <input type="checkbox" checked={!!ts.tiles[String(selected)]?.oneWay} onChange={() => edit((d) => toggleOneWay(d, selected))} />
        </div>

        <div className="panel-title">
          Terrains <div className="spacer" />
          <button
            title="New terrain (e.g. Grass, Stone, Water)"
            onClick={() => {
              const name = prompt("Terrain name:", "Grass")?.trim();
              if (name) edit((d) => setTerrain(addTerrain(d, name)));
            }}
          >
            ＋
          </button>
        </div>
        {ts.terrains.map((x, i) => (
          <div key={i} className={"tree-row" + (i === terrain ? " selected" : "")} onClick={() => setTerrain(i)}>
            <input type="color" value={x.color} onChange={(e) => edit((d) => (d.terrains[i].color = e.target.value))} onClick={(e) => e.stopPropagation()} />{" "}
            {x.name} <span className="hint small">({Object.keys(x.tiles).length}/16 tiles)</span>
            <span className="badge" title="Delete terrain" onClick={(e) => (e.stopPropagation(), edit((d) => removeTerrain(d, i)), setTerrain(0))}>
              🗑
            </span>
          </div>
        ))}
        {t && (
          <div className="ts-terrain">
            <button
              title="If your sheet has the standard 4×4 terrain block, select its top-left tile and click this"
              onClick={() => edit((d) => (d.terrains[terrain].tiles = blockTerrain(selected, columns)))}
            >
              Fill from 4×4 block starting at tile {selected}
            </button>
            <div className="prop">
              <span>Tile {selected}</span>
              <label>
                <input type="checkbox" checked={mask !== null} onChange={(e) => edit((d) => setTileMask(d, terrain, selected, e.target.checked ? 0 : null))} /> in {t.name}
              </label>
            </div>
            {mask !== null && (
              <div className="ts-sides">
                <span className="hint small">Connects on:</span>
                {SIDES.map((s) => (
                  <button key={s.bit} className={mask & s.bit ? "on" : ""} onClick={() => edit((d) => setTileMask(d, terrain, selected, mask ^ s.bit))}>
                    {s.label}
                  </button>
                ))}
              </div>
            )}
            <div className="hint small">
              Each of the 16 combinations of connected sides needs a tile; missing ones fall back to the fully-connected tile.
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
