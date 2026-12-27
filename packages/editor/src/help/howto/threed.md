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

## How do I crouch in 3D?
<!-- keywords: crouch, duck, sneak, crawl, slide under, low ceiling, setHeight, stand up -->
Start with the first-person player above and add a `crouch` action in the Input Map. `setHeight` makes the player shorter with the feet staying put, and returns `false` when there's no room to stand up:

```ts
import { CharacterBody3D, Camera3D, Input } from "@engine/runtime";

export default class Player extends CharacterBody3D {
  crouched = false;

  _physicsProcess(delta: number) {
    if (Input.isActionPressed("crouch")) this.crouched = this.setHeight(1.1);
    else if (this.crouched && this.setHeight(1.8)) this.crouched = false; // stays down under a low roof
    // Ease the view down and up.
    const cam = this.getNode<Camera3D>("Camera3D")!;
    const eye = this.crouched ? 0 : 0.7;
    cam.position.y += (eye - cam.position.y) * Math.min(1, delta * 15);
  }
}
```

To speed up when sliding downhill, `getFloorNormal()` tells you how the floor leans: its x and z point downhill.

## How do I make a first-person camera smooth on a fast monitor?
<!-- keywords: 144hz, 120hz, stutter, jitter, judder, smooth camera, interpolation, high refresh rate, physicsFraction -->
Physics runs 60 times a second, so on a 144 Hz screen a camera on the player moves in small jumps. Remember where the player was before and after the last physics step, and draw the camera in between. `Game.physicsFraction` says how far in between:

```ts
import { CharacterBody3D, Camera3D, Game } from "@engine/runtime";

export default class Player extends CharacterBody3D {
  eye = 0.7;
  before = this.position.clone();

  _ready() {
    this.before.copy(this.position);
  }

  _physicsProcess(delta: number) {
    this.before.copy(this.position);
    // … set velocity here …
    this.moveAndSlide(delta);
  }

  _process() {
    const cam = this.getNode<Camera3D>("Camera3D")!;
    // How far behind the player to draw, turned into the player's own directions.
    const behind = this.before.clone().sub(this.position).multiplyScalar(1 - Game.physicsFraction);
    behind.applyQuaternion(this.object3d.quaternion.clone().invert());
    cam.position.set(behind.x, behind.y + this.eye, behind.z);
  }
}
```

After a respawn, copy the new position into `before` too, so the camera doesn't sweep across the map.

## How do I make a voxel world I can dig and build in (like Minecraft, but smooth)?
<!-- keywords: voxel, voxels, minecraft, terrain, dig, build, blocks, caves, smooth terrain, terraform -->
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

Add `dig` (Mouse:Left) and `build` (Mouse:Right) in **Project → Controls**. The plugin's own Help page lists everything the terrain can do. For a world made of tiny cubes instead, see the next recipe.

## How do I make a world of tiny voxels with shape tools and blueprints (like Lay of the Land)?
<!-- keywords: tiny voxels, micro voxels, lay of the land, voxel world, blueprint, prefab, chisel, shape tool, cylinder, cone, roof, wall, box, copy paste build -->
Turn on the **Voxel World** plugin in 🧩 **Plugins** and add a **VoxelWorld** next to your first-person **Player**. The ground and everything you build are 0.25 m voxels. Aim with `aim`, then dig, chisel, build shapes and save blueprints:

```silk
extends CharacterBody3D

corner = None

on press dig:
    aim = $"../World".aim($Camera3D, 8)
    if aim:
        $"../World".dig(aim.cell, 2)

on press build:
    aim = $"../World".aim($Camera3D, 8)
    if not aim:
        return
    if corner == None:
        corner = aim.place  # first click: one corner
    else:
        $"../World".shape("cylinder", corner, aim.place, "brick", True)  # second click: a round tower
        corner = None

on press copy:
    $"../World".save_blueprint("Tower", {x: 0, y: 40, z: 0}, {x: 12, y: 70, z: 12})
```

Shapes are `box`, `wall`, `cylinder`, `cone`, `roof`, `sphere` and `cube`. `preview_shape` shows one before it's built. `place_blueprint(name, cell, turns)` puts a blueprint back, turned.

## How do I make water flow, sand fall and fire spread?
<!-- keywords: water, flowing water, bucket, lake, river, fire, burn, sand, gravel, falling sand, physics voxels, living world -->
In a **VoxelWorld**, keep **Living World** on. Sand and gravel fall, water flows and levels out, and fire spreads through leaves, planks and wood. The world has lakes and rivers, and water stays still until you disturb it. Light a fire or carry water with a bucket from a script:

```silk
extends CharacterBody3D

bucket = 0

on press scoop:
    aim = $"../World".aim($Camera3D, 6, True)  # True: hit water instead of looking through it
    if aim and aim.material == "water":
        bucket += $"../World".scoop(aim.cell, 64 - bucket)

on press pour:
    aim = $"../World".aim($Camera3D, 6)
    if aim and bucket > 0:
        bucket -= $"../World".pour(aim.place, bucket)

on press light:
    aim = $"../World".aim($Camera3D, 6)
    if aim:
        $"../World".ignite(aim.place)
```

Water is never made or lost by flowing, so draining a pond into a pit really moves it.

## How do I make crafting where you lay items on a table, plus tools that dig harder ground?
<!-- keywords: crafting table, workbench, physical crafting, recipes, survival, tool tier, pickaxe, ore, inventory, item drops -->
Turn on the **Workbench** plugin and add a **Workbench** and an **ItemDrops** to the scene. Give the player an **Inventory**. Define items and recipes in an autoload, using the table's station `"workbench"`:

```silk
extends Node

on start:
    Items.define({id: "stick", model: "stick", color: "#b88a55"})
    Items.define({id: "wood_pick", name: "Wooden pick", max_stack: 1, model: "pick", color: "#b88a55", tool: "pick", tier: 1})
    Recipes.add({id: "sticks", inputs: {planks: 8}, outputs: {stick: 4}, station: "workbench"})
    Recipes.add({id: "wood_pick", inputs: {planks: 24, stick: 4}, outputs: {wood_pick: 1}, station: "workbench"})
```

From the player's script, `put($Inventory, item, count)` lays items on the table and `craft()` makes what it shows. The table picks the biggest recipe that fits what's on it, so different amounts of the same parts can make different things.

With a **VoxelWorld**, set its **Inventory** to the player's for survival:

- digging needs the right tool tier (stone needs a pick of tier 1);
- what you dig goes in the bag;
- building uses it up.

A survival loop then follows naturally: chop wood, make planks and sticks, a wooden pick, then stone and iron tools.
