import { SHADER_TEMPLATES } from "../scripting/shaderTemplates";
import { useMemo, useState } from "react";
import { getDraggedPath, isDraggingPath, setDraggedPath } from "../dnd";
import type { ProjectActions } from "../App";
import { editorIconFor } from "../plugins/editorApi";
import { buildTree, baseName, parentOf, type TreeNode } from "../files/tree";

function iconFor(f: string) {
  const plugin = editorIconFor(f);
  if (plugin) return plugin;
  if (f.endsWith(".scene.json")) return "🎬";
  if (f.endsWith(".sprite.json")) return "🎞";
  if (f.endsWith(".tileset.json")) return "🧱";
  if (f.endsWith(".pixel")) return "🎨";
  if (f.endsWith(".ts")) return "📜";
  if (f.endsWith(".silk")) return "🧵";
  if (f.endsWith(".shader")) return "✨";
  if (/\.(glb|gltf)$/i.test(f)) return "🧊";
  if (/\.(png|jpe?g|webp)$/i.test(f)) return "🖼";
  if (/\.(mp3|ogg|wav)$/i.test(f)) return "🔊";
  return "📄";
}

function titleFor(f: string) {
  if (f.endsWith(".scene.json")) return "Double-click to open · drag into the scene to add a copy";
  if (/\.(glb|gltf|png|jpe?g|webp|mp3|ogg|wav)$/i.test(f) || f.endsWith(".sprite.json") || f.endsWith(".tileset.json"))
    return "Drag into the scene to add it · double-click to edit";
  return f;
}

const EXPANDED_KEY = "engine.fs.expanded";
function loadExpanded(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(EXPANDED_KEY) ?? "[]"));
  } catch {
    return new Set();
  }
}

type Props = { files: string[]; project?: ProjectActions };

/** Godot-style FileSystem: folders you can open/close, new folders, drag to move, rename. */
export function FileSystemPanel({ files, project }: Props) {
  const tree = useMemo(() => buildTree(files, project?.dirs ?? []), [files, project?.dirs]);
  const [expanded, setExpanded] = useState<Set<string>>(() => loadExpanded());
  const [selected, setSelected] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);

  const toggle = (p: string, open?: boolean) => {
    const next = new Set(expanded);
    if (open ?? !next.has(p)) next.add(p);
    else next.delete(p);
    setExpanded(next);
    try {
      localStorage.setItem(EXPANDED_KEY, JSON.stringify([...next]));
    } catch {
      /* storage may be unavailable */
    }
  };

  /** The folder new things go into: the selected folder, or the selected file's folder. */
  const selectedFolder = () => {
    if (!selected) return "";
    return project?.dirs.includes(selected) ? selected : parentOf(selected);
  };

  const fail = (e: unknown) => alert(e instanceof Error ? e.message : String(e));

  const newFolder = () => {
    const name = prompt("New folder name:", "new folder")?.trim();
    if (!name || !project) return;
    const where = selectedFolder();
    const path = where ? `${where}/${name}` : name;
    project
      .mkdir(path)
      .then(() => {
        if (where) toggle(where, true);
        setSelected(path);
      })
      .catch(fail);
  };

  const newSprite = () => {
    if (!project) return;
    const name = prompt("Sprite name:", "hero")?.trim();
    if (!name) return;
    const size = prompt("Size in pixels (width x height):", "16x16") ?? "";
    const m = size.match(/(\d+)\s*[x×,]\s*(\d+)/);
    const w = m ? Math.min(512, Math.max(1, +m[1])) : 16;
    const h = m ? Math.min(512, Math.max(1, +m[2])) : 16;
    project.newSprite(selectedFolder() || "assets", name, w, h).catch(fail);
  };

  const newShader = () => {
    if (!project) return;
    const list = SHADER_TEMPLATES.map((t, i) => `${i + 1}. ${t.label}${t.screen ? " (whole screen)" : ""}`).join("\n");
    const pick = prompt(`New shader — pick a starting point:\n${list}`, "1")?.trim();
    if (!pick) return;
    const t = SHADER_TEMPLATES[Number(pick) - 1] ?? SHADER_TEMPLATES.find((x) => x.key === pick.toLowerCase());
    if (!t) return;
    const name = prompt("Shader name:", t.key)?.trim();
    if (!name) return;
    project.newShader(selectedFolder() || "shaders", name, t.key).catch(fail);
  };

  const newTileSet = () => {
    if (!project) return;
    if (!selected || !/\.(png|jpe?g|webp)$/i.test(selected)) {
      alert("Select the image with your tiles first, then click 🧱＋.");
      return;
    }
    const size = prompt("Tile size in pixels (width x height):", "16x16") ?? "";
    const m = size.match(/(\d+)\s*[x×,]\s*(\d+)/);
    project.newTileSet(selected, m ? +m[1] : 16, m ? +m[2] : 16).catch(fail);
  };

  const rename = () => {
    if (!selected || !project) return;
    const name = prompt("Rename to:", baseName(selected))?.trim();
    if (!name || name === baseName(selected)) return;
    const parent = parentOf(selected);
    const to = parent ? `${parent}/${name}` : name;
    project
      .move(selected, to)
      .then(() => setSelected(to))
      .catch(fail);
  };

  /** Drop a project file/folder (or files from Finder) onto a folder. */
  const dropInto = (folder: string) => async (e: React.DragEvent) => {
    setDropTarget(null);
    if (!project) return;
    const path = getDraggedPath(e);
    e.preventDefault();
    e.stopPropagation();
    if (path) {
      if (parentOf(path) === folder || path === folder) return;
      const to = folder ? `${folder}/${baseName(path)}` : baseName(path);
      await project.move(path, to).catch(fail);
      if (folder) toggle(folder, true);
    } else if (e.dataTransfer.files.length) {
      await project.uploadFiles([...e.dataTransfer.files], folder || "assets").catch(fail);
    }
  };

  const allowDrop = (folder: string) => (e: React.DragEvent) => {
    if (!project || (!isDraggingPath(e) && !e.dataTransfer.types.includes("Files"))) return;
    e.preventDefault();
    e.stopPropagation();
    setDropTarget(folder);
  };

  const row = (n: TreeNode, depth: number): React.ReactNode => {
    const isDir = n.kind === "dir";
    const open = expanded.has(n.path);
    return (
      <div key={n.path}>
        <div
          className={
            "tree-row" + (selected === n.path ? " selected" : "") + (isDir && dropTarget === n.path ? " drop-target" : "")
          }
          style={{ paddingLeft: 6 + depth * 14 }}
          draggable
          onDragStart={(e) => setDraggedPath(e, n.path)}
          onClick={() => {
            setSelected(n.path);
            if (isDir) toggle(n.path);
          }}
          onDoubleClick={() => !isDir && project?.openFile(n.path)}
          onKeyDown={(e) => e.key === "F2" && rename()}
          tabIndex={0}
          title={isDir ? n.path : titleFor(n.path)}
          {...(isDir ? { onDragOver: allowDrop(n.path), onDragLeave: () => setDropTarget(null), onDrop: dropInto(n.path) } : {})}
        >
          <span className="twisty">{isDir ? (open ? "▾" : "▸") : ""}</span>
          <span className="icon">{isDir ? (open ? "📂" : "📁") : iconFor(n.path)}</span>
          {n.name}
        </div>
        {isDir && open && n.children!.map((c) => row(c, depth + 1))}
      </div>
    );
  };

  return (
    <section className="panel filesystem">
      <div className="panel-title">
        FileSystem
        <div className="spacer" />
        <button title="New folder (inside the selected folder)" disabled={!project} onClick={newFolder}>
          📁＋
        </button>
        <button title="New pixel-art sprite (in the selected folder)" disabled={!project} onClick={newSprite}>
          🎨＋
        </button>
        <button title="New shader (hit flash, outline, dissolve, wave, screen effects…)" disabled={!project} onClick={newShader}>
          ✨＋
        </button>
        <button title="New tileset from the selected image" disabled={!project} onClick={newTileSet}>
          🧱＋
        </button>
        <button title="Rename (F2)" disabled={!project || !selected} onClick={rename}>
          ✎
        </button>
      </div>
      <div
        className={"panel-body" + (dropTarget === "" ? " drop-target" : "")}
        onDragOver={allowDrop("")}
        onDragLeave={() => setDropTarget(null)}
        onDrop={dropInto("")}
        onClick={(e) => e.target === e.currentTarget && setSelected(null)}
      >
        {!project && <div className="hint">No project open</div>}
        {project && <div className="hint small">Drag files from Finder onto a folder to add them · drag items onto folders to move them</div>}
        {tree.children!.map((c) => row(c, 0))}
      </div>
    </section>
  );
}
