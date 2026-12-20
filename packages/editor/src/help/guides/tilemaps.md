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
