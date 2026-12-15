# Milestone 6 — Folder Tree, Pixel Editor, AnimatedSprite2D Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Godot-style folder tree in FileSystem (folders, new folder, drag to move, rename, references kept working), a built-in pixel editor (tools, palette, layers, frames, onion skin, animation tags, sprite-sheet export), and AnimatedSprite2D to play those animations.

**Architecture:** FileSystem becomes a tree built from `/__project/tree`; moves go through the server, which rewrites path references in scenes and project.json. The pixel editor keeps its source in `<name>.pixel` (JSON: size, palette, layers, frames, cels as base64 RGBA, tags) and on save exports `<name>.png` (all frames in one row) plus `<name>.sprite.json` (`{ texture, hframes, vframes, animations: { tag: { frames, fps, loop } } }`). AnimatedSprite2D extends Sprite2D, reads a `.sprite.json`, and advances frames in play mode.

**Tech Stack:** No new packages (canvas 2D for the editor and PNG export).

**Spec:** `docs/superpowers/specs/2026-12-15-three-engine-design.md` (roadmap M6)

## Global Constraints
- No new packages. Pixel editor model is pure TypeScript (testable without a browser).
- Moving/renaming never overwrites an existing file or folder.
- Exported PNG keeps exact pixels (no smoothing, no color changes).

## Review Focus
1. Moving a file that scenes reference → references updated; the scene still loads (Task 1).
2. Moving a folder into itself or a child of itself → refused (Task 1).
3. Flood fill on a large empty canvas → no stack overflow, fills exactly the region (Task 2).
4. Undo in the pixel editor after switching frames/layers → restores the right cel (Task 2).
5. AnimatedSprite2D with an animation name that doesn't exist → warns once, keeps showing current frame (Task 4).

### Task 1: Folder tree
Server: `GET /__project/tree` → `{ files: string[]; dirs: string[] }`; `POST /__project/mkdir {path}`; `POST /__project/move {from, to}` (file or folder; refuses existing target, outside-project paths, folder into itself; rewrites exact-path references in `*.scene.json`, `*.sprite.json`, `*.pixel` and `project.json`, including paths inside a moved folder). Helpers: `buildTree(files, dirs): TreeNode`, `rewriteRefs(text, from, to): string`. UI: collapsible folders (state remembered), New Folder (into selected folder), drag files/folders onto folders (or the root) to move, double-click name… F2/right-click Rename, editor tabs/open scene follow a move.
Tests: tree building/sorting (folders first), rewriteRefs exact match only, routes for mkdir/move/refusals/reference rewrite.

### Task 2: Pixel model
`packages/editor/src/pixel/model.ts`: `createDoc(w,h)`, `addLayer/removeLayer/moveLayer`, `addFrame/duplicateFrame/removeFrame`, cel access, `composite(doc, frame): Uint8ClampedArray`, tools `pencil`, `erase`, `line` (Bresenham), `rect(filled?)`, `fill` (iterative scanline, contiguous, exact color), `pick`, `History` (per-cel snapshots, undo/redo), `serialize/deserialize` (.pixel), `exportSheet(doc) → { rgba, width, height, spriteJson }`, `importRGBA(rgba, w, h, hframes)`.
Tests for each, including RF3/RF4.

### Task 3: Pixel editor UI
Tab type for `.pixel` files; New Sprite button in FileSystem (asks name + size, default 16×16); "Edit pixels" for .png (imports). Tools bar (pencil B, eraser E, line L, rect R, fill G, picker I), zoomable canvas with checkerboard, grid, onion skin; palette (default 32-color palette + add current color), color input; layers panel (add/delete/hide/reorder); frames strip (add/duplicate/delete, play preview at tag fps); tags (name, from, to, fps, loop). Cmd/Ctrl+S saves .pixel + .png + .sprite.json. Undo Cmd/Ctrl+Z inside the editor.

### Task 4: AnimatedSprite2D + demo
Runtime `AnimatedSprite2D extends Sprite2D { spriteFrames: string (.sprite.json); animation; speedScale; autoplay; play(name?); stop(); playing; animationFinished: Signal<[string]> }`; loads JSON via fetchJSON resolver (resource URL). Tests with injected loader. Editor: drop `.sprite.json` → AnimatedSprite2D; Inspector animation picker. Pixel Hop hero becomes `assets/hero.pixel` with tags idle/run/jump, Player script uses `play()`.
