# M22 (engine part): Inventory screen + hotbar, and the path tool

Voxel Valley's trains (the rest of M22) are part of the game and are designed in the game's own folder on Zeus's Mac,
not here. This spec covers the two engine pieces they need, which every game can use.

## Why

- **Hotbar and inventory screen:** Zeus wants to test his voxel game like Minecraft: pick what's in your hand from a
  hotbar, open a bag with E, drag things around, and in creative grab anything from a list. Today the engine has the
  inventory *data* (`Inventory`, `Items`, recipes, `CraftingStation`) but no screens, so every game hand-writes a text HUD.
- **Path tool:** "press a key to lay things in a row, then another key to curve it", for train track, walls, roads,
  fences, pipes, "or whatever else people can think of". It must feel like Create's track tool and be top tier.

## Goals

1. Ready-made **Hotbar** and **Inventory screen** that any game drops in and points at its `Inventory`.
2. A **path** in Voxel World: a start, an end and a bend; lay a material or a blueprint along it, smoothly and without gaps;
   preview it first; let games read the curve back (trains follow it).
3. Help kept in step (Zeus's rule): reference entries, How-do-I recipes, guide sections.

## Non-goals (this milestone)

- Trains themselves, bogeys, stations (game-side, Mac only).
- More than one bend per path (S-curves) — later; the data model allows more points.
- Changing the voxel size you place — later (Zeus: "eventually").
- The big block and decoration library — the next milestone, game-side content.
- Multiplayer syncing of inventories.

## Anti-goals

- Breaking existing games: `deep-dig` and `wild-isle` use the built-in `Inventory` and must keep working unchanged.
- Gaps or holes in curves, or a curved wall that looks like a staircase of whole blocks.
- An inventory screen that fights the mouse-look (it must free the mouse while open and take it back after).

## Approaches considered

**Inventory/crafting as a plugin** (Zeus: "the crafting and inventory system can be a plugin"):
- *A. New "Inventory UI" plugin with the screens; the data stays built in.* Nothing breaks; any game opts in to the
  screens. **Chosen** (Claude's call, flagged to Zeus).
- *B. Move the whole survival kit (data, recipes, crafting) into a plugin.* Matches the words most literally, but every
  existing game and Voxel World would need the plugin switched on, and it splits Items across two places. Can be done
  later by moving the files; the screens plugin doesn't block it.

**Path tool** (Zeus chose A):
- *A. Lay anything along a bendable path — chosen.* Block in hand → a smooth line/wall of a chosen width and height;
  blueprint in hand → the blueprint swept along the curve.
- *B. Rows with fixed corner pieces* — blocky curves. *C. Freehand* — too uneven for track.

## Design

### 1. Inventory UI plugin (`plugins/inventory-ui`)

Nodes (both are `Control`s, drawn with the engine's UI like the other HUD nodes):

- **Hotbar**: `inventory` (path to an `Inventory`), `slots = 9` (first N slots of the inventory), `size` (px per slot).
  Bottom-centre. Shows each slot's icon, count (if > 1) and the selected slot's frame; the selected item's name fades in
  above it when it changes. Keys 1–9 pick a slot, the mouse wheel steps through them (both can be turned off with
  `use_keys` / `use_wheel`). `selected` (number), `held()` → the item id in the selected slot or "",
  `selected_changed` signal.
- **InventoryScreen**: `inventory`, `hotbar` (path, so the screen shows the hotbar row under the bag), `toggle_action`
  (default `"inventory"` → E), `creative` (bool), `columns = 9`. Hidden until toggled. While open it frees the pointer
  (exits pointer lock) and sets `is_open`; closing gives it back if the game had it. Contents:
  - the bag grid (all slots after the hotbar), then the hotbar row;
  - **left-click** picks up a stack / puts it down / swaps; **right-click** picks up half, or drops one from the held stack;
    **shift-click** moves a stack between bag and hotbar; clicking outside the panel with a held stack drops it (emits
    `dropped(item, count)` — the game decides what a drop is, e.g. `ItemDrops`);
  - when `creative`: a second panel listing every item from `Items` with a search box; clicking one gives a full stack;
  - a tooltip with the item's name on hover.
  - Signals: `opened`, `closed`, `dropped(item, count)`.
- **Icons**: an item's `icon` (image path) if it has one; otherwise a small drawn block in its `color` (top lighter,
  sides darker) for `model: "block"` items; otherwise its first letter on a coloured tile.
- Items with `maxStack` already exist; stacking uses them (Inventory already does).

### 2. Path tool (Voxel World)

A path is `{ a, b, bend }` (cells; `bend` optional — no bend means straight). The curve is the quadratic Bézier through
`a` and `b` pulled towards `bend` (`bend` is where the middle of the curve passes through, not a hidden control point,
so aiming at a spot bends the curve *through* it). Height goes smoothly from `a` to `b`.

- `path(a, b, bend)` → a `VoxelPath` value: `length`, `at(t)` (point), `direction(t)`, `points(step)`, and
  `to_dict()/from_dict` so games can save it (trains).
- `build_path(a, b, bend, what, options)`:
  - `what` is a material name → lays a solid ribbon `width` cells wide (default 1) and `height` cells tall (default 1),
    sitting on the curve; `hollow`… not needed (a wall is width 1, height N).
  - `what` is a blueprint name → **sweeps** the blueprint along the curve: the blueprint's x axis runs along the path,
    its z axis across it, centred; it repeats every blueprint length. Every cell in the swept space looks up which spot
    of the blueprint it lands on (nearest point on the curve → distance along, distance across, height), so the result
    has no gaps on the outside of bends and no doubled cells on the inside.
  - `align: "ground"` (default) or `"follow"`: whether height follows the straight line from a to b (default) or each
    piece sits on the ground under it (roads over hills).
  - Respects survival: in survival it needs the materials in the inventory like blueprints do (`path_cost`,
    `path_missing`), and it returns the `VoxelPath`.
- `preview_path(a, b, bend, what, options)` shows it see-through (green, or red when something's missing in survival);
  `hide_preview()` already exists.
- `remove_path(a, b, bend, options)` carves the same ribbon out (to undo or dig a trench).
- Limits: paths up to 256 cells long; the swept space is computed per call (no change to the grid format).

### 3. How a game wires keys (Help recipe, also what Voxel Valley will use)

R: start/stop row mode. First click sets the start, the preview follows your aim to the end; second click fixes the end.
C: bend — the middle follows your aim. Left-click builds, right-click or Esc cancels. Shown as a Silk recipe.

## Help (same change)

- Reference: Hotbar, InventoryScreen (properties, methods, signals); Voxel World `path`, `build_path`,
  `preview_path`, `remove_path`, `path_cost`, `path_missing`, VoxelPath.
- How do I: "make a hotbar", "open an inventory with E", "creative item list", "build a curved wall", "lay track or a
  road along a curve" (blueprint sweep).
- Voxel World guide: a "Paths and curves" section.

## Left to the builder

Exact pixel sizes and colours (match the editor's dark UI), the tooltip delay, how many items the creative list shows per
page (scroll is fine), and the internal curve-sampling step (fine enough that 1/16 m voxels show no gaps).

## Testing

Unit tests for slot clicking rules (pick up, place, swap, split, shift-move, creative give), hotbar selection by key and
wheel, path maths (length, ends, through-the-bend point), ribbon and sweep (no gaps along a 90° bend, symmetric, blueprint
repeat), survival cost. A browser check: open the screen, drag a stack, pick from creative, build a curved wall.
