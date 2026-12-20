# Scenes, autoloads & saving

## Changing scenes

```ts
import { Game } from "@engine/runtime";

await Game.changeScene("scenes/level2.scene.json"); // go to another level
await Game.reloadScene();                           // try again
```

The swap happens between frames, so it's safe to call from `_process`. Set the game's first scene in **⚙ Project → General → Main scene**. A title screen is a good choice.

## Spawning

```ts
const enemy = (await Game.instantiate("scenes/enemy.scene.json")) as Node2D;
enemy.position.set(200, 80);
Game.currentScene?.addChild(enemy);
```

Spawned nodes get `_ready`, and their physics, on the next frame.

## Autoloads

Autoloads stay loaded while scenes change. Use them for score, settings, music and the player's inventory. Add one in **⚙ Project → Autoload** (a script or a scene) and give it a name.

```ts
// scripts/Global.ts
import { Node } from "@engine/runtime";
export default class Global extends Node {
  coins = 0;
}
```

Then, from any other script:

```ts
const global = Game.autoload<Global>("Global")!;
global.coins++;
```

## Saving

```ts
import { SaveData } from "@engine/runtime";

SaveData.set("best", 12.4);
const best = SaveData.get("best", 0);   // 0 if nothing saved yet
SaveData.set("unlocked", ["level1", "level2"]);
```

Values are saved as JSON, separately for each game. See [SaveData](help:ref-SaveData).

## Pausing

`Game.paused = true` stops every **pausable** node and physics. Nodes with **Process Mode** `always` keep running, and `whenPaused` nodes run only while paused (menus). See [UI](help:guide-ui).
