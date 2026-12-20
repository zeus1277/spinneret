# Level objects: coins, doors, platforms

## How do I make coins the player can collect?
<!-- keywords: pickup, collectible, gem, item, collect coin -->
A coin is an **Area2D** with a sprite and a CollisionShape2D:

```ts
import { Area2D, Node } from "@engine/runtime";

export default class Coin extends Area2D {
  _ready() {
    this.bodyEntered.connect((body) => {
      if (body.name !== "Player") return;
      this.getNode<Node & { addCoin(): void }>("../../HUD")?.addCoin();
      this.queueFree();
    });
  }
}
```

Save one coin as a scene (📦) and drag in copies. Pixel Hop's coins also play a sound and burst into sparkles.

## How do I count the coins and show the total?
<!-- keywords: score counter, coins collected, how many left -->
Keep the count on the HUD, or in an autoload if it should last between levels:

```ts
import { Panel, Label } from "@engine/runtime";

export default class Hud extends Panel {
  coins = 0;
  total = 0;

  _ready() {
    this.total = this.getNode("../Coins")?.children.length ?? 0;
    this.refresh();
  }

  addCoin() {
    this.coins++;
    this.refresh();
  }

  refresh() {
    const label = this.getNode<Label>("Score");
    if (label) label.text = `Coins: ${this.coins} / ${this.total}`;
  }
}
```

## How do I make a key that opens a door?
<!-- keywords: locked door, key item, unlock, inventory -->
- The **key** is an Area2D that sets a flag in an autoload and frees itself: `Game.autoload<Global>("Global")!.hasKey = true;`.
- The **door** is a **StaticBody2D** (so it blocks the way) with an **Area2D** child slightly bigger than it:

```ts
import { Area2D, Game, Node } from "@engine/runtime";

export default class DoorSensor extends Area2D {
  _ready() {
    this.bodyEntered.connect((body) => {
      const global = Game.autoload<Node & { hasKey: boolean }>("Global");
      if (body.name === "Player" && global?.hasKey) this.parent?.queueFree(); // the door's StaticBody2D
    });
  }
}
```

## How do I make a checkpoint?
<!-- keywords: save point, respawn point, flag -->
An Area2D that remembers where the player should come back to:

```ts
import { Area2D, Game, Node } from "@engine/runtime";

export default class Checkpoint extends Area2D {
  _ready() {
    this.bodyEntered.connect((body) => {
      if (body.name !== "Player") return;
      const g = Game.autoload<Node & { respawn: { x: number; y: number } }>("Global");
      if (g) g.respawn = { x: this.globalPosition.x, y: this.globalPosition.y };
    });
  }
}
```

When the player dies, move them to `respawn`, or reload the scene and place them there in the player's `_ready`.

## How do I make a moving platform?
<!-- keywords: elevator, lift, sliding platform, moving floor, ride platform, carry player -->
Use a **StaticBody2D** (with its CollisionShape2D and a sprite) and move it. Its collision follows, and **characters standing on it ride along** automatically. The easiest way is an **AnimationPlayer** that animates its **position** back and forth (looping, ease in-out). Or use a script:

```ts
import { StaticBody2D } from "@engine/runtime";

export default class Mover extends StaticBody2D {
  distance = 64;
  speed = 1;
  private t = 0;
  private startX = 0;

  _ready() {
    this.startX = this.position.x;
  }

  _physicsProcess(delta: number) {
    this.t += delta * this.speed;
    this.position.x = this.startX + Math.sin(this.t) * this.distance;
  }
}
```

Tick **One Way** on its CollisionShape2D to make it a jump-through moving platform.

## How do I make one-way platforms you can jump up through?
<!-- keywords: jump through, pass through, semisolid, cloud platform, one way -->
- **Single platforms:** tick **One Way** on the platform's **CollisionShape2D**. Players (and rigid bodies) pass through from below and land on top.
- **Tiles:** in the TileSet editor, select the tile and tick **One-way**; it gets a blue line along its top.

## How do I drop down through a one-way platform?
<!-- keywords: drop through, fall through, down jump, go down -->
```ts
if (Input.isActionPressed("move_back") && Input.isActionJustPressed("jump") && this.isOnFloor()) {
  this.dropThrough(); // falls through one-way platforms for a quarter second
} else if (Input.isActionJustPressed("jump") && this.isOnFloor()) {
  this.velocity.y = this.jumpVelocity;
}
```

## How do I make blocks the player can break?
<!-- keywords: destroy tile, breakable, smash, dig, mine -->
With a [TileMapLayer](help:ref-TileMapLayer), remove the tile above the player's head when they bump it:

```ts
// in the player, after moveAndSlide
if (this.isOnCeiling()) {
  const level = this.getNode<TileMapLayer>("../Level");
  if (level) {
    const cell = level.globalToMap({ x: this.globalPosition.x, y: this.globalPosition.y - 12 });
    level.eraseCell(cell.x, cell.y);
  }
}
```

The collision updates by itself.

## How do I make a teleporter?
<!-- keywords: portal, warp, pipe -->
```ts
import { Area2D, Node2D } from "@engine/runtime";

export default class Teleporter extends Area2D {
  _ready() {
    this.bodyEntered.connect((body) => {
      const exit = this.getNode<Node2D>("../Exit");
      if (body.name === "Player" && exit) (body as Node2D).globalPosition = exit.globalPosition;
    });
  }
}
```

## How do I trigger something when the player walks into an area?
<!-- keywords: trigger zone, cutscene trigger, enter area, detect player -->
Any **Area2D** with a CollisionShape2D will do:

```ts
_ready() {
  this.bodyEntered.connect((body) => {
    if (body.name === "Player") console.log("Player entered", this.name);
  });
  this.bodyExited.connect((body) => {
    if (body.name === "Player") console.log("Player left", this.name);
  });
}
```

## How do I make crates the player can push?
<!-- keywords: push box, physics object, sokoban -->
Make the crate a **RigidBody2D** with a CollisionShape2D and **Lock Rotation** on. A CharacterBody2D walking into it pushes it. Make it lighter (**Mass**) to push it more easily.

## How do I add a background that scrolls slower (parallax)?
<!-- keywords: parallax, background layers, depth, scrolling background, endless background, repeat -->
1. Add a **Parallax2D** near the top of the scene (above the level, so it's drawn behind).
2. Put your background **Sprite2D**s inside it.
3. Set **Scroll Scale**: `[0.5, 1]` moves at half speed sideways, so it looks far away. Make more layers for more depth: sky `[0.1, 0]`, hills `[0.3, 1]`, trees `[0.7, 1]`.
4. For a background that never ends, set **Repeat Size** to the picture's width (e.g. `[320, 0]`). The engine draws as many copies as it needs.

Press **Play** to see it: in the editor the layers stay where you put them.

## How do I make clouds drift by themselves?
<!-- keywords: autoscroll, moving clouds, scrolling shooter, conveyor background -->
Give a **Parallax2D** an **Autoscroll**, e.g. `[-20, 0]` (20 px per second to the left), and a **Repeat Size** so it never runs out.

## How do I draw the level from tiles?
<!-- keywords: level design, paint level, tile map -->
See the [Tilemaps guide](help:guide-tilemaps): make a tileset with 🧱＋, drag it into the 2D view, and paint with **D**, **R** and **B**.

## How do I make a dark level with lights (night, caves)?
<!-- keywords: lighting, dark, night, cave, dungeon, light, torch, lantern, ambient, shadows -->
1. Add a **CanvasModulate** to the scene and set **Color** to something dark, e.g. `#202038`.
2. Add a **PointLight2D** inside the **Player** (so it follows them). Set **Range** to `110` and **Color** to a warm `#ffe0b0`.
3. Add more **PointLight2D**s for torches.
4. Select your **TileMapLayer** and tick **Cast Shadows**, so walls block the light.

See the [Lighting guide](help:guide-lighting).

## How do I make a torch flicker?
<!-- keywords: flicker, flame, candle, fire light, pulsing light -->
Attach a script to the **PointLight2D**:

```ts
import { PointLight2D } from "@engine/runtime";

export default class Torch extends PointLight2D {
  time = 0;
  _process(delta: number) {
    this.time += delta;
    this.energy = 1.1 + Math.sin(this.time * 13) * 0.05 + Math.random() * 0.1;
  }
}
```

## How do I make an object block light?
<!-- keywords: occluder, shadow, block light, cast shadow, wall shadow -->
Add a **LightOccluder2D** inside it and give it a box or circle shape (it's drawn purple in the editor). For tile walls, tick **Cast Shadows** on the TileMapLayer instead.

## How do I make a pickup glow in the dark?
<!-- keywords: glow, glowing, emissive, light up, bright coin -->
Put a small **PointLight2D** inside it: **Range** `24`, **Shadows** off, a colour to match. It moves with the pickup and disappears when it's freed.

## How do I make an isometric map?
<!-- keywords: isometric, iso, diamond tiles, 2.5d, top down angled, isometric tilemap, isometric game -->
1. Make a tileset whose tiles are drawn as diamonds (and blocks, trees or walls that rise above them). Images 32 pixels wide work well.
2. Add a **TileMapLayer**, set **Tile Set**, **Shape** `isometric` and **Cell Size** `[32, 16]`.
3. Paint as usual: the grid, brush and collision follow the diamonds.

To put something on a cell from code:

```ts
import { Node2D, TileMapLayer } from "@engine/runtime";

export default class Spawner extends Node2D {
  _ready() {
    const ground = this.getNode<TileMapLayer>("../Ground")!;
    const p = ground.mapToGlobal({ x: 3, y: 5 });
    this.globalPosition = p;
  }
}
```

## How do I make the player walk behind walls and trees (depth sorting)?
<!-- keywords: y sort, depth, behind, in front, draw order, sorting, isometric sorting, overlap -->
Put the tilemap with walls/trees and the characters under the same **Node2D**, and tick **Y Sort** on it. Things lower on the screen draw in front. Tilemaps are split into rows for this, so a wall in front of the player covers them and one behind doesn't. Sprites sort by their position, so put a character's position at their feet.

## How do I make cliffs and high ground?
<!-- keywords: cliff, height, elevation, plateau, hill, raised ground, levels, high ground, layers -->
Use one TileMapLayer per height, all under a **Y Sort** Node2D:

1. **Ground**: your normal floor.
2. **Cliff**: the raised part, with **Elevation** `16` (one block), **Block Below** on and **Collision Layer** `1`, so from the ground it's a wall.
3. On the same Cliff layer, set **Edge Layer** to `2`: an invisible wall on layer 2 around its edge.

The player starts with **Collision Mask** `1` (bumps into cliffs). Up on the cliff they use mask `2` (bumps into its edge) and **Elevation** `16`. Stairs switch between the two: see the next recipe.

## How do I make stairs or a ramp up a cliff?
<!-- keywords: stairs, ramp, climb, go up, change level, steps, ladder -->
Put an **Area2D** over the stairs cell (next to the cliff, not part of the cliff layer) with this script. While you're on the stairs nothing blocks you; when you step off, you're up or down depending on where you are:

```ts
import { Area2D, CharacterBody2D, TileMapLayer } from "@engine/runtime";

export default class Stairs extends Area2D {
  height = 16;

  _ready() {
    const cliff = this.getNode<TileMapLayer>("../Cliff")!;
    this.bodyEntered.connect((body) => {
      if (!(body instanceof CharacterBody2D)) return;
      body.collisionMask = 0; // free to walk on or off the stairs
      body.elevation = this.height / 2; // halfway up
    });
    this.bodyExited.connect((body) => {
      if (!(body instanceof CharacterBody2D)) return;
      const c = cliff.globalToMap(body.globalPosition);
      const up = cliff.getCell(c.x, c.y) >= 0;
      body.elevation = up ? this.height : 0;
      body.collisionMask = up ? 2 : 1; // up: the cliff's edge; down: the cliff itself
    });
  }
}
```

The **Iso Camp** example has a working cliff with stairs.

## How do I make a bridge the player can walk under?
<!-- keywords: bridge, overpass, walk under, layered, above player -->
Make the bridge its own TileMapLayer under the **Y Sort** Node2D with **Elevation** `16`. Leave its tiles not solid. A player on the ground (elevation 0) walking under it is drawn first, and the bridge on top; a player on the bridge (elevation 16) draws on top of it.

## How do I let the player build walls and chests on the grid?
<!-- keywords: build, building, place, placement, grid, snap, ghost, preview, construct, base building, survival -->
1. Add a **BuildGhost** under your Y Sort node. Set **Map** to your ground layer (e.g. `../Ground`) and **Texture** to the thing's image (with the same **Offset** you'll give the real thing).
2. Make an input action `build` (left click) and attach this script to the ghost. It places a wall tile, or a chest scene:

```ts
import { BuildGhost, Input, TileMapLayer, Node2D, Game } from "@engine/runtime";

export default class Builder extends BuildGhost {
  mode: "wall" | "chest" = "wall";

  _ready() {
    // Only build near the player (your own rule).
    this.canPlace = (cell) => {
      const player = this.getNode<Node2D>("../Player");
      const at = this.targetMap()!.mapToGlobal(cell);
      return player != null && Math.hypot(at.x - player.globalPosition.x, at.y - player.globalPosition.y) < 80;
    };
  }

  async _process() {
    if (!Input.isActionJustPressed("build") || !this.valid || !this.cell) return;
    const cell = this.cell;
    if (this.mode === "wall") {
      this.getNode<TileMapLayer>("../Walls")!.setCell(cell.x, cell.y, 2); // a solid wall tile
    } else {
      const chest = (await Game.instantiate("scenes/chest.scene.json")) as Node2D;
      chest.globalPosition = this.targetMap()!.mapToGlobal(cell);
      this.parent!.addChild(chest);
      this.targetMap()!.occupy(cell.x, cell.y, chest); // nothing else can be built here
    }
  }
}
```

A wall tile is solid, so the ghost turns red on it by itself if the walls are on the same map; on a separate Walls layer, add `&& walls.getCell(cell.x, cell.y) < 0` to `canPlace`.

## How do I remove something I built?
<!-- keywords: remove, demolish, destroy building, pick up, deconstruct, break -->
Find what's on the cell and free it (its cell is freed with it):

```ts
const ground = this.getNode<TileMapLayer>("../Ground")!;
const cell = ground.globalToMap(Input.mouseWorldPosition);
ground.occupant(cell.x, cell.y)?.queueFree();
this.getNode<TileMapLayer>("../Walls")!.eraseCell(cell.x, cell.y);
```

## How do I put a character's feet on its position?
<!-- keywords: offset, feet, sprite origin, pivot, anchor point, sort by feet -->
Set the sprite's **Offset** to lift the picture, e.g. `[0, -16]` for a 32-tall character with its feet at the bottom. Its position (and so Y Sort and collisions) is then at the feet.
