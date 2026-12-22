# Spinneret roadmap

What's next, in order. Voxel Valley (Zeus's game, kept on his Mac) is the flagship: big features are proven there
first, then become engine plugins or standard features — the way Fortnite drives Unreal.

## Up next

1. **Trains** (Voxel Valley) — done: track (1 m sections, rows and curves), bogeys, an engine (with train controls) and
   carriages, assemble / drive / brake / take apart, switches, stations that trains roll into, a station board listing
   every train (engine, carriages, where it is) with Recall, and saving the game (K, and every minute).
   Next for trains: walking around on a moving train.
2. **Loom → Send to game** — done: a voxel model becomes one of the game's own blocks (1 m, with an item, mined whole
   with the tool you choose) or a blueprint (any size), written into the game's blocks.json and loaded by Voxel World.
   Still to do: props (lanterns, barrels, signs as full-detail models) placed as items.
3. **UI styling** — a style on every UI node (colours, borders, rounded corners, fonts, shadows) set in the Inspector or
   from Silk; themes that style the whole game at once; for web developers, real `.css` files (each node gets a CSS
   class) and a raw HTML node.
4. **The block library** (Voxel Valley) — textured ground (grass blades, stone speckles and cracks, wood grain, colour
   changes from voxel to voxel) and lots of mineable, craftable and decorative blocks, mostly made in Loom.
5. **Particle editor** — design effects (smoke, fire, footprints, sparks, dust) and see them live, saved as reusable
   effect files any game can use, built on the engine's particles and fitting Silk and the voxel world.

## Later

- Train schedules: trains that run by themselves between stations on a timetable.
- Cargo carriages: carriage storage that loads and unloads at stations, hooked up to factories (a wood farm that keeps
  chopping fills a train).
- Townsfolk: AI townsfolk who live in towns, do jobs, and ride trains as passengers.
- Dungeons: medieval and fantasy dungeons to explore, with mini bosses; rooms as blueprints stitched together so each
  dungeon is different.
- Redstone-like in-world logic (not dust).
- Loom 3 (subdivision, booleans, sculpting) and Loom 4 (bones and animation).
- Different voxel sizes when placing.
- Optional open-source integrations as plugins (Yuka, Recast, postprocessing, troika, Ink/Yarn, jsfxr, LDtk, …).
- The desktop app (Tauri).
