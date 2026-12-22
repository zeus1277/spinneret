# Spinneret roadmap

What's next, in order. Voxel Valley (Zeus's game, kept on his Mac) is the flagship: big features are proven there
first, then become engine plugins or standard features — the way Fortnite drives Unreal.

## Up next

1. **Trains** (Voxel Valley) — first version done: track (one 1 m section at a time, or rows and curves with R/C),
   bogeys, train controls, assemble, drive, brake, take apart. Still to do: carriages, stations, switches, walking on a
   moving train, saving trains with the world.
2. **Loom → Send to game** — a button in Loom that puts what you modelled straight into the open game: voxel models as
   blocks (name, hardness, what it drops) that show up in the creative bag; props (lanterns, barrels, signs) as
   placeable items; bigger builds (dungeon rooms, a train front) as blueprints.
3. **UI styling** — a style on every UI node (colours, borders, rounded corners, fonts, shadows) set in the Inspector or
   from Silk; themes that style the whole game at once; for web developers, real `.css` files (each node gets a CSS
   class) and a raw HTML node.
4. **The block library** (Voxel Valley) — textured ground (grass blades, stone speckles and cracks, wood grain, colour
   changes from voxel to voxel) and lots of mineable, craftable and decorative blocks, mostly made in Loom.
5. **Particle editor** — design effects (smoke, fire, footprints, sparks, dust) and see them live, saved as reusable
   effect files any game can use, built on the engine's particles and fitting Silk and the voxel world.

## Later

- Dungeons: medieval and fantasy dungeons to explore, with mini bosses; rooms as blueprints stitched together so each
  dungeon is different.
- Redstone-like in-world logic (not dust).
- Loom 3 (subdivision, booleans, sculpting) and Loom 4 (bones and animation).
- Different voxel sizes when placing.
- Optional open-source integrations as plugins (Yuka, Recast, postprocessing, troika, Ink/Yarn, jsfxr, LDtk, …).
- The desktop app (Tauri).
