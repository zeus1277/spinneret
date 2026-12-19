# Camera

## How do I make the camera follow the player?
<!-- keywords: follow cam, scrolling, track player -->
Add a **Camera2D** as a child of the player and tick **Current**. It moves with the player. Set **Smoothing** (e.g. 5) to make it glide instead of snapping.

## How do I stop the camera going past the edges of the level?
<!-- keywords: camera bounds, limits, clamp camera, level edges -->
Set the Camera2D's **Limit Left / Top / Right / Bottom** to the level's edges in pixels. For a 40-tile-wide level of 16 px tiles, that's Limit Left 0 and Limit Right 640.

## How do I zoom the camera?
<!-- keywords: zoom in, zoom out, closer -->
Set **Zoom** (2 = twice as close). From a script: `this.getNode<Camera2D>("Camera2D")!.zoom = 1.5;`.

## How do I shake the screen?
<!-- keywords: screen shake, camera shake, impact, rumble, juice -->
Wiggle the camera's position for a moment:

```ts
import { Camera2D } from "@engine/runtime";

export default class ShakyCamera extends Camera2D {
  private shake = 0;

  /** Call this when something hits hard: shakeIt(6). */
  shakeIt(strength: number) {
    this.shake = strength;
  }

  _process(delta: number) {
    this.position.set((Math.random() * 2 - 1) * this.shake, (Math.random() * 2 - 1) * this.shake);
    this.shake = Math.max(0, this.shake - 30 * delta);
  }
}
```

Attach it to the player's Camera2D, and call `this.getNode<ShakyCamera>("Camera2D")?.shakeIt(6)` from the player.

## How do I switch to another camera?
<!-- keywords: cutscene camera, change camera, multiple cameras -->
Tick **Current** on the camera you want. Only one is used; set `current = true` on the new one and `false` on the old one.

## How do I make a pixel-art game look crisp?
<!-- keywords: pixel perfect, resolution, blurry, scaling, low res -->
In `project.json`, set `"display": { "width": 320, "height": 180, "stretch": "pixel" }`. The game is drawn at 320×180 and scaled up by whole numbers, so pixels stay sharp. Pixel Hop does this.

## How do I make a 3D camera follow something?
<!-- keywords: third person camera, chase cam -->
```ts
import { Camera3D, Node3D } from "@engine/runtime";

export default class FollowCam extends Camera3D {
  _process(delta: number) {
    const target = this.getNode<Node3D>("../Player");
    if (!target) return;
    const want = target.position.clone();
    want.y += 3; // above
    want.z += 6; // behind
    this.position.lerp(want, Math.min(1, delta * 4));
    this.object3d.lookAt(target.position);
  }
}
```
