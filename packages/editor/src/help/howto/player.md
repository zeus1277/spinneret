# Player movement

## How do I make a platformer character move and jump?
<!-- keywords: run, walk, gravity, character controller, side scroller -->
Use a **CharacterBody2D** with a **CollisionShape2D** and a sprite:

```ts
import { CharacterBody2D, Input } from "@engine/runtime";

export default class Player extends CharacterBody2D {
  speed = 95;
  jumpVelocity = -265; // negative = up
  gravity = 720;

  _physicsProcess(delta: number) {
    this.velocity.y += this.gravity * delta;
    this.velocity.x = Input.getAxis("move_left", "move_right") * this.speed;
    if (Input.isActionJustPressed("jump") && this.isOnFloor()) this.velocity.y = this.jumpVelocity;
    this.moveAndSlide(delta);
  }
}
```

## How do I make a top-down character move in 8 directions?
<!-- keywords: rpg movement, zelda, twin stick, overhead, diagonal -->
```ts
import { CharacterBody2D, Input } from "@engine/runtime";

export default class Walker extends CharacterBody2D {
  speed = 80;

  _physicsProcess(delta: number) {
    let x = Input.getAxis("move_left", "move_right");
    let y = Input.getAxis("move_forward", "move_back");
    const len = Math.hypot(x, y);
    if (len > 1) {
      // diagonals aren't faster
      x /= len;
      y /= len;
    }
    this.velocity = { x: x * this.speed, y: y * this.speed };
    this.moveAndSlide(delta);
  }
}
```

Turn on **Y Sort** on the parent of the characters and props, so things lower on screen draw in front.

## How do I make a short hop when jump is released early?
<!-- keywords: variable jump height, hold to jump higher -->
After `moveAndSlide` in your platformer script:

```ts
if (!Input.isActionPressed("jump") && this.velocity.y < -100) this.velocity.y = -100;
```

## How do I add coyote time and a jump buffer?
<!-- keywords: forgiving jump, late jump, early jump, ledge -->
Coyote time lets the player jump just after running off a ledge. The jump buffer remembers a press made just before landing.

```ts
private coyote = 0;
private buffer = 0;

_process() {
  if (Input.isActionJustPressed("jump")) this.buffer = 0.12;
}

_physicsProcess(delta: number) {
  this.velocity.y += this.gravity * delta;
  this.coyote = this.isOnFloor() ? 0.1 : this.coyote - delta;
  this.buffer -= delta;
  if (this.buffer > 0 && this.coyote > 0) {
    this.velocity.y = this.jumpVelocity;
    this.buffer = 0;
    this.coyote = 0;
  }
  this.moveAndSlide(delta);
}
```

## How do I add a double jump?
<!-- keywords: air jump, extra jump, triple jump -->
```ts
private jumpsLeft = 2;

_physicsProcess(delta: number) {
  if (this.isOnFloor()) this.jumpsLeft = 2;
  if (Input.isActionJustPressed("jump") && this.jumpsLeft > 0) {
    this.velocity.y = this.jumpVelocity;
    this.jumpsLeft--;
  }
  // …gravity, moveAndSlide…
}
```

## How do I add a dash?
<!-- keywords: dodge, burst of speed, roll -->
```ts
private dashTime = 0;
private facing = 1;

_physicsProcess(delta: number) {
  const x = Input.getAxis("move_left", "move_right");
  if (x !== 0) this.facing = Math.sign(x);
  if (Input.isActionJustPressed("dash") && this.dashTime <= 0) this.dashTime = 0.15;
  if (this.dashTime > 0) {
    this.dashTime -= delta;
    this.velocity = { x: this.facing * 300, y: 0 };
  } else {
    this.velocity.x = x * this.speed;
    this.velocity.y += this.gravity * delta;
  }
  this.moveAndSlide(delta);
}
```

Add a `dash` action (e.g. Shift) in the Input Map.

## How do I make the sprite face the way it's moving?
<!-- keywords: flip sprite, turn around, mirror, face left -->
```ts
const sprite = this.getNode<AnimatedSprite2D>("Sprite");
if (sprite && this.velocity.x !== 0) sprite.flipH = this.velocity.x < 0;
```

## How do I play idle, run and jump animations?
<!-- keywords: player animation, walk animation, animation state -->
The tidy way is an **AnimationTree** pointing at the sprite. Your script then only sets parameters ([Animation guide](help:guide-animation)):

```ts
const tree = this.getNode<AnimationTree>("AnimationTree");
tree?.set("onFloor", this.isOnFloor());
tree?.set("moving", Math.abs(this.velocity.x) > 1);
```

The quick way is to call `play` directly:

```ts
const sprite = this.getNode<AnimatedSprite2D>("Sprite");
sprite?.play(!this.isOnFloor() ? "jump" : this.velocity.x !== 0 ? "run" : "idle");
```

## How do I make the player fall back to the start when they fall off?
<!-- keywords: respawn, fall out of world, death pit, out of bounds -->
```ts
private start = { x: 0, y: 0 };

_ready() {
  this.start = { x: this.position.x, y: this.position.y };
}

_physicsProcess(delta: number) {
  // …movement…
  if (this.position.y > 600) {
    this.position.set(this.start.x, this.start.y);
    this.velocity = { x: 0, y: 0 };
  }
}
```

## How do I check if the player is touching a wall or ceiling?
<!-- keywords: wall jump, wall slide, head bump -->
After `moveAndSlide`, use `this.isOnWall()` and `this.isOnCeiling()`. For a wall jump, jump while `isOnWall()` and push away from the wall: `this.velocity.x = -this.facing * 150`.

## How do I make ice or slippery floors?
<!-- keywords: acceleration, friction, momentum, smooth movement -->
Speed up towards the target speed instead of setting it straight away:

```ts
const target = Input.getAxis("move_left", "move_right") * this.speed;
const grip = 6; // lower = more slippery
this.velocity.x += (target - this.velocity.x) * Math.min(1, grip * delta);
```
