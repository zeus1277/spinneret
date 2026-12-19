# Your first 2D game

We'll make a character that runs and jumps on a platform. Pixel Hop (in the examples) is the finished version of this idea.

## 1. Draw or import art

Make a sprite in the **pixel editor** (🎨＋ in FileSystem), or drag a .png in from Finder. Tag frames as `idle`, `run` and `jump`, then **Export** to get a `.sprite.json`.

## 2. Build the level

- Make a tileset: select your tiles image and click **🧱＋**, tick **Solid** on the ground tiles, and add a **Grass** terrain.
- Drag the `.tileset.json` into the 2D view and paint the ground with the terrain (**D** paint, **R** rectangle, **B** fill). See [Tilemaps](help:guide-tilemaps).

## 3. Make the player

Add these nodes (**＋**, or type the name and press Enter):

- **CharacterBody2D**, named `Player`
  - **AnimatedSprite2D**, named `Sprite`, with your `.sprite.json`
  - **CollisionShape2D**, sized to the body
  - **Camera2D** with **Current** on, so the view follows the player

Select **Player**, click **New** next to Script, and write:

```ts
import { CharacterBody2D, Input, AnimatedSprite2D } from "@engine/runtime";

export default class Player extends CharacterBody2D {
  speed = 95;
  gravity = 720;

  _physicsProcess(delta: number) {
    this.velocity.y += this.gravity * delta;
    this.velocity.x = Input.getAxis("move_left", "move_right") * this.speed;
    if (Input.isActionJustPressed("jump") && this.isOnFloor()) this.velocity.y = -265;
    this.moveAndSlide(delta);

    const sprite = this.getNode<AnimatedSprite2D>("Sprite");
    if (sprite) sprite.play(!this.isOnFloor() ? "jump" : this.velocity.x !== 0 ? "run" : "idle");
  }
}
```

## 4. Play

Press **▶ Scene** (F6). Run with A/D or the arrows and jump with Space. Keys are set in **⚙ Project → Input Map** ([Input](help:guide-input)).

## Next steps

- Coins: an [Area2D](help:ref-Area2D) with a script that listens for `bodyEntered`.
- A score: a [Label](help:ref-Label) ([UI](help:guide-ui)).
- Animation rules instead of `play` calls: an [AnimationTree](help:guide-animation).
- A title screen: [Scenes, autoloads & saving](help:guide-scenes).
