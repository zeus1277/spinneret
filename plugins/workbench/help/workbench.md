# Workbench

<!-- keywords: crafting, craft, workbench, crafting table, physical crafting, recipes, items, drop items, pick up, item drops, item model -->

Physical crafting for 3D games. There's no grid: you lay items on a table, a see-through preview shows what they'll make, and crafting plays a little animation (the items spin together, *poof*, and the result pops up). It uses the engine's **Items**, **Recipes** and **Inventory**.

## Items and recipes

Define them once, for example in an autoload's `on start`:

```silk
extends Node

on start:
    Items.define({id: "planks", max_stack: 999, model: "block", color: "#b88a55"})
    Items.define({id: "stick", max_stack: 999, model: "stick", color: "#b88a55"})
    Items.define({id: "wood_pick", name: "Wooden pick", max_stack: 1, model: "pick", color: "#b88a55"})
    Recipes.add({id: "sticks", inputs: {planks: 4}, outputs: {stick: 4}, station: "workbench"})
    Recipes.add({id: "wood_pick", inputs: {planks: 12, stick: 4}, outputs: {wood_pick: 1}, station: "workbench"})
```

Items look like their `model`: `"block"` (the default), `"stick"`, `"ingot"`, `"pick"`, `"shovel"` or `"axe"`, in their `color`. Tools get a wooden handle, and `handle` changes its colour. For your own look, give `voxels`: a list of `{x, y, z, color}` on a 0–7 grid.

## The table

Add a **Workbench** to the scene (its **Station** is `"workbench"`, so it makes recipes added with that station). From the player's script:

```silk
extends CharacterBody3D

on press put:  # lay 8 planks on the table you're looking at
    if $"../Workbench".looked_at($Camera3D, 4, self):
        $"../Workbench".put($Inventory, "planks", 8)

on press take:
    $"../Workbench".take_all($Inventory)

on press use:
    if $"../Workbench".looked_at($Camera3D, 4, self):
        $"../Workbench".craft()
```

- A recipe matches when everything it needs is on the table and nothing else is. If several match, the one using the most items wins.
- `preview` is the recipe the items would make (or None). The `preview_changed` signal fires when it changes, which is handy for a HUD line like "Makes: Wooden pick".
- `craft()` makes one batch and puts the result on the table. While the animation plays (`crafting`), you can't craft again. The `crafted` signal fires at the end.
- `contents()` says what's on the table. `save()` and `load()` keep it.

## Items in the world

Add an **ItemDrops** node to the scene:

- `spawn(item, count, at, velocity)` throws items into the world. They fall, land on whatever is solid and bob gently.
- `pick_up_near(position, radius, inventory)` collects drops near a point (only what fits). Call it every frame for walk-over pickup.
- The `picked_up` signal fires with the item and count.

```silk
extends CharacterBody3D

every frame:
    $"../Drops".pick_up_near(global_position, 1.2, $Inventory)
```

Drops a little way off fly toward you before they're picked up, like a block game's (**Pull Range** on the ItemDrops, in metres past the pick-up radius).
