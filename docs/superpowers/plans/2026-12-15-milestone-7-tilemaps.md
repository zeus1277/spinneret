# Milestone 7 — Tilemaps Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Godot-style tilemaps: TileSets made from your pixel art, a TileMapLayer node painted in the 2D view (brush, rectangle, fill, erase, picker), auto-tiling terrains, and solid tiles that collide with 2D physics.

**Architecture:**
- **Tileset file** (`.tileset.json`): `{ texture, tileSize: [w,h], tiles: { "<index>": { solid?: true } }, terrains: [{ name, color, tiles: { "<mask>": index } }] }`. Tile index = row × columns + column. Terrain masks use 4 sides: N=1, E=2, S=4, W=8; a bit is set when that neighbour has the same terrain.
- **TileMapLayer** stores cells sparsely as `"x,y" → { tile, terrain? }` and saves them compactly as `[[x, y, tile, terrain?]…]`. It draws itself Pixi-tilemap style, in 16×16-cell chunks: one mesh per chunk, and only changed chunks are rebuilt.
- **Draw order:** the sprite batcher now orders sprites and tilemaps together by zIndex and tree order.
- **Collisions:** solid cells are merged into as few rectangles as possible (greedy meshing) and become one static body. If tiles change during play, the body is rebuilt.

**Tech Stack:** no new packages.

**Spec:** `docs/superpowers/specs/2026-12-15-three-engine-design.md` (roadmap M7)

## Global Constraints
- No new packages. Tiles are crisp (nearest filtering), with no seams between them.
- Godot names: `TileMapLayer`, `setCell`, `getCell`, `eraseCell`, `localToMap`, `mapToLocal`, `getUsedCells`.
- Painting is undoable as one step per stroke.

## Review Focus
1. Painting across a chunk border rebuilds both chunks, and only those (Task 1).
2. A terrain cell next to cells of a different terrain doesn't connect to them (Task 1).
3. A character walking across a flat floor made of many tiles doesn't snag on the seams between tiles (Task 2).
4. Erasing a terrain tile re-tiles its neighbours (Task 1).
5. A tileset file that's missing or broken leaves the map empty with one error, and doesn't crash the editor (Task 1).

### Task 1: TileSet + TileMapLayer runtime
`runtime/src/tiles/TileSet.ts` (`TileSetData`, `loadTileSet`, `tileUV`, `columns`), `runtime/src/tiles/TileMapLayer.ts` (cells, terrain autotile, chunked meshes, serialization as prop kind "cells"), `render2d/SpriteBatcher.ts` (`collectDrawables` with tilemaps in order). Tests: set/get/erase, compact serialization, autotile masks + neighbour updates + other-terrain isolation + fallback, local↔map, chunk dirtiness, draw order with sprites, missing tileset.

### Task 2: Tile collisions
`runtime/src/tiles/mergeRects.ts` (greedy), PhysicsWorld2D support (TileMapLayer → fixed body; rebuild on change). Tests: merging shapes, character lands on a tile floor and is on the floor, runs along a 30-tile floor without stopping, a tile placed during play becomes solid.

### Task 3: TileSet editor
Editor tab for `.tileset.json`: the texture with a grid; tile size; click to select a tile; toggle Solid; terrains (add, name, color); "Fill from 4×4 block" (16 masks in order from a chosen tile); per-tile edge toggles (N/E/S/W) for the selected terrain. "🧱＋ New tileset" from a selected image in FileSystem. Tests: `blockTerrain(startIndex, columns)`, mask editing helpers.

### Task 4: Painting tiles in the 2D view
With a TileMapLayer selected, a TileMap dock shows the tileset palette and terrains, with tools Select/Paint (D) / Rect (R) / Fill (B) / Erase (E) / Pick (I). Hover preview; painting is one undo step per stroke (new `store.recordStep`). Drag a `.tileset.json` into the 2D view → a new TileMapLayer. Tests: `rectCells`, `fillCells` (bounded, same tile/terrain), stroke undo.

### Task 5: Demo, docs, review
Pixel Hop's level rebuilt from a generated tileset (grass/dirt terrain + decorations), with collisions from tiles. README section. Final review.
