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
