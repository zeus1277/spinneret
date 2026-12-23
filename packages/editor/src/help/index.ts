import { REFERENCE, type RefEntry } from "./reference";

export type HelpPage = { id: string; title: string; section: "How do I…" | "Guides" | "Nodes" | "Scripting API" | "Plugins"; body: string };

/** Help pages that come with a project's plugins (the "help" files in plugin.json), shown under Plugins. */
export function pluginHelpPage(pluginId: string, pluginName: string, file: string, body: string): HelpPage {
  const title = body.match(/^#\s+(.+)$/m)?.[1] ?? pluginName;
  return { id: `plugin-${pluginId}-${file.replace(/[^A-Za-z0-9]+/g, "-")}`, title: `${title}`, section: "Plugins", body };
}

/** Guide files, in the order they're listed. */
const GUIDE_ORDER: [file: string, id: string][] = [
  ["start", "guide-start"],
  ["first-2d", "guide-first-2d"],
  ["nodes", "guide-nodes"],
  ["scripting", "guide-scripting"],
  ["silk", "guide-silk"],
  ["plugins", "guide-plugins"],
  ["shortcuts", "guide-shortcuts"],
  ["input", "guide-input"],
  ["physics", "guide-physics"],
  ["animation", "guide-animation"],
  ["tilemaps", "guide-tilemaps"],
  ["particles", "guide-particles"],
  ["lighting", "guide-lighting"],
  ["shaders", "guide-shaders"],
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
  ["effects", "howto-effects"],
  ["audio", "howto-audio"],
  ["saving", "howto-saving"],
  ["timing", "howto-timing"],
  ["input", "howto-input"],
  ["threed", "howto-3d"],
  ["world-gen", "howto-world-gen"],
  ["survival", "howto-survival"],
  ["plugins", "howto-plugins"],
  ["debugging", "howto-debugging"],
  ["version-control", "howto-version-control"],
  ["desktop", "howto-desktop"],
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
