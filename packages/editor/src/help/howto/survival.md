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
<!-- keywords: inventory ui, hud, item count, show items, inventory screen, hotbar -->
For a ready-made hotbar and Minecraft-style inventory screen (E to open, drag stacks, a creative item list), turn on the **Inventory UI** plugin in the Plugins menu and add its **Hotbar** and **InventoryScreen** nodes.

To draw your own, listen for `changed` and redraw. Here a Label lists everything:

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

## How do I add health, hunger or stamina?
<!-- keywords: health, hunger, stamina, thirst, oxygen, stat, starving, health bar, regen -->
Add a **Stat** node for each one, as a child of the player. Set **Max**, **Value** and **Regen**. A negative regen drains it over time, which is how hunger works. Change it from scripts and it always stays between 0 and Max.

```ts
import { CharacterBody2D, Stat } from "@engine/runtime";

// Children: a Stat named "Health" (Max 10) and one named "Hunger" (Max 100, Regen -1)
export default class Survivor extends CharacterBody2D {
  _ready() {
    const health = this.getNode<Stat>("Health")!;
    const hunger = this.getNode<Stat>("Hunger")!;
    hunger.emptied.connect(() => (health.regen = -0.5)); // starving hurts
    hunger.changed.connect((v) => {
      if (v > 0) health.regen = 0;
    });
    health.emptied.connect(() => console.log("game over"));
  }

  eat(food: number) {
    this.getNode<Stat>("Hunger")!.value += food;
  }
}
```

For a health bar, set a ProgressBar's value to `health.fraction` (0 to 1) whenever `changed` fires.

## How do I add day and night?
<!-- keywords: day night, time of day, night, sunset, sunrise, darkness, clock, day cycle -->
Add a **DayNightCycle** node to the scene and set **Day Length** in seconds. It tints the whole world: bright days, warm evenings and dark blue nights. Add PointLight2D torches and they'll glow at night. Its signals tell scripts when things change.

```ts
import { Node2D, DayNightCycle } from "@engine/runtime";

export default class Night extends Node2D {
  _ready() {
    const sky = this.getNode<DayNightCycle>("DayNight")!;
    sky.sunset.connect(() => console.log("monsters come out"));
    sky.sunrise.connect(() => console.log("safe again"));
    sky.newDay.connect((day) => console.log("day", day));
  }
}
```

Set **Time** to choose when the game starts: 0.25 is 6 am, 0.5 is noon.
