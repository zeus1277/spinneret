import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import type { OutputLog } from "./output";

export type BottomTab = { id: string; label: string; content: ReactNode };

/**
 * The tabbed area under the scene view: Output, Assets, and the Animation / State Machine editors when open.
 * Clicking the open tab folds the panel away.
 */
export function BottomPanel({ tabs, active, onActive, log }: { tabs: BottomTab[]; active: string; onActive(id: string): void; log: OutputLog }) {
  const [open, setOpen] = useState(true);
  const entries = useSyncExternalStore(log.subscribe, log.entries);
  const [seenErrors, setSeenErrors] = useState(0);
  const errors = entries.filter((e) => e.level === "error").length;
  const current = tabs.find((t) => t.id === active) ?? tabs[0];
  useEffect(() => {
    if (open && current?.id === "output") setSeenErrors(errors);
  }, [open, current?.id, errors]);
  // A new animation/state machine editor opening brings the panel up.
  useEffect(() => setOpen(true), [active]);

  return (
    <section className={"bottom-panel" + (open ? "" : " folded")}>
      <div className="bottom-tabs">
        {tabs.map((t) => (
          <div
            key={t.id}
            className={"tab" + (open && t.id === current?.id ? " active" : "")}
            onClick={() => {
              if (open && t.id === current?.id) setOpen(false);
              else {
                setOpen(true);
                onActive(t.id);
              }
            }}
          >
            {t.label}
            {t.id === "output" && errors > seenErrors && <span className="tab-badge">{errors - seenErrors}</span>}
          </div>
        ))}
        <div className="spacer" />
        <button className="fold" title={open ? "Hide panel" : "Show panel"} onClick={() => setOpen(!open)}>
          {open ? "▾" : "▴"}
        </button>
      </div>
      {open && current && <div className="bottom-body">{current.content}</div>}
    </section>
  );
}
