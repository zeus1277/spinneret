import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { OutputLog } from "./output";

/** Game console output (from the Play tab) and editor messages. */
export function OutputPanel({ log }: { log: OutputLog }) {
  const entries = useSyncExternalStore(log.subscribe, log.entries);
  const [filter, setFilter] = useState<"all" | "warn" | "error">("all");
  const listRef = useRef<HTMLDivElement>(null);
  const shown = entries.filter((e) => filter === "all" || (filter === "warn" ? e.level !== "log" : e.level === "error"));

  // Stay scrolled to the bottom unless the user scrolled up.
  useEffect(() => {
    const el = listRef.current;
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 60) el.scrollTop = el.scrollHeight;
  }, [entries]);

  return (
    <div className="output-panel">
      <div className="anim-bar">
        {(["all", "warn", "error"] as const).map((f) => (
          <button key={f} className={filter === f ? "on" : ""} onClick={() => setFilter(f)}>
            {f === "all" ? "All" : f === "warn" ? "Warnings" : "Errors"}
          </button>
        ))}
        <div className="spacer" />
        <button onClick={() => log.clear()} title="Clear the output">
          Clear
        </button>
      </div>
      <div className="output-list" ref={listRef}>
        {shown.length === 0 && <div className="hint small output-empty">Press ▶ Play — anything your scripts print with console.log shows up here.</div>}
        {shown.map((e, i) => (
          <div key={i} className={"output-line " + e.level}>
            <span className="output-time">{new Date(e.time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span>
            {e.source === "editor" && <span className="output-src">editor</span>}
            <span className="output-text">{e.text}</span>
            {e.count > 1 && <span className="output-count">×{e.count}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}
