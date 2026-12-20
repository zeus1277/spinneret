# Milestone 12 — Isometric 2D

Zeus is making an isometric 2D survival game ("a 2D Minecraft, except not Minecraft", inspired by IsoCore) in this engine. He agreed to four pieces: isometric tilemaps, height, grid building with a ghost preview, and pathfinding. Survival systems (inventory, crafting, day/night, stats, chunked worlds) are the next milestone, not this one. Help is updated with every change (CLAUDE.md); no new npm packages.

## Decisions (my calls; Zeus handed me the how)
- **Where the grid shape lives:** on the TileMapLayer (`shape: "square" | "isometric"`, `cellSize`), not the TileSet. The same tiles image can then feed square and iso maps, and an iso block image can be taller than its diamond (a 32×32 cube on a 32×16 diamond).
- **Iso layout:** diamond-down. Cell (x, y) centre = ((x − y)·w/2, (x + y)·h/2). A tile image is drawn with its bottom on the diamond's bottom point, centred across, so tall blocks rise upward.
- **Collision:** one diamond (convex polygon) per solid cell.
- **Depth sorting:** in iso every anti-diagonal (x + y constant) has one screen y. When a TileMapLayer's parent has **Y Sort** on, the layer splits into one draw per anti-diagonal and these interleave with the parent's other children by y. Ties: the tile row first, then the sprite standing on it.
- **Height:** `elevation` in pixels, on Node2D (saved only when not 0) and on TileMapLayer. It raises what's drawn without moving the physics position. Sorting uses ground y first, then elevation, so a bridge over the player draws on top while a cliff behind them doesn't. Changing level is a script recipe (stairs Area2D sets the player's elevation and collision mask); TileMapLayer gets `blockBelow` (every painted cell is solid, for a raised plateau seen from below) and `edgeLayer` (layers that get an invisible wall around the painted area, so you can't walk off a plateau).
- **Grid building:** a **BuildGhost** node (a Sprite2D) that snaps to the cell under the mouse on a chosen TileMapLayer, tints green or red, and reports `cell` and `valid`. TileMapLayer gets cell occupancy (`occupy`, `vacate`, `occupant`, `isCellFree`) so placed things block building and pathfinding.
- **Pathfinding:** AStarGrid2D.fromTileMap understands iso maps, blockBelow, and occupied cells; its world ↔ cell conversion goes through the layer.

## Non-goals
Iso terrain auto-tile rules beyond the existing 4-neighbour masks (they still work in cell space); staggered/hex grids; real 3D height physics.
