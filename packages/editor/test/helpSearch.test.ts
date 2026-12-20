import { describe, it, expect } from "vitest";
import { indexSections, searchSections, suggest, slug } from "../src/help/search";
import { renderMarkdown } from "../src/help/markdown";
import type { HelpPage } from "../src/help/index";

const pages: HelpPage[] = [
  {
    id: "howto-flow",
    title: "Game flow",
    section: "How do I…",
    body: `# Game flow

## How do I pause the game?
<!-- keywords: freeze, stop time -->
Set \`Game.paused = true\`.

## How do I restart the level?
Call \`Game.reloadScene()\`.`,
  },
  {
    id: "guide-ui",
    title: "UI",
    section: "Guides",
    body: `# UI

Labels and buttons.

## Pause menus
Make a menu that shows while the game is paused.`,
  },
  {
    id: "ref-Node",
    title: "Node",
    section: "Nodes",
    body: `# Node

## Properties

- **processMode**: what it does while the game is paused.
- **name**: the node's name.`,
  },
  {
    id: "howto-save",
    title: "Saving",
    section: "How do I…",
    body: `# Saving

## How do I save a high score?
Use \`SaveData.set("best", score)\`.

## How do I save settings?
Store the volume with SaveData.`,
  },
];
const index = indexSections(pages);

describe("help search", () => {
  it("splits pages into sections with anchors", () => {
    const s = index.find((x) => x.heading === "How do I pause the game?")!;
    expect(s.pageId).toBe("howto-flow");
    expect(s.anchor).toBe("how-do-i-pause-the-game");
    expect(s.keywords).toEqual(["freeze", "stop time"]);
  });

  it("'pause' finds the recipe first, then the guide section and the property", () => {
    const r = searchSections(index, "pause");
    expect(r[0].heading).toBe("How do I pause the game?");
    const where = r.map((x) => `${x.pageId}#${x.heading}`);
    expect(where).toContain("guide-ui#Pause menus");
    expect(where).toContain("ref-Node#Properties");
    expect(r.find((x) => x.pageId === "ref-Node")!.snippet).toContain("processMode");
  });

  it("keywords and synonyms widen the search", () => {
    expect(searchSections(index, "freeze")[0].heading).toBe("How do I pause the game?");
    expect(searchSections(index, "retry")[0].heading).toBe("How do I restart the level?");
  });

  it("every word must match", () => {
    const r = searchSections(index, "save score");
    expect(r.map((x) => x.heading)).toEqual(["How do I save a high score?"]);
  });

  it("small word differences still match (pausing, paused)", () => {
    expect(searchSections(index, "pausing")[0].heading).toBe("How do I pause the game?");
  });

  it("suggests a correction for typos", () => {
    expect(searchSections(index, "pasue")).toEqual([]);
    expect(suggest(index, "pasue")).toBe("pause");
    expect(suggest(index, "save scroe")).toBe("save score");
    expect(suggest(index, "pause")).toBeNull();
  });

  it("returns the words to highlight", () => {
    const r = searchSections(index, "restart");
    expect(r[0].terms).toContain("restart");
  });
});

describe("headings get anchors, comments are hidden", () => {
  it("renders ids and drops keyword comments", () => {
    const html = renderMarkdown("## How do I pause?\n<!-- keywords: freeze -->\nText");
    expect(html).toContain(`<h2 id="${slug("How do I pause?")}">How do I pause?</h2>`);
    expect(html).not.toContain("keywords");
  });
});

describe("search finds Silk words", () => {
  it("a word only in an example's Silk version finds that section", async () => {
    const { helpPages } = await import("../src/help/index");
    const index = indexSections(helpPages());
    const hits = searchSections(index, "just_pressed");
    expect(hits.length).toBeGreaterThan(0);
  });
});
