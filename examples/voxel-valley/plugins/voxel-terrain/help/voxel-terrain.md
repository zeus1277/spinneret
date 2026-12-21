# Voxel Terrain

<!-- keywords: voxel, voxels, terrain, smooth terrain, dig, terraform, minecraft 3d, caves, bedrock, blocks, 3d world, dirt town -->

Smooth 3D ground made of voxels, made from a seed. It isn't cubes: the ground is hills, slopes and caves that you can dig away and build back up. On top of it you build with 1-metre blocks. It goes on forever sideways, with layers down to unbreakable bedrock. Only the part near the player is drawn and solid, so the world can be as big as you like.

## Setting it up

1. In a 3D scene, add a **VoxelTerrain** with **+**. Leave it at the origin (0, 0, 0).
2. Add the player next to it: a **CharacterBody3D** named **Player**, with a capsule **CollisionShape3D** and a **Camera3D** at eye height. The "first-person player" recipe in Help shows the script.
3. Add a **DirectionalLight3D** (the sun) and a **WorldEnvironment** (the sky), so the hills have light and shade.

**Seed** chooses the world. **Follow** is the node it's drawn around (`../Player`). **View Distance** is how many 16-metre chunks are drawn each way, and **Height Chunks** is how tall the world is.

## From a Silk script

On the player, with the terrain as a sibling (`$"../Terrain"`):

```silk
extends CharacterBody3D

every frame:
    terrain = $"../Terrain"
    aim = terrain.aim($Camera3D, 6, self)  # what you're looking at, up to 6 m away
    if aim and just_pressed("dig"):
        if aim.is_block:
            terrain.remove_block(aim.block_cell)
        else:
            terrain.dig(aim.position, 1.5)
    if aim and just_pressed("build"):
        terrain.place_block(aim.place_cell, "planks")
```

- `aim(camera, reach, exclude)` gives what the camera looks at: `position` and `normal` on the surface, `block_cell` (the block that was hit, if `is_block`) and `place_cell` (the empty cell in front of it, for placing). It gives None if nothing is in reach. Pass the player as `exclude` so it doesn't hit itself.
- `dig(point, radius)` digs a smooth round hole. `fill(point, radius, "dirt")` builds round ground. `paint(point, radius, "sand")` changes the material without changing the shape.
- `place_block(cell, "planks")` and `remove_block(cell)` place and take blocks. `block_at(cell)` and `material_at(point)` say what's there.
- `surface_height(x, z)` is the height of the ground: put the player there when the game starts.
- Materials: `grass`, `dirt`, `stone`, `sand`, `snow`, `wood`, `planks`, `brick`, and `bedrock` (can't be dug).
- `save()` and `load(data)` keep what was changed: `SaveData.set("world", terrain.save())`.
- Signal: `changed (at, what)`, where `what` is `"dig"`, `"fill"`, `"place"` or `"remove"`.

## Your own world

```silk
on start:
    # flat ground at height 10
    $Terrain.set_generator(fn(x, y, z): {density: 10 - y, material: 1})
    $Terrain.set_color("stone", "#7a7f8f")
```

Density above 0 is ground and below 0 is air. Keep it between -1 and 1 near the surface for smooth slopes. The whole plugin is in your project: change `voxels.ts` (the world and its shapes) and `main.ts` (drawing, aiming) however you like.
