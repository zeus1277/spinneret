# Inventory UI

<!-- keywords: loading screen, loading bar, progress bar, status bar, loading, main menu, title screen, worlds, saved worlds, create world, new world, seed, random seed, world settings, game mode, recipe book, recipes, what can i craft, recipe list, see recipes, fill grid, pause menu, pause, escape, settings, volume, mouse sensitivity, view distance, quit, resume, crafting grid, crafting table, 2x2, 3x3, shaped recipe, minecraft crafting, craft, hotbar, inventory screen, inventory ui, bag, backpack, slots, creative, item list, held item, selected slot, number keys, mouse wheel, drag items, stack, split stack, e key, open inventory -->

A ready-made **hotbar** and **inventory screen** for any game. They show an **Inventory** node (the engine's bag of items) and use the engine's **Items** for names, stack sizes and pictures.

## Setting it up

1. Give the player an **Inventory** node (for example 36 slots: 9 for the hotbar and 27 for the bag).
2. Add a **Hotbar** and an **InventoryScreen** under your UI (or anywhere in the scene).
3. Set the Hotbar's **Inventory** to the path of that Inventory node. Set the screen's **Inventory** to the same path, and its **Hotbar** to the Hotbar's path.

That's all: the hotbar shows the first 9 slots along the bottom of the screen, and **E** opens the whole inventory.

## The hotbar

- **1–9** pick a slot and the **mouse wheel** steps through them (turn either off with **Use Keys** / **Use Wheel**).
- **Slots** (1–9) is how many slots it shows, and **Slot Size** is how big they are in pixels.
- The item's name fades in above the hotbar when you switch to it.
- In scripts: `held()` is the id of the item in your hand ("" for an empty hand), `held_stack()` is `{ item, count }` or None, `selected` is the slot number (0 = the first), `select(i)` picks one, and the `selected_changed` signal fires with the new slot.

```silk
extends CharacterBody3D

on press use:
    if $"../UI/InventoryScreen".is_open:
        return            # clicks are for the inventory while it's open
    item = $"../UI/Hotbar".held()
    if item == "torch":
        print("Light it up!")
```

## The inventory screen

**E** opens and closes it (or the action named in **Toggle Action**, `inventory` by default, if it's in your Input Map). **Esc** closes it too. While it's open the mouse is free; when it closes, the game gets mouse-look back.

| Do this | And this happens |
|---|---|
| Click a stack | Pick it up. Click a slot to put it down, add it to the same item, or swap. |
| Right-click a stack | Pick up half of it. |
| Right-click while holding | Put down one. |
| Shift-click | Move the stack from the hotbar to the bag, or from the bag to the hotbar. |
| Click outside the panel | Drop what you're holding (see `dropped`). |

Closing the screen puts anything you're holding back in the inventory. Whatever doesn't fit is dropped.

- **Creative** adds a list of every item, with a search box. Click one to pick up a full stack. In scripts, `give("stone")` puts a full stack straight into the inventory (creative only).
- **Columns** is how many slots there are per row.
- `is_open`, `open()`, `close()` and `toggle()` do what they say. The `opened` and `closed` signals fire when it opens and closes.
- `dropped(item, count)` fires when items are thrown out. Your game decides what that means, for example throwing them into the world with the Workbench plugin's **ItemDrops**:

```silk
extends Node

on start:
    when $"UI/InventoryScreen".dropped (item, count):
        $"Drops".spawn(item, count, $"Player".position)
```

## Item pictures

Each item shows its `icon` image if it has one (`Items.define({ id: "torch", icon: "assets/torch.png" })`), a little cube in its `color` if it's a block (`model: "block"`, which Voxel World gives every material), and otherwise its first letter on a coloured tile.

## Crafting grid

The inventory screen has a **2 × 2 crafting grid**, like Minecraft's: lay items in it and what they make shows on the right. Click the result to take it onto the mouse, or shift-click it to make as many as you can straight into the inventory. What's left in the grid goes back into the inventory when the screen closes.

- Recipes are grid recipes: `Recipes.add_shaped({id, shape, key, output})` (rows of characters, each a key into `key`; a space is empty) or `Recipes.add_shapeless({id, items, output})`. They match anywhere in the grid, and mirrored.
- A crafting table: call `open_crafting(3)` (from the script that handles using the table) for a 3 × 3 grid. **Craft Grid** sets the inventory's own grid (0 for none).
- Each cell takes one piece of an item: 1 of most items, or the item's `craft_unit` (Voxel World materials use a whole block's worth, 64).
- The **crafted** signal says what was made.

```silk
extends Node

on start:
    # a pickaxe: three planks across the top, two sticks down the middle
    Recipes.add_shaped({id: "wood_pick", shape: ["###", " | ", " | "], key: {"#": "planks", "|": "stick"}, output: {item: "wood_pick", count: 1}})
    Recipes.add_shapeless({id: "planks", items: ["wood"], output: {item: "planks", count: 4}})
```

## Recipe book

Next to the crafting grid there's a **📖 Recipes** button (turn it off with the InventoryScreen's **Recipe Book**). It
opens a list of every recipe in your game:

- What you can make right now comes first, then the rest, dimmed. Ingredients you're short of show in red.
- Click a recipe to see its shape, and to lay it into the grid from your inventory (what was in the grid goes back
  first). **Shift-click** lays in as many as you have.
- Recipes that need the 3 × 3 grid say "needs a crafting table" in the 2 × 2 inventory grid.
- Recipes made at a station (`Recipes.add` with a `station`, like the workbench, a mill or a press) are listed too,
  with where they're made and what they take.
- The search box finds recipes by what they make.

It reads the engine's Recipes, so every recipe your game adds shows up with nothing more to do. From a script:

```silk
$InventoryScreen.toggle_recipe_book()
var list = $InventoryScreen.recipe_list("pick")   # [{id, item, count, kind, station, needs, missing, fits, craftable}]
$InventoryScreen.fill_recipe("grid_wood_pick")     # true if it went into the grid
```

## Main menu and saved worlds

Make a scene for your title screen and add a **MainMenu** (🏠) to it, with your game's **Title**, and set it as the
project's main scene. It gives you:

- A title screen: **Singleplayer**, **Settings** (volume, mouse, view distance) and **Quit**.
- **Select World**: every saved world, last played first. Play (or double-click), Create New World, Rename, Delete.
- **Create New World**: a name, a **seed** (🎲 picks a random one; empty also means random) and settings: game mode,
  world type (standard, amplified, flat), how common structures are, and biome size, caves, ores and trees. Add your
  own with `add_setting` (a choice, slider, toggle or text box, in a group).

Playing a world opens **Game Scene** and keeps the chosen world as `"current_world"`. In the game scene:

```silk
var current = SaveData.get("current_world", None)
if current != None:
    save_key = "world:" + current.id        # each world keeps its own save (Delete removes it)
    var chosen = current.settings
    chosen.seed = current.seed
    $World.apply_settings(chosen)           # VoxelWorld: seed, world type and terrain settings
    if chosen.mode == "creative":
        $World.inventory = ""
```

Send players back with `Game.change_scene("scenes/menu.scene.json")` (for example from the pause menu's `quit`).
A camera turning slowly over a VoxelWorld behind the menu makes a block-game title screen.

```silk
$MainMenu.add_setting({id: "daylight", label: "Day length (minutes)", group: "World", kind: "slider", min: 5, max: 40, default: 20})
```

If your game used to keep one save under a single key, set **Import Save** to that key (and **Import Seed** to its
seed): the first time the menu opens with no worlds, that save becomes a world, so nothing is lost.

## Loading screen

Add a **LoadingScreen** (⏳) to your game scene and point **World** at your VoxelWorld (`../World` by default). It
covers the screen while the world is being built: your **Title**, what's loading (terrain, then shaders), a green
progress bar with the percentage and chunk count, and a tip. **Tips** is a list separated by `|`, and **Min Seconds**
is how long it stays up at least. When the world is ready it fades away and sends `finished`.

Hold your player still while it's up, and take the mouse back when it goes:

```silk
every frame:
    if $"../LoadingScreen".is_open:
        return

when $"../LoadingScreen".finished:
    Input.capture_mouse(True)
```

Call `open()` to show it again, for example after changing the world's settings.

## Pause menu

Add a **PauseMenu** (it covers the screen while it's open). Escape pauses the game and shows **Resume**, **Save game**, **Settings** and **Quit**. It also opens when the browser lets go of the mouse while the game had it (pressing Escape while playing does that).

- **Settings**: volume (sets the master volume), mouse sensitivity and view distance. They're saved and come back next time; `settings_changed` tells your game, so it can use them.
- **Save game** fires `save`; **Quit** fires `quit` (if nothing listens, the game's window closes).
- `open()`, `close()`, `is_open`, `set_settings({volume, sensitivity, view_distance})`.
- While it's open the game is paused (Game.paused); the menu itself keeps running.

```silk
extends CharacterBody3D

look_speed = 0.003

on start:
    when $"../PauseMenu".settings_changed (s):
        look_speed = 0.003 * s.sensitivity
        $"../World".view_distance = s.view_distance
    when $"../PauseMenu".save:
        print("save the game here")
```
