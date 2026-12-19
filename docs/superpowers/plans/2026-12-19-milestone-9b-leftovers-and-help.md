# Milestone 9b — Leftovers + Help Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finish what M9 left out (pause, editor messages in Output, model/scene previews in Assets, particle rotation and flipbooks, a real end-to-end test of Pixel Hop's loop) and add a built-in **Help** window. It holds guides for learning the engine and a **Script Reference** for every node and API, with copyable examples.

**Architecture:** Pause is a `processMode` on Node, read by SceneTree each tick. Particles keep a rotation per particle and a flipbook frame chosen by age. The editor wraps its own console into the Output log and renders previews offscreen with one shared WebGLRenderer. Help content lives in the editor: markdown guides (`help/guides/*.md`, imported with Vite `?raw`) shown by a small built-in markdown renderer (no new packages), plus a structured reference (`help/reference.ts`). A test keeps the reference in sync with the engine: every registered node type and every Inspector property must be documented.

**Tech Stack:** TypeScript, three.js, React 18, Vitest. No new packages.

**Spec:** `docs/superpowers/specs/2026-12-15-three-engine-design.md` (accessibility goal: "as accessible and easy to use as Godot").

## Global Constraints

- No new npm packages.
- Help works offline (bundled), and every code example in it uses real engine APIs.
- 2D is the main focus: guides lead with 2D.

## Review Focus

1. A node with `processMode "always"` under a paused parent keeps running; physics doesn't step while paused, and timers based on `delta` don't jump when unpaused.
2. Markdown from a guide can't inject HTML (everything is escaped; only our tags are produced).
3. A new node type added later without docs → the sync test fails and names it.
4. Previewing a model that fails to load shows the icon, not a broken image, and doesn't leak renderers.
5. Help search finds matches in titles, headings and reference member names.

---

### Task 1: Pause

**Files:** `runtime/src/Node.ts` (`processMode`), `SceneTree.ts`, `game.ts` (`Game.paused`). Test `runtime/test/pause.test.ts`.

**Produces:** `type ProcessMode = "inherit" | "pausable" | "always" | "whenPaused"`; `Node.processMode` (saved, shown in the Inspector, default "inherit"; the root counts as "pausable"); `SceneTree.paused: boolean`; `Game.paused` get/set. While paused, nodes that resolve to "pausable" get no `_process`/`_physicsProcess`/`_engineProcess`, physics doesn't step, and the physics accumulator doesn't build up. "always" nodes always run; "whenPaused" nodes only run while paused (pause menus).

- [ ] Tests for each mode, inheritance, physics not stepping (a falling body stays put), resuming without a catch-up burst. Implement. Commit.

### Task 2: Particle rotation and flipbooks

**Files:** `particles/sim.ts` (rotation, spin), `particles/render.ts` (rotation + UV frame per instance), `Particles2D.ts`/`Particles3D.ts` (props `angleMin`, `angleMax`, `spinMin`, `spinMax` in degrees and degrees/second; `hframes`, `vframes`, `animate` meaning the flipbook plays once over each particle's life). Tests in `particles.test.ts`.

- [ ] Tests: spawn angle within the range; spin advances rotation; `frameFor(life, frames)` = floor(life × frames) clamped to the last frame; props saved. Implement (shader gets an `aFrame` attribute and `frames` uniform). Commit.

### Task 3: Editor messages in Output + previews in Assets

**Files:** `editor/src/bottom/output.ts` (`captureConsole(log, source)`), `main.tsx`; `editor/src/bottom/previews.ts` (`renderPreview(path, project): Promise<string | null>`, cached, one shared offscreen renderer; models framed by bounding box; scenes drawn through a `Viewport` at 128×80), `AssetsPanel.tsx` (models and scenes use previews, falling back to icons); clear the cache when a file is saved. Tests `editor/test/output.test.ts` (captureConsole forwards warn/error and keeps calling the original).

- [ ] Tests, implement, check in the browser (the Assets grid shows a scene picture and the Pixel Hop scenes). Commit.

### Task 4: Pixel Hop end-to-end test

**Files:** `examples/platformer-2d/test/loop.test.ts`, run by the root test command. It loads the real scenes and scripts from disk with stubbed textures and audio, plays title → level, collects each coin (emitting the Area2D signal), ticks 3 s, and expects: back on the title, `SaveData.get("best")` > 0, and the title label showing the best time.

- [ ] Write it; fix whatever it finds. Commit.

### Task 5: Help content: markdown renderer, guides, script reference

**Files:** `editor/src/help/markdown.ts` (`renderMarkdown(md): string` with headings, paragraphs, lists, fenced code, inline code, bold, italics, links, and `help:` links between pages; all text escaped), `editor/src/help/guides/*.md`, `editor/src/help/reference.ts`, `editor/src/help/index.ts` (`helpPages()`, `searchHelp(query)`). Tests `editor/test/help.test.ts`.

**Produces:**
```ts
type RefMember = { name: string; signature?: string; doc: string };
type RefEntry = { name: string; extends?: string; kind: "node" | "api"; summary: string; props?: Record<string, string>;
  methods?: RefMember[]; signals?: RefMember[]; example?: string };
const REFERENCE: RefEntry[];
type HelpPage = { id: string; title: string; section: "Guides" | "Nodes" | "Scripting API"; body: string /* markdown */ };
```
Guides (2D first): Getting started · Your first 2D game · Nodes & scenes · Scripting basics · Input · Physics (2D & 3D) · Animation · Tilemaps · Particles · UI · Audio · Scenes, autoloads & saving · 3D · Exporting. Reference: every registered node type (props from the engine's own PropDefs, with descriptions) and the APIs Game, Input, SaveData, Signal, Node lifecycle.

- [ ] Tests: renderer escapes HTML and handles each construct; every registered type has an entry; every PropDef of every type is documented (failure names type.prop); every `help:` link points at a page; search ranks title > heading > body.
- [ ] Commit.

### Task 6: Help window

**Files:** `editor/src/help/HelpWindow.tsx`, `App.tsx` (topbar "? Help", F1), `InspectorPanel.tsx` ("?" beside the type name opens that node's page), `styles.css`, README.

UI: a large modal with a search box at the top, a left nav grouped by section, and a content area. Code blocks get a Copy button. In-page `help:` links navigate. Back button. It opens to "Getting started", or to the selected node's page from the Inspector.

- [ ] Browser check: open with F1, search "jump", open AnimationTree from the Inspector "?", copy a code block. Commit. Final self-review; push.
