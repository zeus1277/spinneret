# Survival

## How do I give the player an inventory?
<!-- keywords: inventory, backpack, items, pick up, collect, slots, stack, chest -->
Add an **Inventory** node as a child of the player. Set **Size** (how many slots), and optionally **Start With**, like `wood: 5`. Then add and remove items from scripts. Define your items once, so each knows how many fit in a slot.

```ts
import { Area2D, Items, Inventory } from "@engine/runtime";

// On a log lying on the ground (an Area2D)
export default class Pickup extends Area2D {
  item = "wood";
  amount = 1;

  _ready() {
    Items.define({ id: "wood", name: "Wood", maxStack: 50 });
    this.bodyEntered.connect((body) => {
      const bag = body.getNode<Inventory>("Inventory");
      if (!bag) return;
      if (bag.add(this.item, this.amount) === 0) this.queueFree(); // it all fit
    });
  }
}
```

`add` returns how many didn't fit, so a full backpack never eats items.

## How do I show what's in the inventory?
<!-- keywords: inventory ui, hud, item count, show items, inventory screen -->
Listen for `changed` and redraw. Here a Label lists everything:

```ts
import { Label, Inventory, Items } from "@engine/runtime";

export default class BagText extends Label {
  _ready() {
    const bag = this.getNode<Inventory>("../../Player/Inventory")!;
    const show = () => {
      this.text = bag.slots
        .filter((s) => s !== null)
        .map((s) => `${Items.get(s!.item).name} × ${s!.count}`)
        .join("\n");
    };
    bag.changed.connect(show);
    show();
  }
}
```

## How do I save the inventory?
<!-- keywords: save inventory, load inventory, keep items -->
```ts
SaveData.set("bag", bag.toJSON()); // save
bag.load(SaveData.get("bag", { slots: [] })); // load
```

## How do I let the player craft things?
<!-- keywords: crafting, recipe, craft, workbench, make items, crafting menu -->
Add recipes once, then craft from the player's inventory. `craft` only works when the inputs are there and the result fits, and it changes nothing otherwise.

```ts
import { CharacterBody2D, Input, Inventory, Recipes } from "@engine/runtime";

export default class Crafter extends CharacterBody2D {
  _ready() {
    Recipes.add({ id: "planks", inputs: { wood: 1 }, outputs: { plank: 4 } });
    Recipes.add({ id: "wall", inputs: { plank: 2 }, outputs: { wall: 1 } });
  }

  _process() {
    const bag = this.getNode<Inventory>("Inventory")!;
    if (Input.isActionJustPressed("craft")) {
      if (!Recipes.craft("planks", bag)) console.log("you need wood");
    }
  }
}
```

`Recipes.available(bag)` lists everything the player can make right now, which is handy for a crafting menu.

## How do I make a furnace that smelts over time?
<!-- keywords: furnace, smelt, kiln, anvil, crafting station, cook, timed crafting, ore -->
Add a **CraftingStation** node and set its **Station** to `furnace`. Give recipes `station: "furnace"` and a `time` in seconds. `start` takes the inputs straight away, and the results arrive when the time is up.

```ts
import { Area2D, CraftingStation, Inventory, Recipes } from "@engine/runtime";

// On the furnace: smelt whenever the player walks up with ore
export default class Furnace extends Area2D {
  _ready() {
    Recipes.add({ id: "iron_bar", inputs: { iron_ore: 2, coal: 1 }, outputs: { iron_bar: 1 }, station: "furnace", time: 3 });
    const station = this.getNode<CraftingStation>("Station")!;
    station.crafted.connect((id) => console.log("made", id));
    this.bodyEntered.connect((body) => {
      const bag = body.getNode<Inventory>("Inventory");
      if (bag) station.start("iron_bar", bag);
    });
  }
}
```

Show `progress` (0 to 1) on a ProgressBar while it works.
