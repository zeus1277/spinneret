# Physics

Every physics node needs a **collision shape** child: [CollisionShape2D](help:ref-CollisionShape2D) in 2D, or [CollisionShape3D](help:ref-CollisionShape3D) in 3D.

## The bodies

- **StaticBody2D**: solid and doesn't move (floors, walls). Solid **tiles** in a [TileMapLayer](help:ref-TileMapLayer) count as static too.
- **CharacterBody2D**: moved by your script. It slides along walls and knows if it's on the floor. Use it for players and enemies.
- **RigidBody2D**: moved by physics. It falls, bounces and gets pushed. Use it for crates, balls and debris.
- **Area2D**: doesn't block anything. It notices bodies entering and leaving, for coins, triggers and damage zones.

The 3D versions work the same way: [StaticBody3D](help:ref-StaticBody3D) and [RigidBody3D](help:ref-RigidBody3D).

## A platformer character

```ts
_physicsProcess(delta: number) {
  this.velocity.y += 720 * delta;                       // gravity
  this.velocity.x = Input.getAxis("move_left", "move_right") * 95;
  if (Input.isActionJustPressed("jump") && this.isOnFloor()) this.velocity.y = -265;
  this.moveAndSlide(delta);
}
```

## Pushing rigid bodies

```ts
const crate = this.getNode<RigidBody2D>("../Crate")!;
crate.applyImpulse([200, -100]);     // a shove
crate.teleport([100, 50]);           // move it instantly (don't set position)
```

## Areas

```ts
_ready() {
  this.bodyEntered.connect((body) => {
    if (body.name === "Player") this.queueFree(); // collect a coin
  });
}
```

Bodies added while the game runs (spawned with `Game.instantiate`) join the physics automatically. Removed ones leave it.

## Platformer extras

- **One-way platforms:** tick **One Way** on a CollisionShape2D (or **One-way** on a tile). Things pass up through it and land on top, and `dropThrough()` falls through it.
- **Moving platforms:** move a StaticBody2D by script or AnimationPlayer. Characters standing on it ride along.

## Layers and masks

Every body and area has a **Collision Layer** (what it is) and a **Collision Mask** (what it touches), as 16 numbered boxes in the Inspector. Two things touch when each one's mask includes the other's layer. The usual setup: the world and the player on layer 1, enemies on layer 2 with mask 1. Then enemies don't bump into each other.

## Asking questions

- [Physics2D](help:ref-Physics2D)`.raycast(from, to)` finds the first thing along a line (line of sight, aiming).
- A [RayCast2D](help:ref-RayCast2D) node does the same from a fixed spot (ledge checks, ground checks).
- An [Area2D](help:ref-Area2D)'s `getOverlappingBodies()` lists what's inside it right now. Areas also report other areas (`areaEntered`), for hitboxes.
