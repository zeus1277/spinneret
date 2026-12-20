/**
 * A small markdown renderer for Help pages: headings, paragraphs, lists, fenced code, `code`, **bold**, *italics*,
 * and links. Everything is escaped first, so a page can never inject HTML; only the tags made here appear.
 * Links: `help:page-id` opens another Help page, http(s) opens in the browser, anything else becomes plain text.
 */
import { slug } from "./search";
import { silkFor } from "./silkExamples";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function inline(text: string): string {
  // Pull code spans out first so their contents aren't styled.
  const codes: string[] = [];
  let s = text.replace(/`([^`]+)`/g, (_, c: string) => {
    codes.push(`<code>${esc(c)}</code>`);
    return `\u0000${codes.length - 1}\u0000`;
  });
  s = esc(s);
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label: string, href: string) => {
    if (href.startsWith("help:")) return `<a data-help="${href.slice(5)}">${label}</a>`;
    if (/^https?:\/\//.test(href)) return `<a href="${href}" target="_blank" rel="noreferrer">${label}</a>`;
    return label;
  });
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/(^|[^*\w])\*([^*\s][^*]*)\*(?!\*)/g, "$1<em>$2</em>");
  return s.replace(/\u0000(\d+)\u0000/g, (_, i: string) => codes[Number(i)]);
}

export function renderMarkdown(md: string): string {
  const lines = md.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  let para: string[] = [];
  let list: { tag: "ul" | "ol"; items: string[] } | null = null;
  const flushPara = () => {
    if (para.length) out.push(`<p>${inline(para.join(" "))}</p>`);
    para = [];
  };
  const flushList = () => {
    if (list) out.push(`<${list.tag}>${list.items.map((i) => `<li>${inline(i)}</li>`).join("")}</${list.tag}>`);
    list = null;
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fence = line.match(/^```\s*([\w-]*)\s*$/);
    if (fence) {
      flushPara();
      flushList();
      const code: string[] = [];
      for (i++; i < lines.length && !/^```\s*$/.test(lines[i]); i++) code.push(lines[i]);
      const lang = fence[1] ? ` data-lang="${esc(fence[1])}"` : "";
      const silk = fence[1] === "ts" ? silkFor(code.join("\n")) : null;
      if (silk)
        // Both languages; HelpWindow shows the one the reader picked (Silk unless they chose TypeScript).
        out.push(
          `<div class="code-tabs"><div class="code-tab-bar"><button data-tab="silk">Silk</button><button data-tab="ts">TypeScript</button></div>` +
            `<pre data-lang="silk" data-pane="silk"><code>${esc(silk.trimEnd())}</code></pre>` +
            `<pre data-lang="ts" data-pane="ts"><code>${esc(code.join("\n"))}</code></pre></div>`,
        );
      else out.push(`<pre${lang}><code>${esc(code.join("\n"))}</code></pre>`);
      continue;
    }
    // Hidden notes for search, like <!-- keywords: pause, freeze -->
    if (/^\s*<!--.*-->\s*$/.test(line)) continue;
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    const ul = line.match(/^\s*[-*]\s+(.*)$/);
    const ol = line.match(/^\s*\d+\.\s+(.*)$/);
    if (h) {
      flushPara();
      flushList();
      out.push(`<h${h[1].length} id="${slug(h[2])}">${inline(h[2])}</h${h[1].length}>`);
    } else if (ul || ol) {
      flushPara();
      const tag = ul ? "ul" : "ol";
      if (list && list.tag !== tag) flushList();
      list ??= { tag, items: [] };
      list.items.push((ul ?? ol)![1]);
    } else if (!line.trim()) {
      flushPara();
      flushList();
    } else if (list && /^\s{2,}\S/.test(line)) {
      list.items[list.items.length - 1] += " " + line.trim();
    } else {
      flushList();
      para.push(line.trim());
    }
  }
  flushPara();
  flushList();
  return out.join("\n");
}
