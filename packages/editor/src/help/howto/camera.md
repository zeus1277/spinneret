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
Call `shake` on the camera:

```ts
import { CharacterBody2D, Camera2D } from "@engine/runtime";

export default class Player extends CharacterBody2D {
  hurt() {
    this.getNode<Camera2D>("Camera2D")!.shake(8, 0.4); // up to 8 px, calming down over 0.4 s
  }
}
```

A bigger hit while it's already shaking takes over; a smaller one doesn't cut it short.

## How do I add depth with background layers?
<!-- keywords: parallax camera, layers, far background -->
Use **Parallax2D** layers: see [World recipes](help:howto-world).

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
