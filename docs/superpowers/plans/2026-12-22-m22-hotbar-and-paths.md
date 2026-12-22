# M22 (engine): Hotbar, inventory screen and path tool — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ready-made hotbar + inventory screen (new `inventory-ui` plugin) and a bendable path tool in Voxel World.

**Architecture:** Pure logic in small modules (`slots.ts`, `path.ts`) with unit tests; thin nodes on top (DOM `Control`s for
the UI, Voxel World methods for paths). Inventory data stays in the runtime; one new runtime method (`setSlot`).

**Tech Stack:** TypeScript, three.js, vitest, the engine's DOM-based `Control` UI.

**Spec:** `docs/superpowers/specs/2026-12-22-m22-hotbar-and-paths-design.md`

## Global Constraints

- No new npm packages. 2D focus; 3D keeps working. Every engine change updates Help in the same change (CLAUDE.md).
- `deep-dig` and `wild-isle` must keep working unchanged (`npm test` plays them).
- Paths: up to 256 cells long; no gaps along a 90° bend.

## Review Focus

1. Screen open + game still reading clicks: a click in the open inventory must not also dig/place (games check `is_open`; the recipe shows it).
2. Picking up a stack then closing the screen: the held stack goes back into the inventory (or drops if full), never vanishes.
3. Stacks over `maxStack` from creative or right-click placing: never exceed it.
4. A path with `a == b` or a bend on the straight line: no crash, sensible result (one cell / straight).
5. Blueprint sweep with a blueprint 1 cell long, and paths going down hill: no gaps, no NaN.

---

### Task 1: `Inventory.setSlot` (runtime)

**Files:** Modify `packages/runtime/src/survival/Inventory.ts`, `packages/editor/src/help/reference.ts`; Test `packages/runtime/test/survival.test.ts` (or the existing inventory test file).

**Interfaces:** Produces `setSlot(index: number, slot: Slot): void` — clamps count to `maxStack`, `null`/count ≤ 0 empties, out-of-range ignored, emits `changed`.

- [ ] Test: set, clamp to maxStack, empty with null and count 0, out of range is ignored, `changed` fires.
- [ ] Implement; add the reference entry; `npm test -w packages/runtime` and editor help tests pass; commit.

### Task 2: Slot rules (`plugins/inventory-ui/slots.ts`)

**Interfaces:** Produces
- `type Held = { item: string; count: number } | null`
- `click(slots: Slot[], held: Held, i: number, how: "left" | "right" | "shift", opts: { hotbar: number; maxOf: (id) => number }): { slots: Slot[]; held: Held }`
  - left: empty hand picks up the stack; holding → place into empty, merge into same item (up to max, rest stays held), swap with a different item.
  - right: empty hand picks up half (rounded up); holding → put one into an empty or same-item slot.
  - shift: move the stack from the hotbar (i < hotbar) to the bag, or bag to hotbar, merging first then empty slots; leftovers stay.
- `stepSelection(current: number, delta: number, size: number): number` (wraps).
- `putBack(slots, held, maxOf): { slots, left: number }` — returns held items to slots (merge then empty).

- [ ] Tests for every rule above (and Review Focus 2, 3); implement; commit.

### Task 3: Hotbar and InventoryScreen nodes + plugin + Help

**Files:** Create `plugins/inventory-ui/{plugin.json, main.ts, icons.ts, help/inventory-ui.md, inventory-ui.test.ts}`.

**Interfaces:** Consumes Task 1 and 2. Produces nodes `Hotbar` (props `inventory`, `slots`, `slot_size`, `use_keys`,
`use_wheel`; `selected`, `held()`, `select(i)`, `selected_changed`) and `InventoryScreen` (props `inventory`, `hotbar`,
`toggle_action`, `creative`, `columns`; `is_open`, `open()`, `close()`, `toggle()`, `click(i, how)`, `give(item)`,
`held`, signals `opened`, `closed`, `dropped(item, count)`). Test hooks: `Hotbar.handleKey(code)`, `Hotbar.handleWheel(dy)`.

- [ ] Tests (node-level, no DOM): keys 1–9 and wheel select; `held()`; toggle opens/closes; clicks go through to the
  Inventory; closing returns a held stack (drops the rest via `dropped`); creative `give` gives a full stack; non-creative
  `give` does nothing.
- [ ] Implement DOM drawing (slots, counts, selected frame, name toast, bag panel, creative panel with search, tooltip,
  held stack following the mouse, freeing/retaking pointer capture via `Input.captureMouse`).
- [ ] Help page + keywords; commit.

### Task 4: Path maths (`plugins/voxel-world/path.ts`)

**Interfaces:** Produces
- `class VoxelPath { constructor(a: V3, b: V3, bend?: V3 | null); length; at(t): V3; direction(t): V3; points(step = 0.5): V3[]; nearest(p: V3): { t: number; along: number; across: number; up: number }; toJSON(); static from(json) }`
  — quadratic Bézier passing *through* `bend` at its middle (control = 2·bend − (a+b)/2); `along` is arc length.
- `ribbonCells(path, width, height): V3[]` — every cell whose centre is within the ribbon (no duplicates, no gaps).
- `sweepCells(path, bp: { size: V3; get(x,y,z): number }, align?): { cell: V3; m: number }[]` — per-cell lookup into the
  blueprint (x along, repeating every `size.x`; z across, centred; y up).

- [ ] Tests: ends and middle (passes through bend), arc length of a straight line, 90° bend ribbon is 4-connected
  with no gaps, symmetric; a == b; bend on the line; sweep repeats; downhill; 256-cell limit throws a clear error.
- [ ] Implement; commit.

### Task 5: Voxel World path API + Help

**Files:** Modify `plugins/voxel-world/main.ts`, `plugins/voxel-world/help/voxel-world.md`; Test `plugins/voxel-world/path-api.test.ts`.

**Interfaces:** `path(a,b,bend)`, `build_path(a,b,bend,what,options)` → VoxelPath, `preview_path(...)`, `remove_path(a,b,bend,options)`,
`path_cost(...)`, `path_missing(...)` (camelCase in TS: `buildPath`, … — Silk maps snake_case).

- [ ] Tests: material ribbon built; blueprint sweep built; survival takes materials and refuses when missing; remove carves;
  preview doesn't change the grid.
- [ ] Implement; Help section "Paths and curves" + Silk recipe with R/C keys; full `npm test`; commit.

### Task 6: Browser check and push

- [ ] A test project with voxel-world + inventory-ui: hotbar shows, E opens, drag a stack, creative give, curved wall
  built with R/C. Self-review; push `m22`; fast-forward `main`.
