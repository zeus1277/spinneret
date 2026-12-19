import { useEffect, useMemo, useState } from "react";
import type { ProjectActions } from "../App";
import { setDraggedPath } from "../dnd";
import { assetKind, filterAssets, type AssetKind } from "./assets";
import { clearPreviews, renderPreview } from "./previews";

const ICON: Record<AssetKind, string> = {
  image: "🖼",
  sprite: "🎞",
  tileset: "🧱",
  pixel: "🎨",
  scene: "🎬",
  model: "🧊",
  audio: "🔊",
  script: "📜",
  other: "📄",
};
const CHIPS: { kind: AssetKind | "all"; label: string }[] = [
  { kind: "all", label: "All" },
  { kind: "image", label: "Images" },
  { kind: "sprite", label: "Sprites" },
  { kind: "tileset", label: "Tilesets" },
  { kind: "scene", label: "Scenes" },
  { kind: "model", label: "Models" },
  { kind: "audio", label: "Sounds" },
  { kind: "script", label: "Scripts" },
];

const raw = (p: string) => `/__project/raw?path=${encodeURIComponent(p)}`;

/** A picture of the asset: images as-is, sprites and tilesets show their sheet's first frame or tile. */
function Thumb({ path, project }: { path: string; project?: ProjectActions }) {
  const kind = assetKind(path);
  const [sheet, setSheet] = useState<{ texture: string; w: number; h: number } | null>(null);
  const [picture, setPicture] = useState<string | null>(null);
  useEffect(() => {
    if (kind !== "model" && kind !== "scene") return;
    let alive = true;
    renderPreview(path, project?.display).then((url) => alive && setPicture(url));
    return () => {
      alive = false;
    };
  }, [path, project]);
  useEffect(() => {
    if ((kind !== "sprite" && kind !== "tileset") || !project) return;
    project
      .readText(path)
      .then((t) => {
        const j = JSON.parse(t);
        // Sprites: hframes × vframes. Tilesets: tile size (cropped below from the image's real size).
        if (kind === "sprite") setSheet({ texture: j.texture, w: j.hframes ?? 1, h: j.vframes ?? 1 });
        else setSheet({ texture: j.texture, w: 0, h: 0 });
      })
      .catch(() => {});
  }, [path]);
  if (kind === "image") return <img className="asset-img" src={raw(path)} draggable={false} />;
  if (picture) return <img className="asset-img smooth" src={picture} draggable={false} />;
  if (sheet?.texture && sheet.w > 0)
    return (
      <div
        className="asset-img sheet"
        style={{ backgroundImage: `url(${raw(sheet.texture)})`, backgroundSize: `${sheet.w * 100}% ${sheet.h * 100}%` }}
      />
    );
  if (sheet?.texture) return <img className="asset-img" src={raw(sheet.texture)} draggable={false} />;
  return <div className="asset-icon">{ICON[kind]}</div>;
}

/** A grid of the project's files with pictures; drag one into the scene, double-click to open it. */
export function AssetsPanel({ project }: { project?: ProjectActions }) {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<AssetKind | "all">("all");
  const files = filterAssets(project?.files ?? [], { query, kind }).filter((f) => !f.startsWith(".") && f !== "project.json");
  const play = (p: string) => new Audio(raw(p)).play().catch(() => {});
  // Files may have changed: redraw scene and model pictures.
  useMemo(() => clearPreviews(), [project]); // before the tiles ask for pictures

  return (
    <div className="assets-panel">
      <div className="anim-bar">
        <input className="assets-search" placeholder="Search assets…" value={query} onChange={(e) => setQuery(e.target.value)} />
        {CHIPS.map((c) => (
          <button key={c.kind} className={kind === c.kind ? "on" : ""} onClick={() => setKind(c.kind)}>
            {c.label}
          </button>
        ))}
      </div>
      <div className="assets-grid">
        {files.length === 0 && <div className="hint small">Nothing matches. Drag files from Finder onto the FileSystem panel to add them.</div>}
        {files.map((p) => (
          <div
            key={p}
            className="asset-tile"
            title={`${p}\nDrag into the scene · double-click to open`}
            draggable
            onDragStart={(e) => setDraggedPath(e, p)}
            onDoubleClick={() => project?.openFile(p)}
          >
            <Thumb path={p} project={project} />
            <div className="asset-name">{p.split("/").pop()}</div>
            {assetKind(p) === "audio" && (
              <button className="asset-play" title="Listen" onClick={(e) => (e.stopPropagation(), play(p))}>
                ▶
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
