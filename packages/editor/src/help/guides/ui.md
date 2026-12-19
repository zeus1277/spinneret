# UI

UI nodes ([Label](help:ref-Label), [Button](help:ref-Button), [Panel](help:ref-Panel), [ProgressBar](help:ref-ProgressBar)) are drawn on top of the game and don't move with the camera.

- **Anchor**: which part of the screen it sticks to (top-left, top, center, bottom, …).
- **Offset**: how far from that spot.
- Put Labels inside a Panel to give them a background. Children are placed inside their parent.

```ts
import { Panel, Label, Button, Game } from "@engine/runtime";

export default class Hud extends Panel {
  coins = 0;

  _ready() {
    this.getNode<Button>("Restart")!.pressed.connect(() => Game.reloadScene());
  }

  addCoin() {
    this.coins++;
    this.getNode<Label>("Score")!.text = `Coins: ${this.coins}`;
  }
}
```

## Pause menus

Set the menu's **Process Mode** to `whenPaused` and hide it. Then:

```ts
if (Input.isActionJustPressed("pause")) { // add a "pause" action in ⚙ Project → Input Map
  Game.paused = !Game.paused;
  menu.visible = Game.paused;
}
```

The node running that check needs **Process Mode** `always`, so it still hears the key while paused.
