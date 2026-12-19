# 3D

3D works like 2D with [Node3D](help:ref-Node3D)-based nodes: y is up and 1 unit is about a metre.

- **Shapes**: [MeshInstance3D](help:ref-MeshInstance3D) (box, sphere, plane).
- **Models**: drag a `.glb` from Blender into the scene to get a [ModelInstance3D](help:ref-ModelInstance3D). Its animations show up under **Animation**.
- **Camera**: [Camera3D](help:ref-Camera3D) with **Current** on.
- **Lights**: [DirectionalLight3D](help:ref-DirectionalLight3D) (sun) and [OmniLight3D](help:ref-OmniLight3D) (bulb). Turn on **Shadows** for shadows.
- **Look**: a [WorldEnvironment](help:ref-WorldEnvironment) adds a gradient sky, fog, tone mapping and bloom.
- **Physics**: [RigidBody3D](help:ref-RigidBody3D), [StaticBody3D](help:ref-StaticBody3D) and [CollisionShape3D](help:ref-CollisionShape3D).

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

Crate Push (in the examples) shows all of this.
