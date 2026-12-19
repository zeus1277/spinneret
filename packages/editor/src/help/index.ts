import { REFERENCE, type RefEntry } from "./reference";

export type HelpPage = { id: string; title: string; section: "How do I…" | "Guides" | "Nodes" | "Scripting API"; body: string };

/** Guide files, in the order they're listed. */
const GUIDE_ORDER: [file: string, id: string][] = [
  ["start", "guide-start"],
  ["first-2d", "guide-first-2d"],
  ["nodes", "guide-nodes"],
  ["scripting", "guide-scripting"],
  ["input", "guide-input"],
  ["physics", "guide-physics"],
  ["animation", "guide-animation"],
  ["tilemaps", "guide-tilemaps"],
  ["particles", "guide-particles"],
  ["ui", "guide-ui"],
  ["audio", "guide-audio"],
  ["scenes", "guide-scenes"],
  ["threed", "guide-3d"],
  ["export", "guide-export"],
];

/** "How do I…" recipe pages, in the order they're listed. */
const HOWTO_ORDER: [file: string, id: string][] = [
  ["flow", "howto-flow"],
  ["player", "howto-player"],
  ["camera", "howto-camera"],
  ["combat", "howto-combat"],
  ["world", "howto-world"],
  ["ui", "howto-ui"],
  ["audio", "howto-audio"],
  ["saving", "howto-saving"],
  ["timing", "howto-timing"],
  ["input", "howto-input"],
  ["threed", "howto-3d"],
];

const files = import.meta.glob("./guides/*.md", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const howtoFiles = import.meta.glob("./howto/*.md", { query: "?raw", import: "default", eager: true }) as Record<string, string>;

/** The reference entry as a page: summary, then properties, methods, signals and an example. */
function referencePage(e: RefEntry): HelpPage {
  const out: string[] = [`# ${e.name}`, "", e.summary, ""];
  if (e.extends) out.push(`Extends [${e.extends}](help:ref-${e.extends}), so everything there works here too.`, "");
  if (e.kind === "node") out.push(`In a script: \`import { ${e.name} } from "@engine/runtime";\` then \`export default class Mine extends ${e.name} { … }\`.`, "");
  if (e.props && Object.keys(e.props).length) {
    out.push("## Properties", "");
    for (const [k, v] of Object.entries(e.props)) out.push(`- **${k}**: ${v}`);
    out.push("");
  }
  if (e.methods?.length) {
    out.push(e.kind === "api" ? "## Functions" : "## Methods & fields", "");
    for (const m of e.methods) out.push(`- \`${m.signature ?? m.name}\`: ${m.doc}`);
    out.push("");
  }
  if (e.signals?.length) {
    out.push("## Signals", "");
    for (const s of e.signals) out.push(`- \`${s.name}\` ${s.signature ? `(\`${s.signature}\`)` : ""}: ${s.doc}`);
    out.push("");
  }
  if (e.example) out.push("## Example", "", "```ts", e.example, "```", "");
  return { id: `ref-${e.name}`, title: e.name, section: e.kind === "node" ? "Nodes" : "Scripting API", body: out.join("\n") };
}

let cached: HelpPage[] | null = null;

export function helpPages(): HelpPage[] {
  if (cached) return cached;
  const guides: HelpPage[] = GUIDE_ORDER.map(([file, id]) => {
    const body = files[`./guides/${file}.md`] ?? `# ${file}\n\n(missing)`;
    const title = body.match(/^#\s+(.+)$/m)?.[1] ?? file;
    return { id, title, section: "Guides", body };
  });
  const howtos: HelpPage[] = HOWTO_ORDER.map(([file, id]) => {
    const body = howtoFiles[`./howto/${file}.md`] ?? `# ${file}\n\n(missing)`;
    const title = body.match(/^#\s+(.+)$/m)?.[1] ?? file;
    return { id, title, section: "How do I…", body };
  });
  const refs = REFERENCE.map(referencePage);
  cached = [...howtos, ...guides, ...refs.filter((p) => p.section === "Scripting API"), ...refs.filter((p) => p.section === "Nodes").sort((a, b) => a.title.localeCompare(b.title))];
  return cached;
}

export function pageForType(typeName: string): HelpPage | undefined {
  return helpPages().find((p) => p.id === `ref-${typeName}`);
}

export type SearchHit = { page: HelpPage; score: number; snippet: string };

/** Find pages: a title match beats a heading or member name, which beats a mention in the text. */
export function searchHelp(query: string): SearchHit[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const hits: SearchHit[] = [];
  for (const page of helpPages()) {
    const body = page.body.toLowerCase();
    let score = 0;
    const title = page.title.toLowerCase();
    if (title === q) score += 200;
    else if (title.includes(q)) score += 100;
    // Headings, bold property names and `code` member names.
    const strong = [...page.body.matchAll(/^#+\s+(.+)$|\*\*([^*]+)\*\*|`([^`]+)`/gm)].map((m) => (m[1] ?? m[2] ?? m[3]).toLowerCase());
    if (strong.some((s) => s === q || s.startsWith(q + "(") || s.includes(`.${q}`) || s.split(/[^a-z0-9_]+/).includes(q))) score += 50;
    else if (strong.some((s) => s.includes(q))) score += 30;
    const count = body.split(q).length - 1;
    score += Math.min(count, 10);
    if (!score) continue;
    const at = body.indexOf(q);
    const snippet = at < 0 ? "" : page.body.slice(Math.max(0, at - 40), at + q.length + 60).replace(/\s+/g, " ").replace(/[#*`]/g, "");
    hits.push({ page, score, snippet: (at > 40 ? "…" : "") + snippet + "…" });
  }
  return hits.sort((a, b) => b.score - a.score || a.page.title.localeCompare(b.page.title));
}
