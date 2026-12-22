# Inventory UI

<!-- keywords: hotbar, inventory screen, inventory ui, bag, backpack, slots, creative, item list, held item, selected slot, number keys, mouse wheel, drag items, stack, split stack, e key, open inventory -->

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
