import { useEffect, useMemo, useRef, useState } from "react";
import { helpPages, pluginHelpPage, type HelpPage } from "./index";
import { renderMarkdown } from "./markdown";
import { indexSections, searchSections, suggest, type SearchResult } from "./search";

const SECTIONS: HelpPage["section"][] = ["How do I…", "Guides", "Plugins", "Scripting API", "Nodes"];
const POPULAR = ["pause", "jump", "save", "camera", "enemy", "coins", "sound", "restart", "animation", "tiles", "particles", "menu"];

type Place = { id: string; anchor?: string; terms?: string[] };

/** Wrap matches of `terms` inside `root` in <mark> (text only; leaves code blocks' layout alone). */
function highlight(root: HTMLElement, terms: string[]) {
  const words = terms.filter((t) => t.length > 1);
  if (!words.length) return;
  const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) if ((n as Text).data.search(re) >= 0) nodes.push(n as Text);
  for (const t of nodes) {
    if (t.parentElement?.closest("button")) continue;
    const frag = document.createDocumentFragment();
    // split() with a capture group puts the matches at the odd positions.
    t.data.split(re).forEach((part, i) => {
      if (!part) return;
      if (i % 2) {
        const m = document.createElement("mark");
        m.textContent = part;
        frag.appendChild(m);
      } else frag.appendChild(document.createTextNode(part));
    });
    t.replaceWith(frag);
  }
}

/** Results with the searched words in bold. */
function Marked({ text, terms }: { text: string; terms: string[] }) {
  const words = terms.filter((t) => t.length > 1);
  if (!words.length) return <>{text}</>;
  const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
  return (
    <>
      {text.split(re).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part))}
    </>
  );
}

/** The Help window: recipes, guides and the script reference, with search that goes straight to the right spot. */
export function HelpWindow({ startAt, onClose }: { startAt?: string; onClose(): void }) {
  // Built-in pages, plus the Help pages of the project's plugins that are on.
  const [pluginPages, setPluginPages] = useState<HelpPage[]>([]);
  useEffect(() => {
    let live = true;
    (async () => {
      const r = await fetch("/__project/plugins").catch(() => null);
      if (!r?.ok) return;
      const list = (await r.json()) as { installed: { id: string; name: string; enabled: boolean; help?: string[] }[] };
      const out: HelpPage[] = [];
      for (const p of list.installed.filter((x) => x.enabled))
        for (const file of p.help ?? []) {
          const t = await fetch(`/__project/file?path=${encodeURIComponent(`plugins/${p.id}/${file}`)}`).catch(() => null);
          if (t?.ok) out.push(pluginHelpPage(p.id, p.name, file, await t.text()));
        }
      if (live) setPluginPages(out);
    })();
    return () => {
      live = false;
    };
  }, []);
  const pages = useMemo(() => [...helpPages(), ...pluginPages], [pluginPages]);
  const index = useMemo(() => indexSections(pages), [pages]);
  const [history, setHistory] = useState<Place[]>([{ id: startAt ?? "guide-start" }]);
  const [query, setQuery] = useState("");
  // Which language the examples show in: Silk unless the reader picked TypeScript (remembered).
  const [codeLang, setCodeLang] = useState<"silk" | "ts">(() => {
    try {
      return localStorage.getItem("spinneret.helpCodeLang") === "ts" ? "ts" : "silk";
    } catch {
      return "silk";
    }
  });
  const pickLang = (l: "silk" | "ts") => {
    setCodeLang(l);
    try {
      localStorage.setItem("spinneret.helpCodeLang", l);
    } catch {
      /* private mode: just this session */
    }
  };
  const bodyRef = useRef<HTMLDivElement>(null);
  const place = history[history.length - 1];
  const current = pages.find((p) => p.id === place.id) ?? pages[0];
  const results = useMemo(() => (query.trim() ? searchSections(index, query) : null), [index, query]);
  const didYouMean = useMemo(() => (results && results.length === 0 ? suggest(index, query) : null), [results, index, query]);
  const html = useMemo(() => renderMarkdown(current.body), [current]);

  const open = (p: Place) => {
    if (!pages.some((x) => x.id === p.id)) return;
    setHistory((h) => [...h, p]);
    setQuery("");
  };

  useEffect(() => {
    if (startAt) open({ id: startAt });
  }, [startAt]);

  // After a page is shown: copy buttons, scroll to the section, highlight what was searched for.
  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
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
    if (place.terms?.length) highlight(el, place.terms);
    const target = place.anchor ? el.querySelector<HTMLElement>(`#${CSS.escape(place.anchor)}`) : null;
    if (target) {
      target.scrollIntoView({ block: "start" });
      target.classList.add("help-target");
    } else el.scrollTop = 0;
  }, [html, place]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Group results by page, keeping the best-first order.
  const grouped = useMemo(() => {
    const out = new Map<string, SearchResult[]>();
    for (const r of results ?? []) {
      // A page's untitled intro with nothing to show adds nothing under the page's own title.
      if (r.heading === r.pageTitle && !r.snippet) continue;
      out.set(r.pageId, [...(out.get(r.pageId) ?? []), r]);
    }
    return [...out.values()];
  }, [results]);
  const goTo = (r: SearchResult) => open({ id: r.pageId, anchor: r.heading === r.pageTitle ? undefined : r.anchor, terms: r.terms });

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal help-window">
        <div className="panel-title">
          <button title="Back" disabled={history.length < 2} onClick={() => setHistory((h) => h.slice(0, -1))}>
            ←
          </button>
          📘 Help
          <input
            className="help-search"
            autoFocus
            placeholder="Search: pause, jump, save score, enemy, camera shake…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && results?.[0] && goTo(results[0])}
          />
          {query && (
            <button title="Clear search" onClick={() => setQuery("")}>
              ✕
            </button>
          )}
          <div className="spacer" />
          <button onClick={onClose}>Close</button>
        </div>
        <div className="help-layout">
          <nav className="help-nav">
            {SECTIONS.filter((section) => pages.some((p) => p.section === section)).map((section) => (
              <div key={section}>
                <div className="help-section">{section}</div>
                {pages
                  .filter((p) => p.section === section)
                  .map((p) => (
                    <div key={p.id} className={"help-link" + (p.id === current.id && !results ? " active" : "")} onClick={() => open({ id: p.id })}>
                      {p.title}
                    </div>
                  ))}
              </div>
            ))}
          </nav>
          {results ? (
            <div className="help-body">
              <div className="help-results-head">
                {results.length} place{results.length === 1 ? "" : "s"} about “{query.trim()}”
              </div>
              {results.length === 0 && (
                <p className="hint">
                  {didYouMean ? (
                    <>
                      Did you mean{" "}
                      <a className="help-suggest" onClick={() => setQuery(didYouMean)}>
                        {didYouMean}
                      </a>
                      ?
                    </>
                  ) : (
                    <>Nothing found. Try a simpler word (pause, jump, save), a node name (Sprite2D) or a function (getNode).</>
                  )}
                </p>
              )}
              {grouped.map((group) => (
                <div key={group[0].pageId} className="help-group">
                  <div className="help-group-title" onClick={() => open({ id: group[0].pageId, terms: group[0].terms })}>
                    {group[0].pageTitle} <span className="badge-section">{group[0].pageSection}</span>
                  </div>
                  {group.slice(0, 8).map((r) => (
                    <div key={r.anchor + r.heading} className="help-hit" onClick={() => goTo(r)}>
                      {r.heading !== r.pageTitle && (
                        <div className="help-hit-heading">
                          <Marked text={r.heading} terms={r.terms} />
                        </div>
                      )}
                      <div className="hint small">
                        <Marked text={r.snippet} terms={r.terms} />
                      </div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          ) : (
            <div className="help-page-wrap">
              {current.id === "guide-start" && (
                <div className="help-popular">
                  <span className="hint small">Popular:</span>
                  {POPULAR.map((w) => (
                    <button key={w} className="chip-btn" onClick={() => setQuery(w)}>
                      {w}
                    </button>
                  ))}
                </div>
              )}
              <div
                className={"help-body code-" + codeLang}
                ref={bodyRef}
                onClick={(e) => {
                  const tab = (e.target as HTMLElement).closest("button[data-tab]");
                  if (tab) {
                    pickLang(tab.getAttribute("data-tab") === "ts" ? "ts" : "silk");
                    return;
                  }
                  const a = (e.target as HTMLElement).closest("a[data-help]");
                  if (a) {
                    e.preventDefault();
                    open({ id: a.getAttribute("data-help")! });
                  }
                }}
                dangerouslySetInnerHTML={{ __html: html }}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
