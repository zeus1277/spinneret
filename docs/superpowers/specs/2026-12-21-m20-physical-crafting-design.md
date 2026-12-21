# M20 — Items, physical crafting, tool tiers (design)

**Why:** Zeus wants crafting like Lay of the Land's physical crafting, in his own way:
- one crafting table, not many stations;
- no Minecraft grid;
- you put items on a physical table, it previews what they make, and crafting plays a whimsical animation.

He also wants some ground to need higher-tier tools (for example a metal shovel). This milestone gives Voxel Valley a survival mode where you gather, craft better tools and dig deeper. Creative mode stays as it is now.

## Decisions (my calls; Zeus handed me the how)
- **Reuse the engine's survival kit:** `Items` (definitions), `Recipes` (inputs and outputs, with a station) and the `Inventory` node. They already exist from M14 and work in 3D too.
- **New official plugin "Workbench" (3D)**, which doesn't depend on Voxel World:
  - **Item models:** small voxel models, built from an item's definition (`model`: block, stick, ingot, pick, shovel or axe, plus `color`).
  - **ItemDrops** node: items lying in the world.
    - `spawn(item, count, at, velocity)` throws an item into the world. It falls, lands on whatever is solid below it (found with a physics raycast), then bobs and turns slowly.
    - `pick_up_near(position, radius, inventory)` collects nearby drops.
  - **Workbench** node, a voxel table with a collider:
    - `put(inventory, item, count)` lays items on the tabletop, where they show as models.
    - `take_all(inventory)` gives them back.
    - It shows a turning, see-through **preview** of what the items make, and the `preview_changed` signal fires when that changes.
    - `craft()` plays the animation: the items lift, spin into the middle, a puff, and the result pops up with a bounce. One batch is made per craft.
    - `looked_at(camera, reach, exclude)` tells a script whether you're aiming at the table.
  - **Recipe matching:** a recipe matches when every input is on the table in at least the needed amount and nothing on the table is unused. If several match, the most specific one (the most input items) wins.
  - The table uses recipes whose station is its own `station` ("workbench" by default).
- **Voxel World survival** (set **Inventory** to a node path; leave it empty for creative):
  - **Tool tiers:** every material needs a tool kind (shovel, pick, axe or any) and a tier. Hand is tier 0 and works for any kind. You dig with the best tool you carry, so there's no hotbar juggling.
    - Soft ground (dirt, sand, gravel, snow, clay) and wood: hand.
    - Stone, cobble, sandstone, brick and coal ore: tier 1 (wooden pick).
    - Iron ore: tier 2 (stone pick).
  - **Drops:** dug voxels go into the inventory (stone gives cobble, grass gives dirt, glass breaks to nothing). Building and shapes use up voxels from the inventory.
  - **Blueprints in survival** need every part before they can be placed. This is Zeus's "blueprints require those parts".
  - **Items for materials:** each material gets an item automatically (block model, its colour, stacks of 9,999 voxels).
  - **Ores:** new coal ore and iron ore, in pockets in the stone.
- **Demo:**
  - Voxel Valley starts in survival with a workbench and its recipes (planks, sticks, wood/stone/iron tools, iron ingots, glass, brick).
  - C switches between survival and creative.
  - F puts the selected item on the table, G takes everything back, and left click on the table crafts.
  - Z throws the selected item, and walking over drops picks them up.

## Not now
- Placing new workbenches from an item (the demo has one).
- Item icons in a 2D inventory screen (the HUD lists items as text).
- Durability, smelting time, and machines (M21).
