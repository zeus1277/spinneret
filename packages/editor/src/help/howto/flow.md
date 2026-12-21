# Game flow: pause, menus, levels

## How do I pause the game?
<!-- keywords: freeze, stop time, pause button, pause key, halt -->
Set `Game.paused`. Physics stops, and so does every node whose **Process Mode** is *pausable* (the default).

```ts
import { Node, Input, Game } from "@engine/runtime";

export default class PauseKey extends Node {
  _ready() {
    this.processMode = "always"; // keep listening while paused
  }

  _process() {
    if (Input.isActionJustPressed("pause")) Game.paused = !Game.paused;
  }
}
```

Add a `pause` action (e.g. Escape and P) in **⚙ Project → Input Map**. Put this script on any node, such as the HUD or an autoload.

## How do I make a pause menu?
<!-- keywords: pause screen, resume button, options menu -->
1. Add a **Panel** called `PauseMenu` with a **Button** `Resume` and a **Button** `Quit` inside it.
2. Set the Panel's **Process Mode** to `whenPaused` and untick **Visible**.
3. Attach this script to the Panel:

```ts
import { Panel, Button, Input, Game } from "@engine/runtime";

export default class PauseMenu extends Panel {
  _ready() {
    this.processMode = "always";
    this.getNode<Button>("Resume")?.pressed.connect(() => this.toggle(false));
    this.getNode<Button>("Quit")?.pressed.connect(() => {
      Game.paused = false;
      void Game.changeScene("scenes/title.scene.json");
    });
  }

  _process() {
    if (Input.isActionJustPressed("pause")) this.toggle(!Game.paused);
  }

  toggle(paused: boolean) {
    Game.paused = paused;
    this.visible = paused;
  }
}
```

## How do I keep music playing while the game is paused?
<!-- keywords: process mode always, background music pause -->
Set the music node's **Process Mode** to `always` in the Inspector. Everything else stops, and it keeps going.

## How do I restart the level?
<!-- keywords: try again, reload, retry, respawn level, reset scene -->
```ts
import { Game } from "@engine/runtime";

await Game.reloadScene();
```

Autoloads (score, settings) are kept. Everything in the level starts fresh.

## How do I go to the next level?
<!-- keywords: change scene, load level, level 2, next stage -->
```ts
await Game.changeScene("scenes/level2.scene.json");
```

To work out the next level from the current one, keep a list in an autoload:

```ts
import { Node, Game } from "@engine/runtime";

export default class Levels extends Node {
  list = ["scenes/level1.scene.json", "scenes/level2.scene.json", "scenes/level3.scene.json"];

  next() {
    const i = this.list.indexOf(Game.currentScenePath);
    void Game.changeScene(this.list[i + 1] ?? "scenes/win.scene.json");
  }
}
```

## How do I make a title screen?
<!-- keywords: main menu, start screen, start button, menu screen -->
1. Make `scenes/title.scene.json` with a background, a **Label** for the name and a **Button** `Play`.
2. Set it as the **Main scene** in **⚙ Project → General**.
3. Attach this script to the scene's root:

```ts
import { Node2D, Button, Input, Game } from "@engine/runtime";

export default class Title extends Node2D {
  _ready() {
    this.getNode<Button>("Play")?.pressed.connect(() => this.start());
  }

  _process() {
    if (Input.isActionJustPressed("ui_accept")) this.start(); // Enter / Space / gamepad A
  }

  start() {
    void Game.changeScene("scenes/level1.scene.json");
  }
}
```

Pixel Hop's title screen is a working example.

## How do I make a game over screen?
<!-- keywords: game over, lose, death screen, you died, try again screen -->
The simplest way is a separate scene with a **Button** that goes back:

```ts
// When the player runs out of health:
await Game.changeScene("scenes/gameover.scene.json");
```

```ts
import { Node2D, Button, Game } from "@engine/runtime";

export default class GameOver extends Node2D {
  _ready() {
    this.getNode<Button>("Retry")?.pressed.connect(() => Game.changeScene("scenes/level1.scene.json"));
    this.getNode<Button>("Menu")?.pressed.connect(() => Game.changeScene("scenes/title.scene.json"));
  }
}
```

To show it on top of the level instead, use a hidden **Panel** with **Process Mode** `whenPaused`, then set `Game.paused = true` and make the panel visible.

## How do I make a level select menu?
<!-- keywords: choose level, world map, level buttons -->
Give each **Button** the level as its name, then:

```ts
import { Node2D, Button, Game } from "@engine/runtime";

export default class LevelSelect extends Node2D {
  _ready() {
    for (const child of this.children) {
      if (child instanceof Button) child.pressed.connect(() => Game.changeScene(`scenes/${child.name}.scene.json`));
    }
  }
}
```

To lock levels, save which ones are done ([How do I save progress?](help:howto-saving)) and hide the buttons for the rest.

## How do I fade the screen between scenes?
<!-- keywords: transition, fade out, fade in, black screen, wipe, scene transition -->
Give `changeScene` a fade:

```ts
import { Game } from "@engine/runtime";

await Game.changeScene("scenes/level2.scene.json", { fade: 0.6 }); // 0.3 s out, 0.3 s in, through black
await Game.reloadScene({ fade: 0.4, color: "#ffffff" }); // a white flash
```

It keeps fading even while the game is paused. For a custom wipe, tween your own **Panel** in an autoload (see [Tweens](help:ref-Tween)).

Then call `Game.autoload<Fader>("Fader")?.goTo("scenes/level2.scene.json")`.

## How do I quit the game?
<!-- keywords: exit, close game -->
Browser games can't close their own tab. Send the player back to the title screen instead: `Game.changeScene("scenes/title.scene.json")`. (The desktop app, coming later, will be able to quit.)

## How do I make something happen when the game starts?
<!-- keywords: start, init, setup, begin, on load -->
Put it in `_ready()` of the main scene's root script. For anything that should happen once per launch, whatever scene starts first, use an **autoload**'s `_ready()`.

## How do I see collision shapes and FPS while testing?
<!-- keywords: debug, fps, frame rate, hitbox view, show collisions, performance, node count, f3 -->
While playing from the editor, press **F3**. You get the frames per second, how many nodes are running, the current scene, and every collision shape outlined (green; one-way platforms blue). Press F3 again to hide it. Exported games don't have it.

## How do I make a script for the whole level?
<!-- keywords: level script, level blueprint, scene script, root script, whole level, level rules -->
Press **📜** at the top of the Scene panel (or **Scene → Level script**). It makes a Silk script on the scene's top node and opens it. That's the level script, the place for things about the whole level: starting its music, spawning enemies, its rules, winning and losing. If the level already has one, 📜 opens it.

## How do I try the example games?
<!-- keywords: examples, example games, sample projects, demo, learn from examples, wild isle, deep dig, iso camp -->
Go back to your projects (⌂, or **File → Back to projects**). Under **Examples**, click one. You get your own copy in your projects folder, so play it, read its scripts and change anything; the original stays as it was.
