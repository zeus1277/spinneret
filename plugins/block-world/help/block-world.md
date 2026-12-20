# Block World

<!-- keywords: block world, blocks, dig, mine, mining, minecraft, caves, underground, levels, chunks, voxel, torch, ore -->

An endless isometric world of blocks, made from a seed. You can dig, build, and go down level by level into caves, where it's dark and torches light the way. Only the part near the player is drawn, so the world can be as big as you like.

## Setting it up

1. Add a **BlockWorld** node with **+** in the Scene panel.
2. Put the player inside it, as a child named **Player**. Anything else that walks around goes inside it too, so it's drawn in front of or behind blocks correctly.
3. Give the player a **PointLight2D** child, so they can see underground.

Set **Seed** to choose the world. **Follow** is the node the world is drawn around (`Player`). **View Radius** is how many chunks of 16 × 16 cells around it are drawn.

## Levels

Level 0 is the surface: grass, sand, water, trees and boulders. Below are dirt, stone, caves, coal and iron ore, getting harder the deeper you go. Only the level you're on is drawn; the ones above are cut away. Underground, the world turns dark (**Underground Color**) and only lights show the way.

## From a Silk script

On the player (`$"..".` is the BlockWorld it stands in):

```silk
extends CharacterBody2D

on start:
    world = $".."

every frame:
    world = $".."
    spot = world.cell_at(global_position)
    if just_pressed("use"):
        # hit the block in front of you (to the right here)
        item = world.hit(spot.x + 1, spot.y)
        if item:
            print("got", item)
    if just_pressed("down") and world.is_hole(spot.x, spot.y):
        world.move_to_level(world.level + 1)
    if just_pressed("up") and world.is_ladder(spot.x, spot.y):
        world.move_to_level(world.level - 1)
```

- `cell_at(position)` gives the cell `{x, y}` at a position. `cell_center(cell)` gives the middle of a cell.
- `hit(x, y, power = 1)` hits a block. Once its hits reach its hardness it breaks and returns what it drops (`"stone"`, `"wood"`, `"coal"`…). Until then it returns None.
- `place(x, y, "torch")` puts a block on an open cell. Torches light up the dark.
- `dig_down(x, y)` opens a hole to the level below, with a ladder there to climb back up. `is_hole` and `is_ladder` tell you where you're standing.
- `move_to_level(n)` shows another level. `level` is the one shown.
- `get_block(x, y)` and `get_floor(x, y)` say what's in a cell; `set_block(x, y, "stone")` changes it.
- `save()` and `load(data)` keep what you dug and built: `SaveData.set("world", world.save())`.
- Signals: `block_broken (x, y, level, block, drop)` and `level_changed (level)`.

## Your own blocks and worlds

```silk
on start:
    $World.define_block({id: "gold_ore", tile: 11, hardness: 6, drop: "gold"})
    $World.set_generator(fn(x, y, level): {floor: "grass", block: None})
```

The blocks' pictures are in `plugins/block-world/assets/blocks.png`. Draw new ones there and use their tile numbers. The whole plugin is in your project, so change `main.ts` and `world.ts` however you like.
