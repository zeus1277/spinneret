export function FileSystemPanel({ files, onOpen }: { files: string[]; onOpen(path: string): void }) {
  return (
    <section className="panel filesystem">
      <div className="panel-title">FileSystem</div>
      <div className="panel-body">
        {files.length === 0 && <div className="hint">No project open</div>}
        {files.map((f) => (
          <div key={f} className="tree-row" onDoubleClick={() => onOpen(f)} title="Double-click to open">
            <span className="icon">{f.endsWith(".scene.json") ? "🎬" : f.endsWith(".ts") ? "📜" : "📄"}</span>
            {f}
          </div>
        ))}
      </div>
    </section>
  );
}
