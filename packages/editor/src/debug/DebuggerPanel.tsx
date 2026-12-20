import { useEffect, useSyncExternalStore } from "react";
import type { DebugTreeNode } from "@engine/runtime";
import { toSnake } from "@engine/silk";
import { debugStore } from "./debugStore";

const show = (v: unknown): string => {
  if (v === null || v === undefined) return "None";
  if (typeof v === "string") return JSON.stringify(v);
  if (typeof v === "boolean") return v ? "True" : "False";
  if (Array.isArray(v) && v.every((x) => typeof x === "number")) return `(${v.join(", ")})`;
  if (typeof v === "object" && v && "x" in v) return `(${Object.values(v as object).join(", ")})`;
  return typeof v === "object" ? JSON.stringify(v) : String(v);
};

/** Names are shown the way Silk spells them (rotation_degrees), since that's what scripts use. */
function Values({ values }: { values: Record<string, unknown> }) {
  const keys = Object.keys(values);
  if (!keys.length) return <div className="dbg-empty">—</div>;
  return (
    <table className="dbg-values">
      <tbody>
        {keys.map((k) => (
          <tr key={k}>
            <td>{toSnake(k)}</td>
            <td>{show(values[k])}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Tree({ node, depth, selected, onPick }: { node: DebugTreeNode; depth: number; selected: string | null; onPick(p: string): void }) {
  return (
    <>
      <div className={"dbg-node" + (node.path === selected ? " active" : "")} style={{ paddingLeft: 6 + depth * 14 }} onClick={() => onPick(node.path)}>
        {node.name} <span className="dbg-type">{node.type}</span>
        {node.script && <span title={node.script}> {node.script.endsWith(".silk") ? "🧵" : "📜"}</span>}
      </div>
      {node.children.map((c) => (
        <Tree key={c.path} node={c} depth={depth + 1} selected={selected} onPick={onPick} />
      ))}
    </>
  );
}

/**
 * The Debugger tab: the running game's nodes and their live values, pause / step / resume, Silk breakpoints
 * that were hit (with the values on that line), and script errors that open their line when clicked.
 */
export function DebuggerPanel({ openFile }: { openFile(path: string): void }) {
  const store = debugStore();
  const s = useSyncExternalStore(store.subscribe, store.get);
  useEffect(() => store.hello(), [store]);
  const goTo = (file: string, line: number) => {
    openFile(file);
    store.reveal(file, line);
  };
  const bpCount = Object.values(s.breakpoints).reduce((n, l) => n + l.length, 0);

  if (!s.connected)
    return (
      <div className="dbg dbg-idle">
        <p>No game is running. Press ▶ Play, and the game's nodes and values show here while it runs.</p>
        <p>Click left of a line number in a Silk script to set a breakpoint (a red dot). When that line runs, the game pauses and its values show here.{bpCount ? ` ${bpCount} breakpoint${bpCount > 1 ? "s" : ""} set.` : ""}</p>
      </div>
    );

  return (
    <div className="dbg">
      <div className="dbg-bar">
        {s.paused ? (
          <button onClick={store.resume} title="Keep playing">▶ Resume</button>
        ) : (
          <button onClick={store.pause} title="Hold the game still">⏸ Pause</button>
        )}
        <button onClick={store.step} title="Run one frame, then hold">⏭ Step frame</button>
        <span className="dbg-status">{s.paused ? "Paused" : "Running"} · {s.scene}</span>
        <span className="dbg-status">{bpCount} breakpoint{bpCount === 1 ? "" : "s"}</span>
        {(s.hits.length > 0 || s.errors.length > 0) && <button onClick={store.clear}>Clear</button>}
      </div>
      <div className="dbg-cols">
        <div className="dbg-tree">{s.tree && <Tree node={s.tree} depth={0} selected={s.inspecting} onPick={(p) => store.inspect(p)} />}</div>
        <div className="dbg-inspect">
          {s.inspecting ? (
            <>
              <div className="dbg-title">{s.inspecting.split("/").pop()}</div>
              <Values values={s.props} />
              {Object.keys(s.fields).length > 0 && (
                <>
                  <div className="dbg-title">Script values</div>
                  <Values values={s.fields} />
                </>
              )}
            </>
          ) : (
            <div className="dbg-empty">Click a node to see its values live.</div>
          )}
        </div>
        <div className="dbg-events">
          {s.errors.map((e, i) => (
            <div key={"e" + i} className="dbg-error" onClick={() => e.file && goTo(e.file, e.line!)} title={e.file ? "Open this line" : undefined}>
              ⛔ {e.node.split("/").pop()}: {e.message}
              {e.file && <span className="dbg-link"> {e.file} line {e.line}</span>}
            </div>
          ))}
          {s.hits.map((h, i) => (
            <div key={"h" + i} className="dbg-hit">
              <div className="dbg-link" onClick={() => goTo(h.file, h.line)}>
                🔴 {h.file} line {h.line} · {h.node.split("/").pop()}
              </div>
              <Values values={h.locals} />
              {Object.keys(h.fields).length > 0 && <Values values={h.fields} />}
            </div>
          ))}
          {!s.errors.length && !s.hits.length && <div className="dbg-empty">Breakpoints that are hit, and script errors, show here.</div>}
        </div>
      </div>
    </div>
  );
}
