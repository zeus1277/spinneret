import { useState } from "react";
import { setDraggedPath } from "../dnd";
import type { ProjectActions } from "../App";

function iconFor(f: string) {
  if (f.endsWith(".scene.json")) return "🎬";
  if (f.endsWith(".ts")) return "📜";
  if (/\.(glb|gltf)$/i.test(f)) return "🧊";
  if (/\.(png|jpe?g|webp)$/i.test(f)) return "🖼";
  if (/\.(mp3|ogg|wav)$/i.test(f)) return "🔊";
  return "📄";
}

export function FileSystemPanel({ files, project }: { files: string[]; project?: ProjectActions }) {
  const [over, setOver] = useState(false);
  const hasOsFiles = (e: React.DragEvent) => e.dataTransfer.types.includes("Files");
  return (
    <section className="panel filesystem">
      <div className="panel-title">FileSystem</div>
      <div
        className={"panel-body" + (over ? " drop-target" : "")}
        onDragOver={(e) => {
          if (!hasOsFiles(e) || !project) return;
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          setOver(false);
          if (!hasOsFiles(e) || !project) return;
          e.preventDefault();
          project.uploadFiles([...e.dataTransfer.files]).catch((err) => alert(String(err)));
        }}
      >
        {project && <div className="hint small">Drag files here from Finder to add them to assets/</div>}
        {files.length === 0 && <div className="hint">No project open</div>}
        {files.map((f) => (
          <div
            key={f}
            className="tree-row"
            draggable
            onDragStart={(e) => setDraggedPath(e, f)}
            onDoubleClick={() => project?.openFile(f)}
            title={
              f.endsWith(".scene.json")
                ? "Double-click to open · drag into Scene to add a copy"
                : /\.(glb|gltf)$/i.test(f)
                  ? "Drag into Scene or the viewport to add it"
                  : f
            }
          >
            <span className="icon">{iconFor(f)}</span>
            {f}
          </div>
        ))}
      </div>
    </section>
  );
}
