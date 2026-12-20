# Milestone 14 — Procedural generation and survival basics (design)

Zeus asked for level generation (noise maps, wave function collapse) usable from Silk, and the engine pieces his isometric survival game needs. He handed the choices to me ("do whatever you think should be next"). Chunked block worlds, cutaway digging and tile lighting are the next milestone, which builds on this one.

## Goals
- Seeded randomness, so the same seed makes the same world.
- 2D noise for terrain: smooth noise, layered noise (fbm), and a whole noise map in one call.
- Wave function collapse: define tiles with edge labels, or learn the rules from a small example painted in a TileMapLayer, then generate a bigger area. Restarts on a dead end.
- Helpers that paint a generated grid into a TileMapLayer.
- Survival kit as nodes and simple APIs that read well in Silk:
  - items with stack sizes, and an `Inventory` node with slots;
  - recipes, crafting from an inventory, and a timed `CraftingStation` (furnace, kiln);
  - `Stat` (health, hunger: max, value, regen or drain per second, emptied/filled signals);
  - `DayNightCycle` (tints the 2D world; hour, is-night, sunrise/sunset/new-day signals).
- Help: reference for every new type, "How do I…" recipes, all in Silk and TypeScript.
- A demo, **Wild Isle**, written in Silk: a generated isometric island; gather wood, craft walls, a hunger stat, day and night. Played end to end by a test.

## Non-goals
Chunks and voxels, saving whole worlds, drag-and-drop inventory UI (scripts and Labels for now), 3D noise.

## Approaches
- Noise: Perlin-style gradient noise (chosen): smooth, standard, easy to explain. Value noise is blockier. Simplex is patented-adjacent history and harder to read.
- WFC: the "simple tiled" model with adjacency rules (chosen), fed by edge labels or learned from an example. The overlapping model gives richer output but is far slower and harder to explain.
- Survival pieces as nodes (Inventory, Stat, DayNightCycle, CraftingStation) so they show in the Scene tree and the Inspector. Items and recipes are global registries, because they're game data, not things in a scene.

## Calls I made
- `Rng` uses sfc32, seeded from a number or text (hashed).
- `Noise.get(x, y)` gives -1…1. `noise_map` gives 0…1, the easiest kind to threshold ("above 0.6 is a mountain").
- The WFC result is a list of rows of tile ids, or None after `tries` dead ends.
- Inventory slots hold `{item, count}` or None. `add` returns what didn't fit.
- `DayNightCycle` extends CanvasModulate, so it is the world's tint.
