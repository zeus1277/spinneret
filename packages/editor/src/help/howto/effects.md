# Effects & juice (tweens)

## How do I animate a value from code (tween)?
<!-- keywords: tween, interpolate, lerp, smooth move, animate from script, ease -->
`this.tween()` starts a chain of steps that run one after another:

```ts
this.tween()
  .to(this.position, { x: 200 }, 0.5, "inOutQuad") // slide right
  .delay(0.2)
  .to(this.position, { x: 0 }, 0.5, "inOutQuad")   // and back
  .loop();                                         // forever
```

Use `.parallel()` to run the next step at the same time, `.call(fn)` to run code at a point, and `await tween.done` to wait for the end. Eases: linear, inQuad, outQuad, inOutQuad, inCubic, outCubic, inOutCubic, inBack, outBack, outElastic, outBounce. See [Tween](help:ref-Tween).

## How do I make something pop in?
<!-- keywords: scale up, appear, spawn animation, bounce in -->
```ts
_ready() {
  this.scale.set(0, 0);
  this.tween().to(this.scale, { x: 1, y: 1 }, 0.35, "outBack");
}
```

## How do I make a sprite flash white or red when hit?
<!-- keywords: hit flash, damage flash, blink, tint -->
```ts
flash() {
  const sprite = this.getNode<Sprite2D>("Sprite")!;
  sprite.modulate = "#ff5555";
  sprite.tween().to(sprite, { modulate: "#ffffff" }, 0.25);
}
```

## How do I make something bob up and down forever?
<!-- keywords: float, hover, idle bob, wave motion -->
```ts
_ready() {
  const y = this.position.y;
  this.tween()
    .to(this.position, { y: y - 4 }, 0.6, "inOutQuad")
    .to(this.position, { y }, 0.6, "inOutQuad")
    .loop();
}
```

## How do I slide a menu onto the screen?
<!-- keywords: ui animation, slide in, menu transition, panel animation -->
UI nodes are placed by **Offset**, which is a pair `[x, y]`. Tween it as a list:

```ts
const menu = this.getNode<Panel>("Menu")!;
menu.offset = [-300, 0];
menu.tween().to(menu, { offset: [20, 0] }, 0.4, "outCubic");
```

## How do I fade something out and remove it?
<!-- keywords: fade, disappear, vanish, opacity -->
For UI, tween **opacity** (Panel) to 0. For sprites, tween the **modulate** colour darker or shrink the **scale**, then free it:

```ts
this.tween()
  .to(this.scale, { x: 0, y: 0 }, 0.3, "inBack")
  .call(() => this.queueFree());
```

## How do I make a number count up smoothly?
<!-- keywords: score counter animation, count up, rolling number -->
Tween a plain value and show it each frame:

```ts
shown = { value: 0 };

addScore(n: number) {
  this.tween().to(this.shown, { value: this.shown.value + n }, 0.5, "outQuad");
}

_process() {
  this.getNode<Label>("Score")!.text = `${Math.round(this.shown.value)}`;
}
```

## How do I stop a tween?
<!-- keywords: cancel tween, kill tween -->
Keep it and call `kill()`: `const t = this.tween().to(...); …; t.kill();`. Tweens also stop by themselves when their node is removed.

## How do I make an enemy flash white when hit?
<!-- keywords: hit flash, damage flash, white flash, blink, shader, flash on hit -->
1. **✨＋** in FileSystem → **Flash**. Set the enemy's Sprite **Shader** to it.
2. When it's hit, set the flash to full and let it fade each frame:

```ts
import { CharacterBody2D, Sprite2D } from "@engine/runtime";

export default class Enemy extends CharacterBody2D {
  flash = 0;

  hurt() {
    this.flash = 1;
  }

  _process(delta: number) {
    this.flash = Math.max(0, this.flash - delta * 5); // gone in 0.2 s
    this.getNode<Sprite2D>("Sprite")!.setShaderParam("amount", this.flash);
  }
}
```

## How do I outline a sprite?
<!-- keywords: outline, border, highlight, selected, glow edge, shader -->
**✨＋** → **Outline**, and set it as the sprite's **Shader**. Pick the colour in **Shader Params**. The image needs at least one empty pixel around the drawing for the outline to show. Turn it on and off from code with `setShaderParam("width", 0)` / `setShaderParam("width", 1)`.

## How do I make something dissolve or vanish?
<!-- keywords: dissolve, disintegrate, fade out pixels, death effect, burn away, shader -->
**✨＋** → **Dissolve** on the sprite, then raise `amount` from 0 to 1:

```ts
import { Node2D, Sprite2D } from "@engine/runtime";

export default class Ghost extends Node2D {
  dying = -1;

  die() {
    this.dying = 0;
  }

  _process(delta: number) {
    if (this.dying < 0) return;
    this.dying += delta / 0.8; // takes 0.8 s
    this.getNode<Sprite2D>("Sprite")!.setShaderParam("amount", this.dying);
    if (this.dying >= 1) this.queueFree();
  }
}
```

## How do I make water, flags or heat haze ripple?
<!-- keywords: wave, ripple, wobble, water, flag, heat haze, distortion, shader -->
**✨＋** → **Wave** on the sprite. **speed**, **size** and **waves** in Shader Params change the ripple.

## How do I write my own shader?
<!-- keywords: custom shader, glsl, write shader, fragment, uniform -->
**✨＋** → **Blank**, then change `fragment()`. Read the [Shaders guide](help:guide-shaders) for what's built in.

## How do I give my game a retro TV (CRT) look?
<!-- keywords: crt, retro, old tv, scanlines, arcade look, screen effect, post processing, filter -->
1. **✨＋** in FileSystem → **CRT**.
2. Add a **ScreenShader** to your scene (or to an autoload scene, so it's on every level) and set its **Shader** to the file.
3. Tune **scanlines**, **curve** and **fringe** in Shader Params.

The HUD stays sharp, because it isn't part of the picture the shader changes.

## How do I darken the corners of the screen (vignette)?
<!-- keywords: vignette, dark edges, dark corners, focus, mood, screen effect -->
**✨＋** → **Vignette**, on a **ScreenShader**. Raise **strength** for darker corners. Combine it with a CRT: screen shaders run one after another in scene-tree order.

## How do I turn the screen grey while the game is paused?
<!-- keywords: pause effect, grayscale pause, black and white, desaturate, paused screen -->
**✨＋** → **Grayscale (whole screen)** on a **ScreenShader** named `PauseFx`, with **Enabled** off. Then turn it on with the pause:

```ts
import { Node, Input, Game, ScreenShader } from "@engine/runtime";

export default class PauseKey extends Node {
  _ready() {
    this.processMode = "always";
  }

  _process() {
    if (!Input.isActionJustPressed("pause")) return;
    Game.paused = !Game.paused;
    const fx = this.getNode<ScreenShader>("../PauseFx");
    if (fx) fx.enabled = Game.paused;
  }
}
```
