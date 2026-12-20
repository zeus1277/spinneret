# Milestone 15 — Plugins and Block World (design)

Zeus: "go ahead with the next thing [the block world] and make sure you add the plugins menu so these things can be editable plugins for other creators."

## Plugins
- A plugin is a folder in the project: `plugins/<id>/plugin.json` plus its files. Manifest: `{ id, name, version, author?, description?, main?, nodes?, help? }`.
  - `main`: a TypeScript/JS module exporting `nodes` (node classes to register) and optionally `start()`.
  - `nodes`: `{ TypeName: { file, extends } }`, node types written as scripts (Silk or TS). Their class is registered under TypeName.
  - `help`: markdown files shown in Help under "Plugins".
- project.json `plugins: [ids]` lists the ones that are on. The game (editor play, exported) loads them before the first scene.
- Official plugins live in the repo's `plugins/` folder. **Add to project** copies one into the project, so it's the creator's own copy to edit.
- Editor **Plugins** window (header button): installed plugins with on/off switches and Edit (opens the main file), the official library with Add, and **New plugin** (a working template).
- Silk scripts reach plugin features through the plugin's nodes (`$World.dig(…)`), since Silk checks engine names when compiling.

## Block World (official plugin `block-world`)
- Core Keeper-style isometric layers: z = 0 is the surface, then levels below. Each level has a floor layer and a block layer (solid). The world is stored in chunks (16 × 16 cells per level), made on demand from a seed with noise (surface: grass, sand, water, trees as blocks; below: stone, dirt, caves, coal and iron ore).
- Only chunks near the player are drawn (`view_radius`); edits are kept and can be saved (`save()` / `load()`).
- `hit(x, y, z, power)` breaks blocks by hardness and returns the dropped item; `place(x, y, z, id)` puts one; `dig_down(x, y, z)` opens a hole to the level below; `level` is the level shown; `move_to_level(z)`.
- Cutaway: only the current level and the one below (dimmed) are drawn; levels above hide. The player collides with its current level only (collision layer per level).
- Darkness: underground, a CanvasModulate the plugin owns gets enabled (new `CanvasModulate.enabled`), and torches (placed blocks with a light) and the player's light show the way.
- Its own tile art (generated pixel art: stone, dirt, ores, floors, torch).

## Non-goals
Silk scripts extending plugin node types (later), plugin downloads from the internet (Spindle, later), 3D voxels.
