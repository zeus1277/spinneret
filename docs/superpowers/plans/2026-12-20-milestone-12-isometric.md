# Milestone 12 — Isometric 2D Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Isometric tilemaps with depth sorting and height, grid building with a ghost preview, and iso pathfinding, each with Help, plus an iso starter example.
**Spec:** docs/superpowers/specs/2026-12-20-milestone-12-isometric-design.md

## Global Constraints
- No new npm packages. Square tilemaps and every existing example keep working unchanged.
- Every engine change updates Help in the same commit; `npm test` green after every task.

## Review Focus
- Negative cell coordinates in iso (floor rounding).
- A square map with a parent Y Sort: behaviour unchanged.
- Changing shape/cellSize after painting: meshes and collision rebuild.
- BuildGhost over a cell outside the map, or with no map set.
- Pathfinding when start or goal is occupied/blocked.

### Task 1: Iso grid
TileMapLayer `shape`, `cellSize`, `cellPixelSize`, iso `mapToLocal`/`localToMap`, iso meshes (bottom-aligned images), diamond colliders; editor: diamond grid, hover and painting, picking box; Help (TileMapLayer ref, Tilemaps guide "Isometric", recipe). Tests: coordinate round trips incl. negatives, mesh vertex positions, collider shapes.

### Task 2: Depth sorting and height
Row drawables for iso layers under a Y Sort parent; `elevation` (Node2D extra prop + TileMapLayer) applied in drawing and sorting; `blockBelow`, `edgeLayer` colliders; Help (height guide section, cliff/stairs/bridge recipes). Tests: draw order of rows vs sprites, elevation tie-breaks, drawing offset, colliders.

### Task 3: Grid building
TileMapLayer occupancy; BuildGhost node; Help (ref, "build walls and chests", "remove what I built"). Tests: snapping (square + iso), validity, occupancy.

### Task 4: Iso pathfinding
AStarGrid2D via the layer (iso, blockBelow, occupancy); Help updates. Tests.

### Task 5: Iso starter example + review
`examples/iso-survival`: generated pixel tiles, an 8-direction player, a cliff with stairs, placing walls with the ghost, a wandering animal that paths around them. End-to-end test, browser check, self-review, push and fast-forward main.
