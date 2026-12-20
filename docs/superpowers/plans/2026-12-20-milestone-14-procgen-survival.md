# Milestone 14 — Procedural generation and survival basics: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** Seeded noise and wave function collapse for level generation, and survival building blocks (inventory, crafting, stats, day/night), all documented in Help and shown in a Silk demo.

**Architecture:** New runtime folders `procgen/` and `survival/`, exported from `@engine/runtime`, registered node types where they're nodes. Silk sees them through the generated engine table.

**Tech Stack:** TypeScript runtime, vitest, no new packages.

**Spec:** docs/superpowers/specs/2026-12-20-milestone-14-procgen-survival-design.md

## Global Constraints
- No new npm packages.
- Every change updates Help in the same task (CLAUDE.md rule; tests enforce it). Regenerate the Silk engine table with UPDATE_SILK=1 and the Silk example tabs with UPDATE_SILK=1 on test/silkExamples.test.ts.
- 2D first; nothing here may break 3D.

## Review Focus
- A WFC tile set with no solution: it returns None after `tries`, never loops forever.
- Inventory full: `add` returns the leftover count; nothing is lost silently.
- Stat with regen past max or drain past 0: clamped, and the signals fire once per crossing.
- DayNightCycle with day_length 0 or a negative value: no NaN, no crash.
- The same seed gives the same noise map and the same WFC result.

### Task 1: Rng and Noise
Files: runtime/src/procgen/Rng.ts, Noise.ts; test runtime/test/procgen.test.ts; Help reference + howto/world-gen.md.
Produces: `class Rng(seed?: number|string)`: next(), int(a,b), range(a,b), chance(p), pick(list), shuffle(list). `class Noise(seed?)`: get(x,y) → -1..1, fbm(x,y,{octaves,lacunarity,gain}). `noiseMap(w,h,{seed,scale,octaves}) → number[][]` (0..1).

### Task 2: Wave function collapse and painting grids
Files: runtime/src/procgen/wfc.ts, tiles helpers; tests; Help.
Produces: `wfcRulesFromSockets(tiles)`, `wfcRulesFromExample(grid)`, `solveWfc({width,height,rules,seed,tries,fixed}) → number[][] | null`, `TileMapLayer.paintGrid(grid, map?, origin?)`, `TileMapLayer.readGrid(rect)`.

### Task 3: Items and Inventory
Files: runtime/src/survival/items.ts, Inventory.ts; tests; Help.
Produces: `Items.define({id,name?,max_stack?})`, `Items.get(id)`; node `Inventory` (props size, saved contents): add(id,n) → leftover, remove(id,n) → bool, count(id), has(id,n), slots, clear(), toJSON/load, signal changed.

### Task 4: Recipes and CraftingStation
Produces: `Recipes.add({id, inputs, outputs, station?, time?})`, `Recipes.get`, `Recipes.can_craft(id, inv)`, `Recipes.craft(id, inv) → bool`, `Recipes.available(inv, station?)`; node `CraftingStation` (prop station): start(id, inv) → bool, progress, busy, signal crafted(id).

### Task 5: Stat and DayNightCycle
Produces: node `Stat` (max, value, regen) with changed(value), emptied, filled signals; node `DayNightCycle extends CanvasModulate` (day_length, time, running): hour, is_night, day; signals sunrise, sunset, new_day(day).

### Task 6: Wild Isle demo + review
examples/wild-isle in Silk; scripts/wildisle.test.ts; browser check; self-review; push; fast-forward main.
