# Health, damage & enemies

## How do I give the player health?
<!-- keywords: hp, lives, hearts, hit points -->
```ts
import { CharacterBody2D, Signal, Game } from "@engine/runtime";

export default class Player extends CharacterBody2D {
  health = 3;
  readonly healthChanged = new Signal<[number]>();

  hurt(amount = 1) {
    this.health -= amount;
    this.healthChanged.emit(this.health);
    if (this.health <= 0) void Game.changeScene("scenes/gameover.scene.json");
  }
}
```

Show it on screen with a [health bar](help:howto-ui).

## How do I damage the player when they touch an enemy or spikes?
<!-- keywords: hazard, spikes, lava, hurt zone, enemy touch, collision damage -->
Give the enemy or spikes an **Area2D** (with a CollisionShape2D) and this script:

```ts
import { Area2D, Node } from "@engine/runtime";

export default class Hurts extends Area2D {
  damage = 1;

  _ready() {
    this.bodyEntered.connect((body) => (body as Node & { hurt?(n: number): void }).hurt?.(this.damage));
  }
}
```

## How do I make the player flash and be invincible after a hit?
<!-- keywords: i-frames, invulnerable, blink, damage flash, red flash -->
```ts
private invincible = 0;

hurt(amount = 1) {
  if (this.invincible > 0) return;
  this.health -= amount;
  this.invincible = 1; // second
}

_process(delta: number) {
  const sprite = this.getNode<AnimatedSprite2D>("Sprite");
  if (this.invincible > 0) {
    this.invincible -= delta;
    if (sprite) sprite.visible = Math.floor(this.invincible * 20) % 2 === 0; // blink
  } else if (sprite) sprite.visible = true;
}
```

For a red flash instead, set `sprite.modulate = "#ff6666"` and back to `"#ffffff"` after a moment.

## How do I knock the player back when hit?
<!-- keywords: knockback, push back, bounce off -->
In `hurt()`, push the player away from the danger, then let normal movement take over:

```ts
private knockback = 0;

hurt(amount: number, fromX: number) {
  this.velocity = { x: Math.sign(this.position.x - fromX) * 200, y: -150 };
  this.knockback = 0.2; // skip the input-driven velocity for 0.2 s
}

_physicsProcess(delta: number) {
  // only steer when not being knocked back
  this.knockback -= delta;
  if (this.knockback <= 0) this.velocity.x = Input.getAxis("move_left", "move_right") * this.speed;
  this.moveAndSlide(delta);
}
```

## How do I make an enemy walk back and forth?
<!-- keywords: patrol, goomba, walking enemy, turn around at walls -->
```ts
import { CharacterBody2D } from "@engine/runtime";

export default class Patrol extends CharacterBody2D {
  speed = 40;
  dir = 1;

  _physicsProcess(delta: number) {
    this.velocity.y += 720 * delta;
    this.velocity.x = this.speed * this.dir;
    this.moveAndSlide(delta);
    if (this.isOnWall()) this.dir *= -1;
  }
}
```

## How do I make an enemy chase the player?
<!-- keywords: follow player, ai, hunt, seek -->
```ts
import { CharacterBody2D, Node2D } from "@engine/runtime";

export default class Chaser extends CharacterBody2D {
  speed = 50;
  sight = 150; // pixels

  _physicsProcess(delta: number) {
    const player = this.getNode<Node2D>("../Player");
    if (!player) return;
    const dx = player.globalPosition.x - this.globalPosition.x;
    const dy = player.globalPosition.y - this.globalPosition.y;
    const dist = Math.hypot(dx, dy);
    this.velocity = dist < this.sight && dist > 1 ? { x: (dx / dist) * this.speed, y: (dy / dist) * this.speed } : { x: 0, y: 0 };
    this.moveAndSlide(delta);
  }
}
```

That's for top-down games. In a platformer, only chase on x and keep gravity. It walks straight at the player, so walls stop it: see the next recipe.

## How do I make an enemy find its way around walls (pathfinding)?
<!-- keywords: pathfinding, a star, astar, navigation, maze, route, walk around obstacles, top down ai -->
Build an **AStarGrid2D** from the level's tilemap once, then ask it for a path now and then and walk along it:

```ts
import { CharacterBody2D, Node2D, TileMapLayer, AStarGrid2D } from "@engine/runtime";

export default class Hunter extends CharacterBody2D {
  speed = 60;
  grid: AStarGrid2D | null = null;
  path: { x: number; y: number }[] = [];
  rethink = 0;

  _ready() {
    this.grid = AStarGrid2D.fromTileMap(this.getNode<TileMapLayer>("../Level")!);
    this.grid.diagonal = true;
  }

  _physicsProcess(delta: number) {
    const player = this.getNode<Node2D>("../Player");
    if (!player || !this.grid) return;
    this.rethink -= delta;
    if (this.rethink <= 0) {
      this.rethink = 0.5; // a new path twice a second is plenty
      this.path = this.grid.findPath(this.globalPosition, player.globalPosition).slice(1);
    }
    const next = this.path[0];
    if (!next) {
      this.velocity = { x: 0, y: 0 };
    } else {
      const dx = next.x - this.globalPosition.x;
      const dy = next.y - this.globalPosition.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 2) this.path.shift();
      this.velocity = { x: (dx / dist) * this.speed, y: (dy / dist) * this.speed };
    }
    this.moveAndSlide(delta);
  }
}
```

Keep the enemy's collision shape smaller than a tile so it fits through gaps. Walls added at runtime: `grid.setSolid(x, y)`, or paint them on a layer passed as `blockers` (see the next recipe).

## How do I make animals wander and walk around things on an isometric map?
<!-- keywords: wander, roam, animal ai, npc walk, isometric pathfinding, iso navigation, cow, mob -->
Build the grid from the ground layer with the walls as blockers. Walls and chests built later are avoided automatically:

```ts
import { CharacterBody2D, TileMapLayer, AStarGrid2D } from "@engine/runtime";

export default class Animal extends CharacterBody2D {
  speed = 30;
  grid: AStarGrid2D | null = null;
  path: { x: number; y: number }[] = [];
  rest = 0;

  _ready() {
    const ground = this.getNode<TileMapLayer>("../Ground")!;
    this.grid = AStarGrid2D.fromTileMap(ground, { needsGround: true, blockers: [this.getNode<TileMapLayer>("../Walls")!] });
  }

  _physicsProcess(delta: number) {
    if (!this.grid) return;
    if (!this.path.length) this.rest -= delta;
    if (!this.path.length && this.rest <= 0) {
      // Pick a spot a few cells away and walk there.
      const here = this.grid.cellAt(this.globalPosition);
      const goal = { x: here.x + Math.round(Math.random() * 8 - 4), y: here.y + Math.round(Math.random() * 8 - 4) };
      this.path = this.grid.findCellPath(here, goal, { allowPartial: true }).slice(1).map((c) => this.grid!.cellCenter(c));
      this.rest = 1 + Math.random() * 2;
    }
    const next = this.path[0];
    if (!next) {
      this.velocity = { x: 0, y: 0 };
    } else {
      const dx = next.x - this.globalPosition.x;
      const dy = next.y - this.globalPosition.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 2) this.path.shift();
      this.velocity = { x: (dx / dist) * this.speed, y: (dy / dist) * this.speed };
    }
    this.moveAndSlide(delta);
  }
}
```

## How do I stomp enemies by jumping on them?
<!-- keywords: jump on head, mario stomp, bounce on enemy -->
Put a small **Area2D** on top of the enemy (its "head"):

```ts
_ready() {
  this.bodyEntered.connect((body) => {
    if (body.name !== "Player") return;
    (body as CharacterBody2D).velocity.y = -200; // bounce
    this.parent?.queueFree(); // the enemy this head belongs to
  });
}
```

## How do I shoot bullets?
<!-- keywords: projectile, fire, gun, shoot, bullet -->
1. Make `scenes/bullet.scene.json`: an **Area2D** with a sprite and a CollisionShape2D, and this script:

```ts
import { Area2D, Node } from "@engine/runtime";

export default class Bullet extends Area2D {
  speed = 300;
  dir = 1;
  life = 2;

  _ready() {
    this.bodyEntered.connect((body) => {
      (body as Node & { hurt?(n: number): void }).hurt?.(1);
      this.queueFree();
    });
  }

  _process(delta: number) {
    this.position.x += this.speed * this.dir * delta;
    this.life -= delta;
    if (this.life <= 0) this.queueFree();
  }
}
```

2. Fire it from the player:

```ts
_process() {
  if (Input.isActionJustPressed("shoot")) void this.fire();
}

async fire() {
  const b = (await Game.instantiate("scenes/bullet.scene.json")) as Bullet;
  const { x, y } = this.globalPosition;
  b.position.set(x + 10 * this.facing, y);
  b.dir = this.facing;
  Game.currentScene?.addChild(b);
}
```

## How do I limit how fast the player can shoot?
<!-- keywords: fire rate, cooldown, rate of fire -->
```ts
private cooldown = 0;

_process(delta: number) {
  this.cooldown -= delta;
  if (Input.isActionPressed("shoot") && this.cooldown <= 0) {
    void this.fire();
    this.cooldown = 0.25; // 4 shots a second
  }
}
```

## How do I spawn enemies over time?
<!-- keywords: waves, spawner, spawn point, endless enemies -->
The easiest way is a repeating **Timer** child (Wait Time 3, Autostart on) whose `timeout` spawns one. Or count it in code:

```ts
import { Node2D, Game } from "@engine/runtime";

export default class Spawner extends Node2D {
  interval = 3; // seconds
  private t = 0;

  _process(delta: number) {
    this.t += delta;
    if (this.t < this.interval) return;
    this.t = 0;
    void this.spawn();
  }

  async spawn() {
    const e = (await Game.instantiate("scenes/enemy.scene.json")) as Node2D;
    const { x, y } = this.globalPosition;
    e.position.set(x, y);
    Game.currentScene?.addChild(e);
  }
}
```

## How do I show an explosion or sparks when something is hit?
<!-- keywords: hit effect, death effect, particles on hit, burst -->
Make a one-shot **Particles2D** scene that frees itself ([Particles guide](help:guide-particles)), then spawn it at the spot:

```ts
const fx = (await Game.instantiate("scenes/sparkle.scene.json")) as Node2D;
const { x, y } = this.globalPosition;
fx.position.set(x, y);
Game.currentScene?.addChild(fx);
```

## How do I find the distance between two nodes?
<!-- keywords: how far, range, close to, near -->
```ts
const a = this.globalPosition, b = other.globalPosition;
const distance = Math.hypot(b.x - a.x, b.y - a.y);
```

## How do I do something to every enemy at once?
<!-- keywords: groups, all enemies, find all, every coin, clear screen, smart bomb -->
Put each enemy in a group: type `enemies` in its **Groups** field (in the Inspector), or call `this.addToGroup("enemies")` in its script. Then:

```ts
for (const enemy of Game.getNodesInGroup("enemies")) enemy.queueFree();
```

Groups work for anything: `coins`, `doors`, `hazards`. To check which group something belongs to, use `body.isInGroup("enemies")`.

## How do I find a node by name without knowing its path?
<!-- keywords: find node, search tree, findchild, get node anywhere -->
`this.findChild("Sprite")` searches everything below this node. To search the whole running game, use `Game.currentScene?.findChild("Boss")`.

## How do I stop enemies from bumping into each other?
<!-- keywords: collision layers, masks, ignore collisions, pass through each other -->
Use **collision layers**. Put enemies on layer 2 (**Collision Layer**: only 2) and give them a **Collision Mask** of just 1 (the world). The player stays on layer 1 with mask 1 and 2. Now enemies hit the world and the player, but not each other. Two things touch when each one's mask includes the other's layer.

## How do I check if the enemy can see the player?
<!-- keywords: line of sight, vision, raycast, visible, wall in the way -->
```ts
const me = this.globalPosition, target = player.globalPosition;
const hit = Physics2D.raycast(me, target, { exclude: [this] });
const canSee = !hit || hit.node === player;
```

Add a distance check (`Math.hypot`) for a limited view range.

## How do I make an enemy turn around at the edge of a platform?
<!-- keywords: ledge detection, don't fall off, edge check, cliff -->
Add a **RayCast2D** child called `LedgeCheck`, placed in front of the enemy's feet, with **Target Position** `[0, 20]` (pointing down). In the patrol script:

```ts
const ledge = this.getNode<RayCast2D>("LedgeCheck")!;
ledge.position.x = 10 * this.dir; // keep it in front
if (this.isOnFloor() && !ledge.isColliding()) this.dir *= -1;
```

## How do I find everything inside an area?
<!-- keywords: in range, nearby enemies, overlapping, detection radius, aoe -->
`area.getOverlappingBodies()` lists the bodies inside an Area2D right now. Use it for explosions, auras and aggro ranges:

```ts
for (const body of this.getNode<Area2D>("Blast")!.getOverlappingBodies()) {
  (body as Node & { hurt?(n: number): void }).hurt?.(2);
}
```

## How do I make hitboxes and hurtboxes?
<!-- keywords: hitbox, hurtbox, attack area, sword hit, melee -->
Give the attack an **Area2D** (the hitbox) and each enemy an **Area2D** (the hurtbox). Listen for one area touching another:

```ts
// on the enemy's hurtbox
_ready() {
  this.areaEntered.connect((other) => {
    if (other.isInGroup("player_attack")) (this.parent as Node & { hurt(n: number): void }).hurt(1);
  });
}
```

Put the player's attack Area2D in the `player_attack` group, and only enable it (or add it) during the swing.
