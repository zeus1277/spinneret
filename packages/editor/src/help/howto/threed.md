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

## How do I make a first-person player (walk, jump, mouse look)?
<!-- keywords: first person, fps, mouse look, fps controller, walk 3d, jump 3d, character controller, minecraft controls -->
Make a **CharacterBody3D** with a **CollisionShape3D** (a capsule, size 0.6 × 1.8 × 0.6) and a **Camera3D** child at eye height (y 0.7, **Current** on). Add actions `move_left`, `move_right`, `move_forward`, `move_back` and `jump` in the Input Map, then:

```ts
import { CharacterBody3D, Camera3D, Input } from "@engine/runtime";

export default class Player extends CharacterBody3D {
  speed = 5;
  jumpSpeed = 7;
  lookSpeed = 0.003;

  _ready() {
    Input.captureMouse(true); // the mouse turns the view after the first click
  }

  _process() {
    const look = Input.getMouseMotion();
    this.rotation.y -= look.x * this.lookSpeed; // turn left and right
    const cam = this.getNode<Camera3D>("Camera3D")!;
    cam.rotation.x = Math.max(-1.5, Math.min(1.5, cam.rotation.x - look.y * this.lookSpeed)); // look up and down
  }

  _physicsProcess(delta: number) {
    const x = Input.getAxis("move_left", "move_right");
    const z = Input.getAxis("move_forward", "move_back");
    // Walk the way you face.
    const sin = Math.sin(this.rotation.y), cos = Math.cos(this.rotation.y);
    this.velocity.x = (x * cos + z * sin) * this.speed;
    this.velocity.z = (z * cos - x * sin) * this.speed;
    this.velocity.y -= 20 * delta; // gravity
    if (this.isOnFloor() && Input.isActionJustPressed("jump")) this.velocity.y = this.jumpSpeed;
    this.moveAndSlide(delta);
  }
}
```

It walks up small steps and slopes, slides along walls, and stops falling when it lands. Escape gives the mouse back.

## How do I make a voxel world I can dig and build in (like Minecraft, but smooth)?
<!-- keywords: voxel, voxels, minecraft, terrain, dig, build, blocks, caves, smooth terrain, terraform, voxel valley -->
Turn on the **Voxel Terrain** plugin in 🧩 **Plugins**, then add a **VoxelTerrain** to a 3D scene next to your first-person **Player** (the recipe above). Leave **Follow** as `../Player`. You get hills, caves and layers down to bedrock, drawn around the player as it walks. Then, in the player's script:

```silk
extends CharacterBody3D

on press dig:
    aim = $"../Terrain".aim($Camera3D, 6, self)
    if aim:
        if aim.is_block:
            $"../Terrain".remove_block(aim.block_cell)
        else:
            $"../Terrain".dig(aim.position, 1.5)

on press build:
    aim = $"../Terrain".aim($Camera3D, 6, self)
    if aim:
        $"../Terrain".place_block(aim.place_cell, "planks")
```

Add `dig` (Mouse:Left) and `build` (Mouse:Right) in **Project → Controls**. The **Voxel Valley** example on the project screen is a whole game made this way. The plugin's own Help page lists everything the terrain can do.
