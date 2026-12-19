# 3D recipes

## How do I move a ball with physics?
<!-- keywords: rolling ball, rigidbody movement, push 3d -->
```ts
import { RigidBody3D, Input } from "@engine/runtime";

export default class Ball extends RigidBody3D {
  _physicsProcess() {
    const x = Input.getAxis("move_left", "move_right");
    const z = Input.getAxis("move_forward", "move_back");
    this.applyImpulse([x * 0.2, 0, z * 0.2]);
    if (Input.isActionJustPressed("jump")) this.applyImpulse([0, 5, 0]);
  }
}
```

## How do I play an animation from Blender?
<!-- keywords: glb animation, model animation, rigged, walk cycle 3d -->
Drag the `.glb` into the scene, then pick the **Animation** and tick **Autoplay** on the ModelInstance3D, or from a script: `this.getNode<ModelInstance3D>("Model")!.play("Run");`. Switching clips cross-fades.

## How do I add a sky, fog and shadows?
<!-- keywords: skybox, atmosphere, lighting, shadows 3d, environment -->
Add a **WorldEnvironment** (sky, fog, bloom), and tick **Shadows** on your **DirectionalLight3D**. See the [3D guide](help:guide-3d).

## How do I make things glow?
<!-- keywords: bloom, neon, glow effect, emissive -->
Turn on **Bloom** in a **WorldEnvironment**. Bright things then glow; lower **Bloom Threshold** for more glow. Particles with **Blend** set to `add` glow nicely.

## How do I spin an object?
<!-- keywords: rotate, turn, spinning -->
```ts
_process(delta: number) {
  this.rotation.y += 1.5 * delta; // radians per second
}
```
