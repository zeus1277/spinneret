import { describe, it, expect } from "vitest";
import { createNode, listNodeTypes, propsOf } from "@engine/runtime";
import { renderMarkdown } from "../src/help/markdown";
import { REFERENCE } from "../src/help/reference";
import { helpPages, pageForType } from "../src/help/index";

describe("markdown", () => {
  it("shows a TypeScript example with a Silk tab (Silk first) when Help has its Silk version", () => {
    const page = helpPages().find((p) => p.id === "howto-player")!;
    const ts = page.body.match(/```ts\n([\s\S]*?)```/)![1];
    const html = renderMarkdown("```ts\n" + ts + "```");
    expect(html).toContain('<div class="code-tabs">');
    expect(html.indexOf('data-tab="silk"')).toBeLessThan(html.indexOf('data-tab="ts"'));
    expect(html).toContain('<pre data-lang="silk" data-pane="silk">');
    expect(html).toContain('<pre data-lang="ts" data-pane="ts">');
    expect(html).toContain("every physics frame:");
  });

  it("leaves code without a Silk version as one block", () => {
    expect(renderMarkdown("```ts\nconst nothing = 'here';\n```")).not.toContain("code-tabs");
  });

  it("renders headings, paragraphs, lists, code and inline styles", () => {
    const html = renderMarkdown("# Title\n\nSome **bold**, *soft* and `code`.\n\n- one\n- two\n\n1. first\n2. second\n\n```ts\nconst x = 1;\n```");
    expect(html).toContain(`<h1 id="title">Title</h1>`);
    expect(html).toContain("<p>Some <strong>bold</strong>, <em>soft</em> and <code>code</code>.</p>");
    expect(html).toContain("<ul><li>one</li><li>two</li></ul>");
    expect(html).toContain("<ol><li>first</li><li>second</li></ol>");
    expect(html).toContain('<pre data-lang="ts"><code>const x = 1;</code></pre>');
  });

  it("escapes HTML everywhere", () => {
    const html = renderMarkdown('<img src=x onerror=alert(1)>\n\n`<b>` and **<i>**\n\n```\n<script>bad()</script>\n```');
    expect(html).not.toMatch(/<img|<script|<b>|<i>/);
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(html).toContain("&lt;script&gt;bad()&lt;/script&gt;");
  });

  it("links: help pages stay inside Help, web links open outside, others are dropped", () => {
    const html = renderMarkdown("See [Input](help:guide-input), [three.js](https://threejs.org) and [x](javascript:alert(1)).");
    expect(html).toContain('<a data-help="guide-input">Input</a>');
    expect(html).toContain('<a href="https://threejs.org" target="_blank" rel="noreferrer">three.js</a>');
    expect(html).not.toContain("javascript:");
    expect(html).toContain("x");
  });

  it("keeps code blocks exactly, including * and _", () => {
    const html = renderMarkdown("```\na * b * c; my_var\n```");
    expect(html).toContain("a * b * c; my_var");
  });
});

describe("script reference stays in sync with the engine", () => {
  const byName = new Map(REFERENCE.map((e) => [e.name, e]));
  const documented = (type: string, prop: string): boolean => {
    for (let e = byName.get(type); e; e = e.extends ? byName.get(e.extends) : undefined) if (e.props?.[prop]) return true;
    return false;
  };

  it("every node type has a page", () => {
    const missing = listNodeTypes().filter((t) => !byName.has(t));
    expect(missing).toEqual([]);
  });

  it("every Inspector property is explained", () => {
    const missing: string[] = [];
    for (const t of listNodeTypes()) for (const d of propsOf(createNode(t))) if (!documented(t, d.name)) missing.push(`${t}.${d.name}`);
    expect(missing).toEqual([]);
  });

  it("every 'extends' points at a real entry", () => {
    expect(REFERENCE.filter((e) => e.extends && !byName.has(e.extends)).map((e) => e.name)).toEqual([]);
  });
});

describe("help pages", () => {
  const pages = helpPages();
  it("has guides, nodes and scripting API sections", () => {
    expect(pages.some((p) => p.section === "Guides" && p.id === "guide-start")).toBe(true);
    expect(pages.some((p) => p.section === "Nodes" && p.title === "CharacterBody2D")).toBe(true);
    expect(pages.some((p) => p.section === "Scripting API" && p.title === "Game")).toBe(true);
    expect(pageForType("AnimationTree")?.title).toBe("AnimationTree");
  });

  it("every help: link goes to a real page", () => {
    const ids = new Set(pages.map((p) => p.id));
    const broken: string[] = [];
    for (const p of pages) for (const m of p.body.matchAll(/\]\(help:([^)]+)\)/g)) if (!ids.has(m[1])) broken.push(`${p.id} → ${m[1]}`);
    expect(broken).toEqual([]);
  });

  it("search: node names and API names land on their reference pages", async () => {
    const { indexSections, searchSections } = await import("../src/help/search");
    const index = indexSections(pages);
    expect(searchSections(index, "jump").length).toBeGreaterThan(5);
    expect(searchSections(index, "CharacterBody2D")[0].pageTitle).toBe("CharacterBody2D");
    expect(searchSections(index, "isActionJustPressed")[0].pageTitle).toBe("Input");
    expect(searchSections(index, "processMode")[0].pageTitle).toBe("Node");
    expect(searchSections(index, "phone")[0].heading).toMatch(/phones/);
    expect(searchSections(index, "mobile")[0].heading).toMatch(/phones/);
    expect(searchSections(index, "lighting")[0].heading).toMatch(/dark level|lighting/i);
    expect(searchSections(index, "shadows").length).toBeGreaterThan(1);
    expect(searchSections(index, "crt")[0].heading).toMatch(/CRT/);
    expect(searchSections(index, "hit flash")[0].heading).toMatch(/flash white/);
    expect(searchSections(index, "isometric")[0].heading).toMatch(/isometric/i);
    expect(searchSections(index, "cliff")[0].heading).toMatch(/cliff/i);
    expect(searchSections(index, "y sort")[0].heading).toMatch(/behind/i);
    expect(searchSections(index, "build")[0].heading).toMatch(/build/i);
    expect(searchSections(index, "wander")[0].heading).toMatch(/wander/i);
    expect(searchSections(index, "zzzz nothing")).toEqual([]);
  });
});

describe("code examples use the real engine", () => {
  it("imports only what @engine/runtime exports, and calls real Game / Input / SaveData members", async () => {
    const runtime = (await import("@engine/runtime")) as Record<string, unknown>;
    const problems: string[] = [];
    for (const p of helpPages()) {
      for (const block of p.body.matchAll(/```ts\n([\s\S]*?)```/g)) {
        const code = block[1];
        for (const imp of code.matchAll(/import\s*\{([^}]*)\}\s*from\s*"@engine\/runtime"/g)) {
          for (const raw of imp[1].split(",")) {
            const name = raw.replace(/^\s*type\s+/, "").trim();
            if (name && !raw.trim().startsWith("type ") && !(name in runtime)) problems.push(`${p.id}: imports ${name}`);
          }
        }
        for (const [api, obj] of [
          ["Game", runtime.Game],
          ["Input", runtime.Input],
          ["SaveData", runtime.SaveData],
        ] as const) {
          for (const m of code.matchAll(new RegExp(`\\b${api}\\.(\\w+)`, "g")))
            if (!(m[1] in (obj as object))) problems.push(`${p.id}: ${api}.${m[1]}`);
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it("has lots of how-to recipes, and 'pause' finds them first", async () => {
    const { indexSections, searchSections } = await import("../src/help/search");
    const pages = helpPages();
    const recipes = indexSections(pages).filter((s) => s.pageSection === "How do I…" && /^how do i/i.test(s.heading));
    expect(recipes.length).toBeGreaterThanOrEqual(60);
    const r = searchSections(indexSections(pages), "pause");
    expect(r[0].heading.toLowerCase()).toContain("pause");
    expect(r[0].pageSection).toBe("How do I…");
    const pages_hit = new Set(r.map((x) => x.pageId));
    for (const id of ["ref-Game", "ref-Node", "guide-ui", "guide-scenes"]) expect(pages_hit).toContain(id);
  });
});

describe("Help keeps up with the script library", () => {
  it("every runtime export is documented, or listed as engine plumbing", async () => {
    const runtime = await import("@engine/runtime");
    const { INTERNAL } = await import("../src/help/internal");
    const documented = new Set(REFERENCE.map((e) => e.name));
    const missing = Object.keys(runtime).filter((k) => !documented.has(k) && !(k in INTERNAL));
    expect(missing).toEqual([]);
    // …and the plumbing list doesn't hold names that no longer exist.
    expect(Object.keys(INTERNAL).filter((k) => !(k in runtime))).toEqual([]);
  });

  it("features that have landed aren't still described as 'Not yet'", async () => {
    const { indexSections } = await import("../src/help/search");
    const { LANDED } = await import("../src/help/internal");
    const stale = indexSections(helpPages())
      .filter((s) => /\*\*Not yet/.test(s.text) && LANDED.some((re) => re.test(s.heading)))
      .map((s) => `${s.pageId}: ${s.heading}`);
    expect(stale).toEqual([]);
  });
});
