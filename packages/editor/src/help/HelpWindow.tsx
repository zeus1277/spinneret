import { useEffect, useMemo, useRef, useState } from "react";
import { helpPages, searchHelp, type HelpPage } from "./index";
import { renderMarkdown } from "./markdown";

const SECTIONS: HelpPage["section"][] = ["Guides", "Scripting API", "Nodes"];

/** The Help window: guides and the script reference, with search, links between pages and copyable code. */
export function HelpWindow({ startAt, onClose }: { startAt?: string; onClose(): void }) {
  const pages = useMemo(helpPages, []);
  const [history, setHistory] = useState<string[]>([startAt ?? "guide-start"]);
  const [query, setQuery] = useState("");
  const bodyRef = useRef<HTMLDivElement>(null);
  const current = pages.find((p) => p.id === history[history.length - 1]) ?? pages[0];
  const hits = query.trim() ? searchHelp(query) : null;
  const html = useMemo(() => renderMarkdown(current.body), [current]);

  const open = (id: string) => {
    if (!pages.some((p) => p.id === id)) return;
    setHistory((h) => (h[h.length - 1] === id ? h : [...h, id]));
    setQuery("");
  };

  useEffect(() => {
    if (startAt) open(startAt);
  }, [startAt]);

  // Links between pages, and a Copy button on every code block.
  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    el.scrollTop = 0;
    for (const pre of el.querySelectorAll("pre")) {
      const btn = document.createElement("button");
      btn.className = "copy-code";
      btn.textContent = "Copy";
      btn.onclick = () => {
        navigator.clipboard?.writeText(pre.querySelector("code")?.textContent ?? "").then(
          () => (btn.textContent = "Copied ✓"),
          () => (btn.textContent = "Select and copy"),
        );
        setTimeout(() => (btn.textContent = "Copy"), 1500);
      };
      pre.appendChild(btn);
    }
  }, [html]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal help-window">
        <div className="panel-title">
          <button title="Back" disabled={history.length < 2} onClick={() => setHistory((h) => h.slice(0, -1))}>
            ←
          </button>
          📘 Help
          <input className="help-search" autoFocus placeholder="Search guides and the script reference…" value={query} onChange={(e) => setQuery(e.target.value)} />
          <div className="spacer" />
          <button onClick={onClose}>Close</button>
        </div>
        <div className="help-layout">
          <nav className="help-nav">
            {SECTIONS.map((section) => (
              <div key={section}>
                <div className="help-section">{section}</div>
                {pages
                  .filter((p) => p.section === section)
                  .map((p) => (
                    <div key={p.id} className={"help-link" + (p.id === current.id && !hits ? " active" : "")} onClick={() => open(p.id)}>
                      {p.title}
                    </div>
                  ))}
              </div>
            ))}
          </nav>
          {hits ? (
            <div className="help-body">
              <h2>
                {hits.length} result{hits.length === 1 ? "" : "s"} for “{query}”
              </h2>
              {hits.length === 0 && <p className="hint">Nothing found. Try a node name (Sprite2D), a function (getNode) or a topic (jump, save, pause).</p>}
              {hits.slice(0, 40).map((h) => (
                <div key={h.page.id} className="help-hit" onClick={() => open(h.page.id)}>
                  <b>{h.page.title}</b> <span className="hint small">{h.page.section}</span>
                  <div className="hint small">{h.snippet}</div>
                </div>
              ))}
            </div>
          ) : (
            <div
              className="help-body"
              ref={bodyRef}
              onClick={(e) => {
                const a = (e.target as HTMLElement).closest("a[data-help]");
                if (a) {
                  e.preventDefault();
                  open(a.getAttribute("data-help")!);
                }
              }}
              dangerouslySetInnerHTML={{ __html: html }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
