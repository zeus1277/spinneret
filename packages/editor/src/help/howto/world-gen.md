# Generating worlds

## How do I make a random world that's the same every time for a seed?
<!-- keywords: seed, random world, procedural, generate, same world, rng, minecraft seed -->
Use a seed. The same seed always gives the same random numbers, so the same world. Save the seed, and you can make that world again.

```ts
import { Node2D, Rng } from "@engine/runtime";

export default class World extends Node2D {
  seed = "island 1";

  _ready() {
    const rng = new Rng(this.seed);
    const trees = rng.int(5, 10); // the same count every time for this seed
    console.log("this world has", trees, "trees");
  }
}
```

## How do I generate terrain with noise?
<!-- keywords: noise, perlin, terrain, heightmap, island, biome, procedural map, noise map -->
`noiseMap` gives a grid of smooth values from 0 to 1. Pick a tile for each range of values: low is water, then sand, grass and hills. `scale` sets how big the features are.

```ts
import { Node2D, TileMapLayer, noiseMap } from "@engine/runtime";

export default class Terrain extends Node2D {
  seed = 7;

  _ready() {
    const ground = this.getNode<TileMapLayer>("Ground")!;
    const map = noiseMap(48, 32, { seed: this.seed, scale: 12, octaves: 4 });
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 48; x++) {
        const h = map[y][x];
        const tile = h < 0.35 ? 0 : h < 0.42 ? 1 : h < 0.7 ? 2 : 3; // water, sand, grass, hills
        ground.setCell(x, y, tile);
      }
    }
  }
}
```

For an island, make the edges lower: subtract the distance from the middle before choosing the tile.

```ts
const dx = x / 48 - 0.5, dy = y / 32 - 0.5;
const h = map[y][x] - Math.hypot(dx, dy) * 0.9;
```

## How do I generate a level from a small example (wave function collapse)?
<!-- keywords: wave function collapse, wfc, generate level, tile rules, dungeon generator, from example, procedural tiles -->
Paint a small sample of how your tiles fit together in a hidden TileMapLayer, say 8 × 8 cells. Wave function collapse learns which tiles may sit next to which, then fills a much bigger area that follows the same rules.

```ts
import { Node2D, TileMapLayer, solveWfc, wfcRulesFromExample } from "@engine/runtime";

export default class Level extends Node2D {
  seed = 1;

  _ready() {
    const sample = this.getNode<TileMapLayer>("Sample")!;
    sample.visible = false;
    const rules = wfcRulesFromExample(sample.readGrid(0, 0, 8, 8));
    const map = solveWfc({ width: 40, height: 30, rules, seed: this.seed });
    if (map) this.getNode<TileMapLayer>("Ground")!.paintGrid(map);
    else console.log("No level fits those rules. Try a bigger sample or another seed.");
  }
}
```

To keep a spot fixed, like the entrance, pass `fixed: [{ x: 0, y: 15, tile: 4 }]`. If it returns nothing, the rules leave no way to fill the area. A bigger, more varied sample helps.

## How do I make tiles that join up, like roads or rivers?
<!-- keywords: sockets, edges, roads, rivers, connecting tiles, wfc edges -->
Give each tile a label on each edge. Neighbours must have matching labels where they touch, so a road edge always meets a road edge.

```ts
import { Node2D, TileMapLayer, solveWfc, wfcRulesFromSockets } from "@engine/runtime";

export default class Roads extends Node2D {
  _ready() {
    const rules = wfcRulesFromSockets([
      { id: 0, up: "grass", right: "grass", down: "grass", left: "grass", weight: 6 },
      { id: 1, up: "grass", right: "road", down: "grass", left: "road" },
      { id: 2, up: "road", right: "grass", down: "road", left: "grass" },
      { id: 3, up: "road", right: "road", down: "road", left: "road" }, // a crossing
    ]);
    const map = solveWfc({ width: 30, height: 20, rules, seed: 3 });
    if (map) this.getNode<TileMapLayer>("Ground")!.paintGrid(map);
  }
}
```
