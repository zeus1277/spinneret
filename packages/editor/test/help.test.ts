import { describe, it, expect } from "vitest";
import { createNode, listNodeTypes, propsOf } from "@engine/runtime";
import { renderMarkdown } from "../src/help/markdown";
import { REFERENCE } from "../src/help/reference";
import { helpPages, searchHelp, pageForType } from "../src/help/index";

describe("markdown", () => {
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

  it("search ranks title matches first, then headings and members, then text", () => {
    const r = searchHelp("jump");
    expect(r.length).toBeGreaterThan(0);
    const titles = searchHelp("CharacterBody2D").map((x) => x.page.title);
    expect(titles[0]).toBe("CharacterBody2D");
    expect(searchHelp("isActionJustPressed")[0].page.title).toBe("Input");
    expect(searchHelp("zzzz-nothing")).toEqual([]);
  });
});
