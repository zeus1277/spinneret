# Tilemaps

## Make a tileset

Select your tiles image in FileSystem and click **🧱＋**, then enter the tile size (e.g. `16x16`). In the tileset tab:

- **Double-click** a tile (or tick **Solid**) to make it collide. Tick **One-way** for jump-through platforms.
- **Terrains**: **＋** adds one (Grass, Stone…). If your sheet uses the standard 4×4 layout, select its top-left tile and click **Fill from 4×4 block**. Otherwise tick **in Grass** for each tile and choose which sides (N E S W) connect.
- **Save** (Cmd/Ctrl+S).

## Paint

Drag the `.tileset.json` into the 2D view, or add a [TileMapLayer](help:ref-TileMapLayer). With it selected, a dock shows the palette and tools:

- **D** paint, **R** rectangle, **B** bucket fill, **E** erase (or Shift+right-click), **I** pick, **Esc** select.
- Pick a **terrain** to paint ground whose edges and corners sort themselves out.
- Each stroke is one undo.

Use several layers: background, solid level and decoration on top.

## From a script

```ts
const level = this.getNode<TileMapLayer>("../Level")!;
const cell = level.globalToMap(this.globalPosition);
if (level.isSolid(cell.x, cell.y + 1)) level.eraseCell(cell.x, cell.y + 1);
level.setTerrain(4, 9, 0);
```

Solid tiles become collision automatically, and neighbouring tiles merge into a few big boxes so the game stays fast.

## Pathfinding on a tilemap
`AStarGrid2D.fromTileMap(layer)` turns the layer's solid tiles into walls for grid pathfinding: `grid.findPath(from, to)` gives the way around them ([AStarGrid2D](help:ref-AStarGrid2D)).

## Isometric maps
Select the TileMapLayer and set **Shape** to `isometric` and **Cell Size** to your diamond, e.g. `[32, 16]`. Cells become diamonds: cell (x, y) sits at `((x − y) × 16, (x + y) × 8)` for a 32×16 diamond.

- Tiles can be taller than the diamond. A 32×32 image on a 32×16 cell is a block: its bottom sits on the diamond's bottom point and the rest rises up.
- Painting, the grid, collision (one diamond per solid tile) and light shadows all follow the diamonds.
- Use `globalToMap` / `mapToGlobal` to go between world positions and cells: they work for both shapes.

## Depth and height
- **Behind walls and trees:** put the tilemap and the characters under one Node2D with **Y Sort** on. The map is then drawn row by row (each diamond row on iso maps), mixed in with the characters by how far down the screen they stand.
- **Elevation** raises a picture without moving its collisions. Give a cliff-top layer an **Elevation** of one block (16 for 32×32 blocks on 32×16 diamonds), and the player too while they're up there.
- **Block Below** makes every painted cell of a layer solid, so from the ground you can't walk into a plateau.
- **Edge Layer** puts invisible walls around the outside of a layer's painted area, on its own collision layer, so you can't walk off the plateau once you're up there.
- Climbing up or down (stairs, ramps) is a small script: see [World recipes](help:howto-world).

The **Iso Camp** example (in the examples folder) puts all of this together: an isometric map, a cliff with stairs, building walls with a BuildGhost, and sheep that path around what you build.
