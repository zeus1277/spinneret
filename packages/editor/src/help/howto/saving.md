# Saving & loading

## How do I save a high score?
<!-- keywords: best score, record, leaderboard, highscore -->
```ts
import { SaveData } from "@engine/runtime";

const best = SaveData.get("best", 0);
if (score > best) SaveData.set("best", score);
```

It's still there after closing the game. Pixel Hop saves its best time like this.

## How do I save the player's progress?
<!-- keywords: save game, unlocked levels, save file, continue game -->
Save a plain object. Anything JSON can hold works:

```ts
SaveData.set("progress", { level: 3, coins: 120, unlocked: ["level1", "level2", "level3"] });

const progress = SaveData.get("progress", { level: 1, coins: 0, unlocked: ["level1"] });
await Game.changeScene(`scenes/level${progress.level}.scene.json`);
```

## How do I save settings like volume?
<!-- keywords: options, preferences, config, remember settings -->
```ts
SaveData.set("settings", { volume: 0.5, shake: true });
const settings = SaveData.get("settings", { volume: 1, shake: true });
```

Load them in an autoload's `_ready` so they apply from the start.

## How do I check if there's a saved game?
<!-- keywords: continue button, has save, new game -->
`SaveData.has("progress")`. Show a **Continue** button only when it's true.

## How do I delete the save?
<!-- keywords: reset progress, new game, clear save, erase -->
`SaveData.remove("progress")` forgets one thing. `SaveData.clear()` forgets everything this game saved.

## How do I keep data between scenes without saving it?
<!-- keywords: global variables, share data, carry over, persist between levels -->
Use an **autoload**: it stays alive while scenes change.

```ts
// scripts/Global.ts, added in ⚙ Project → Autoload as "Global"
import { Node } from "@engine/runtime";
export default class Global extends Node {
  coins = 0;
  lives = 3;
}
```

Then, from any script:

```ts
const g = Game.autoload<Global>("Global")!;
g.coins += 1;
```

## How do I save a file into my project from the game?
<!-- keywords: write file, save file, project file, level editor, export, save level, save design, ProjectFiles -->
While the game is played from the editor (Play, or the desktop app), **ProjectFiles** can save files into your
project folder, for example a level you made in the game, or a building. An exported game has no project folder:
check `canWrite` first.

```ts
import { ProjectFiles } from "@engine/runtime";

if (ProjectFiles.canWrite) {
  await ProjectFiles.writeText("levels/level1.json", JSON.stringify(level));
  const text = await ProjectFiles.readText("levels/level1.json"); // null if it isn't there
}
```

The file shows up in the Files panel. Paths are inside the project, and folders are made as needed. To keep things
for the player instead (progress, settings), use **SaveData**: it works in exported games too.
