# Spinneret roadmap

What's next for the engine, in order. Zeus's own game, Voxel Valley, has its own roadmap in its repo
(zeus1277/voxel-world); features it needs that any game could use are built here as engine features.

## Up next

1. **Seeing far in voxel worlds** — done: far land to the horizon, background chunk workers, faster meshing.
2. **Recipe book** (inventory-ui plugin) — done: a searchable list of recipes next to the crafting grid; click one to see its
   shape and fill the grid.
3. **Generated structures** (Voxel World) — done: villages, windmills (turning sails), ruins, watchtowers, wells and dungeons with loot chests,
   built from the game's own blocks and the same for a seed; each game chooses which it wants.
4. **Particle editor** — design effects (smoke, fire, footprints, sparks, dust) and see them live, saved as reusable
   effect files any game can use, built on the engine's particles and fitting Silk and the voxel world.
5. **Game export** — fix exporting games whose scripts import three.js.

## Done

- Loom → Send to game: a voxel model becomes a game's own block or blueprint, written into its blocks.json.
- UI styling: a Style on every UI node, themes, classes, .css files and the HtmlBox node.
- The desktop app (Tauri) with update pop-ups, and version control (GitHub) in the editor.
- Crafting grid, pause menu, mining like a block game, held items, block art, trees that fall.

## Later

- Loom: props (lanterns, barrels, signs as full-detail models) placed as items.
- Redstone-like in-world logic (not dust).
- Loom 3 (subdivision, booleans, sculpting) and Loom 4 (bones and animation).
- Different voxel sizes when placing.
- Optional open-source integrations as plugins (Yuka, Recast, postprocessing, troika, Ink/Yarn, jsfxr, LDtk, …).
