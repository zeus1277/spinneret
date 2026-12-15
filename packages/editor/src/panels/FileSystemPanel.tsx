import { setDraggedPath } from "../dnd";

function iconFor(f: string) {
  if (f.endsWith(".scene.json")) return "🎬";
  if (f.endsWith(".ts")) return "📜";
  if (/\.(glb|gltf)$/i.test(f)) return "🧊";
  if (/\.(png|jpe?g|webp)$/i.test(f)) return "🖼";
  return "📄";
}

export function FileSystemPanel({ files, onOpen }: { files: string[]; onOpen(path: string): void }) {
  return (
    <section className="panel filesystem">
      <div className="panel-title">FileSystem</div>
      <div className="panel-body">
        {files.length === 0 && <div className="hint">No project open</div>}
        {files.map((f) => (
          <div
            key={f}
            className="tree-row"
            draggable
            onDragStart={(e) => setDraggedPath(e, f)}
            onDoubleClick={() => onOpen(f)}
            title={f.endsWith(".scene.json") ? "Double-click to open · drag into Scene to add a copy" : f}
          >
            <span className="icon">{iconFor(f)}</span>
            {f}
          </div>
        ))}
      </div>
    </section>
  );
}
