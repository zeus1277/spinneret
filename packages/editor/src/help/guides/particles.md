# Particles

[Particles2D](help:ref-Particles2D) and [Particles3D](help:ref-Particles3D) make lots of small things move together: sparks, dust, smoke, fireflies, confetti. They preview live in the editor while **Emitting** is on.

## Recipes

- **Sparkle burst** (coin pickup): One Shot on, Explosiveness 1, Amount 16, Lifetime 0.5, Spread 360, Speed 25–70, Gravity [0, 60], colours yellow → orange.
- **Dust trail**: Amount 10, Lifetime 0.6, Direction [0, -1], Spread 60, Speed 5–15, Scale 1 → 0, grey.
- **Fireflies**: Amount 24, Lifetime 3, Radius 150, Speed 6–16, Gravity [0, 0], Blend add.
- **Smoke** (3D): Direction [0, 1, 0], Spread 20, Speed 0.5–1, Size 0.6, Scale 0.5 → 2, grey with Fade Out.

**Blend add** makes glows. For flipbooks, set **Hframes**/**Vframes** to your sheet's grid and turn on **Animate**. **Spin** and **Angle** rotate particles.

## A burst that cleans itself up

Save a one-shot Particles2D as `scenes/sparkle.scene.json` with this script:

```ts
import { Particles2D } from "@engine/runtime";

export default class Sparkle extends Particles2D {
  _ready() {
    this.finished.connect(() => this.queueFree());
  }
}
```

Then spawn it:

```ts
const fx = (await Game.instantiate("scenes/sparkle.scene.json")) as Node2D;
const { x, y } = this.globalPosition;
fx.position.set(x, y);
Game.currentScene?.addChild(fx);
```
