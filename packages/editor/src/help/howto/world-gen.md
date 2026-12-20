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
