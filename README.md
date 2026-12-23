# Spinneret

A Godot-style game engine built on three.js, with its own easy scripting language, **Silk** (`.silk`). TypeScript works too.

## Run the editor

```bash
npm install
npm run dev
```

Open http://localhost:5173. The **Project Manager** opens first: the first time, it asks whether you're making a **2D** or **3D** game, then creates the project in a `Game Projects` folder next to this repo (set `ENGINE_PROJECTS_DIR` to put it elsewhere). After that it lists your projects. **⌂** in the editor's top-left goes back to it. Two demos to try: **Pixel Hop** (`examples/platformer-2d`, 2D) and **Crate Push** (`examples/spinning-cube`, 3D) — copy them into `Game Projects`, or run `ENGINE_PROJECT=examples/platformer-2d npm run dev`. Panels: **Scene** (node tree, ＋ to add, 🗑 to delete), **Viewport** (W move, E rotate, R scale, F focus, drag to orbit), **Inspector**, **FileSystem** (double-click a scene to open it).
**Ctrl/Cmd+S** saves, **F5 / ▶ Play** runs the scene in a new tab, **Ctrl/Cmd+Z** undoes, **Ctrl/Cmd+Shift+Z** redoes. Delete or Backspace removes the selected node. Cameras and lights show as small icons in the viewport you can click.

## Desktop app

Download Spinneret for Windows or Mac (Apple silicon) from this repo's **Releases**. It updates itself: when a new version is out, it shows a pop-up when you open it.

To work on the app itself: `npm run desktop` (needs Rust). A release is `npm run release 0.3.0 -- "What's new"` then `git push && git push --tags`; GitHub Actions builds the installers.

## Help (F1)

Press **? Help** or **F1** in the editor. Type what you want to do (`pause`, `double jump`, `save score`, `camera shake`, `enemy`) and every place in Help that covers it comes up, grouped by page, recipes first. Clicking a result jumps to that exact spot with your words highlighted.

- Similar words count too: `freeze` finds pause, `retry` finds restart, and `pausing` finds pause.
- With several words, results have to match all of them.
- Typos get a "Did you mean…?".

Help contains:

- **How do I…**: 92 short recipes with copyable code for game flow (pause, menus, levels, fades), player movement, camera, health/damage/enemies, level objects (coins, doors, checkpoints, moving platforms), HUD, sound, saving, timing and randomness, controls and 3D. Things the engine can't do yet say **Not yet** and give a workaround.
- **Guides**: 14 longer walkthroughs, 2D first.
- **Scripting API** and **Nodes**: a reference page for every node type and API, with every property, method and signal. The **?** next to a node's type in the Inspector opens its page.

Tests keep Help honest: every node type and Inspector property must be documented, every link must work, and every code example may only import and call things the engine really has.

## 2D

2D projects open on the **▦ 2D** view: scroll to zoom, right/middle-drag (or Space+drag) to pan, click to select, drag to move (snaps to whole pixels; hold Alt for free), the corner square scales, the dot rotates (Shift snaps to 15°). Drag a `.png` from FileSystem into the view to make a **Sprite2D**.

- **Node2D** — position/rotation/scale in pixels, y pointing down (like Godot). `zIndex` draws on top; `ySort` on a parent draws lower children in front (top-down games).
- **Sprite2D** — an image, or one frame of a sprite sheet (`hframes`, `vframes`, `frame`), with `flipH`, `flipV` and a `modulate` tint. Thousands of sprites are drawn in a handful of batched draw calls.
- **Camera2D** — mark it `current`; put it under the player to follow them. `zoom`, `smoothing`, and `limitLeft/Top/Right/Bottom` to stay inside the level.
- **Pixel-perfect**: `project.json` → `"display": { "width": 320, "height": 180, "stretch": "pixel" }` draws at 320×180 and scales up by whole numbers so pixels stay sharp (`"fit"` for smooth scaling, `"none"` for 1:1).
- **Physics**: **StaticBody2D** (ground, walls), **RigidBody2D** (falls, bounces), **CharacterBody2D** (you move it), **Area2D** (triggers), each with **CollisionShape2D** children (rect, circle, capsule).

```ts
import { CharacterBody2D, Input } from "@engine/runtime";

export default class Player extends CharacterBody2D {
  _physicsProcess(delta: number) {
    this.velocity.y += 720 * delta;                                  // gravity
    this.velocity.x = Input.getAxis("move_left", "move_right") * 95;
    if (Input.isActionJustPressed("jump") && this.isOnFloor()) this.velocity.y = -265;
    this.moveAndSlide(delta);
  }
}
```

Area2D: `coin.bodyEntered.connect((body) => ...)`. Remove a node with `this.queueFree()`.

## FileSystem

Folders open and close. **📁＋** makes a folder (inside the selected one), **✎** or F2 renames, and you can drag files and folders onto other folders to move them. Scenes, sprite sheets and `project.json` are updated automatically so nothing breaks. Drag files from Finder onto a folder to copy them in.

## Pixel editor

**🎨＋** in FileSystem makes a new sprite (e.g. 16×16) and opens it in a tab; double-click any `.png` to edit it.

- Tools: pencil **B**, eraser **E** (or right-click with any tool), line **L**, rectangle **R** (Shift = filled), fill **G**, eyedropper **I**. Scroll to zoom; **Cmd/Ctrl+Z** undoes.
- Palette (click to pick, **＋** adds the current color, right-click removes), layers (show/hide, reorder, double-click to rename), frames (add, duplicate, delete, onion skin, **, .** to step).
- **Animations**: name a range of frames (idle 1–1, run 2–3 at 10 fps…) and preview it.
- **Save** (Cmd/Ctrl+S) writes `name.pixel` (your layers and frames), `name.png` (all frames in a row) and `name.sprite.json` (the animations). The scene updates right away.

## AnimatedSprite2D

Drag a `.sprite.json` into the 2D view, or set **Sprite Frames** in the Inspector. Pick the **Animation**, tick **Autoplay**, or from a script:

```ts
const sprite = this.getNode<AnimatedSprite2D>("Sprite")!;
sprite.play("run");                         // switching to the one already playing doesn't restart it
sprite.animationFinished.connect((name) => ...);  // for animations that don't loop
```

## Tilemaps

Levels are painted from a **tileset**: one image of square tiles plus a `.tileset.json` that says which tiles are solid and how terrains join up.

1. **Make a tileset.** Select a `.png` of tiles in FileSystem and click **🧱＋** (it asks for the tile size, e.g. `16x16`). The tileset opens in a tab:
   - Click a tile to select it, double-click (or tick **Solid**) to make it collide — solid tiles get a red mark.
   - **Terrains** (＋) let one brush paint grass, stone, water… with the right edges and corners chosen for you. If your sheet uses the common 4×4 block layout, select its top-left tile and click **Fill from 4×4 block**. Otherwise, for each tile tick **in <terrain>** and toggle which sides (**N E S W**) it connects on.
   - **Save** (Cmd/Ctrl+S). Open maps update right away.
2. **Paint.** Drag the `.tileset.json` into the 2D view (or add a **TileMapLayer** and set its **Tile Set**). With the layer selected, a dock shows the palette, the terrains and the tools: paint **D**, rectangle **R**, bucket fill **B**, erase **E** (or Shift+right-click), pick **I**, select **Esc**. Each stroke is one undo step.
3. **Play.** Solid tiles become physics colliders automatically (neighbouring tiles are merged into a few big boxes), so CharacterBody2D can stand on them. Use several layers for background, level and decoration.

From a script:

```ts
const level = this.getNode<TileMapLayer>("../Level")!;
const cell = level.globalToMap(this.globalPosition); // which cell am I standing in?
level.eraseCell(cell.x, cell.y + 1);   // break the block below
level.setTerrain(4, 9, 0);             // paint terrain 0 (neighbours re-tile)
level.isSolid(4, 9);                   // true
```

## Animation

**AnimationPlayer: keyframe anything.** Add an **AnimationPlayer** and select it. The **Animation panel** opens under the scene view and stays open while you select other nodes.

1. Click **＋** to make an animation, then set its **Length**, **Loop** and **Autoplay**.
2. Move the playhead by clicking the ruler. Select a node, change a property in the Inspector, and click **🔑** next to it. That adds a key at the playhead. Any property can be keyed: position, rotation, scale, modulate, frame, visible…
3. Drag ◆ keys to retime them (they snap to 0.05 s; hold Alt for no snapping). Click a key to change its value or its easing to the next key. **Delete** removes a key and **Space** previews.

Scrubbing and previewing only show the animation. Saving keeps your real values, and closing the panel (✕) puts them back.

```ts
const anim = this.getNode<AnimationPlayer>("AnimationPlayer")!;
anim.play("open");
anim.animationFinished.connect((name) => console.log(name, "done"));
```

**Blender animations.** A `.glb` with actions shows them in **ModelInstance3D → Animation**. Tick **Autoplay** or call `model.play("Run")`; switching clips cross-fades.

**AnimationTree: a state machine for animations.** Add an **AnimationTree** and set its **Target** to what plays the animations: an AnimationPlayer, AnimatedSprite2D or ModelInstance3D. Select it to open the **State Machine panel**:

- double-click to add a state and pick its animation (the green one is where it starts)
- **Shift+drag** from one state to another to add a transition, then give it a condition like `moving`, `!moving` or `onFloor && moving`, and/or tick **At end** to wait for the animation to finish
- drag from **Any state** for transitions that can happen from anywhere (like getting hurt)

Your script only flips parameters; the graph picks the animation:

```ts
const tree = this.getNode<AnimationTree>("AnimationTree")!;
tree.set("onFloor", this.isOnFloor());
tree.set("moving", Math.abs(this.velocity.x) > 1);
```

Pixel Hop uses both: the hero's idle/run/jump come from an AnimationTree, and the coins bob with an AnimationPlayer. It also has a title screen, a `Global` autoload that saves your best time, and coins that burst into particles.

## Scenes, spawning and autoloads

A game is many scenes: a title screen, levels, a bullet, an explosion. From a script:

```ts
await Game.changeScene("scenes/level2.scene.json");    // swap the whole level
await Game.reloadScene();                              // start this level over
const fx = await Game.instantiate("scenes/sparkle.scene.json"); // spawn a copy of a scene
fx.position.set(x, y);
Game.currentScene?.addChild(fx);                       // it gets _ready and physics automatically
```

**Autoloads** are scripts or scenes that are always loaded, whatever scene is running. They're good for score, settings and music. Add them in **⚙ Project → Autoload**, then reach one from any script with `Game.autoload<Global>("Global")` or `this.getNode("/root/Global")`. **⚙ Project → General** sets the **main scene**. **▶ Play** (F5) starts there, and **▶ Scene** (F6) runs just the scene you're editing.

## Pausing

`Game.paused = true` stops physics and every node whose **Process Mode** is pausable (the default). Set a pause menu to `whenPaused` so it only runs while paused, and set music or a pause-key listener to `always`.

## Save data

```ts
SaveData.set("best", 12.4);            // survives closing the game
const best = SaveData.get("best", 0);  // 0 if nothing saved yet
```

Values are stored as JSON, separately for each game, in the browser's storage. If the browser blocks storage, they last until the game closes.

## Output and Assets

The panel under the scene view has tabs:

- **Output** shows everything your game prints (`console.log`, warnings, errors, script crashes) while you play. Repeated lines are counted, and you can filter to warnings or errors. A red badge appears when an error arrives while you're on another tab.
- **Assets** is a grid of your project's files with thumbnails. Search it, filter by kind (images, sprites, tilesets, scenes, models, sounds, scripts), drag things into the scene, double-click to open, and ▶ to hear a sound.
- **Animation** and **State Machine** appear here when you select an AnimationPlayer or AnimationTree.

Click the open tab (or ▾) to fold the panel away.

## Particles

**Particles2D** and **Particles3D** make sparks, dust, smoke and fireflies. Set **Amount** and **Lifetime**, then:

- **Direction** and **Spread** for where particles head, **Speed Min/Max**, **Gravity** and **Damping** for how they move;
- **Size**, **Scale Start/End**, **Color Start/End** and **Fade Out** for how they look, plus a **Texture** if you want one;
- **Blend**: `add` for glows;
- **Angle**/**Spin** to rotate particles, and **Hframes**/**Vframes** + **Animate** for flipbook textures.

**Explosiveness 1** fires them all at once. **One Shot** fires a single burst and then emits `finished`, which is handy for removing the effect. Particles preview live in the editor. They stay in the world when the emitter moves unless you tick **Local Coords**.

## 3D environment

Add a **WorldEnvironment** to a 3D scene for:

- a gradient **sky** (or a plain color),
- **ambient** light and **fog**,
- **tone mapping** (ACES / AgX) and **exposure**,
- **bloom**, the glow on bright things.

Turn on **Shadows** on a DirectionalLight3D or OmniLight3D. Meshes and models cast and receive shadows by default; switch that off per mesh with **Cast Shadow** / **Receive Shadow**. Crate Push shows all of it.

## Prefabs (reusable scenes)

Select a node and press **📦** in the Scene panel to save it (and everything under it) as its own scene file. The node becomes a 🔗 copy of that file. Drag any `.scene.json` from FileSystem onto the Scene panel to drop in another copy. Edit the original (double-click 🔗) and every copy picks up the change next time the scene opens.

## 3D models

Drag `.glb` / `.gltf` files (e.g. exported from Blender) from Finder onto the FileSystem panel or straight onto the viewport. They're copied into `assets/` and added as a **ModelInstance3D**. You can switch a node's model from the Inspector.

## Scripts

A script is a TypeScript class that extends a node type. Select a node and press **New** next to the Inspector's **Script** field to create one, or **Edit** to open it. Scripts open in tabs next to **3D** with highlighting, error underlines and autocomplete for the engine (type `this.` to see what a node can do). **Cmd/Ctrl+S** saves the script; **Play** saves everything first.

```ts
import { MeshInstance3D } from "@engine/runtime";

export default class Spin extends MeshInstance3D {
  speed = 1;
  _ready() {}                       // once, when the scene starts (children first)
  _process(delta: number) {         // every frame, delta in seconds
    this.rotation.y += this.speed * delta;
  }
  _physicsProcess(delta: number) {} // fixed 60 times per second
}
```

If a script throws, the error shows on screen and only that node's script stops.

## Physics

Add a **StaticBody3D** (floors, walls) or **RigidBody3D** (things that fall and get pushed), then give it a **CollisionShape3D** child (box, sphere or capsule — shown as a cyan outline). In a script on a RigidBody3D:

```ts
this.applyImpulse([0, 5, 0]);   // jump
this.linearVelocity.x;          // current speed
```

Physics is only downloaded by games that use it.

## Input

Name your controls in **⚙ Project → Input Map** (e.g. `jump` = Space or gamepad A), then in scripts:

```ts
import { Input } from "@engine/runtime";
if (Input.isActionJustPressed("jump")) { ... }
const dir = Input.getVector("move_left", "move_right", "move_forward", "move_back");
```

Keyboard, mouse and gamepads all work. New projects start with `move_*`, `jump` and `ui_accept`.

## UI

Add **Label**, **Button**, **Panel** or **ProgressBar** nodes. They sit on top of the 3D view: pick an **Anchor** (corner, edge or center) and nudge with **Offset** (pixels). Put Labels inside a Panel for a HUD (give the Panel a Size). In scripts:

```ts
this.getNode<Label>("../HUD/Score")!.text = "Score: 10";
this.getNode<Button>("../Start")!.pressed.connect(() => this.startGame());
```

## Audio

Drop `.mp3` / `.ogg` / `.wav` files in (they become **AudioPlayer** nodes), or use **AudioPlayer3D** for sounds that get louder as the camera gets close. Tick **Autoplay** for music, or call `this.getNode<AudioPlayer>("JumpSound")!.play()`. Browsers only allow sound after the player clicks or presses a key; the engine waits for that automatically.

## Export

```bash
npm run export -- examples/spinning-cube out/web
```

Produces a static site (`index.html` + `engine/` + `scenes/` + `assets/`) you can host anywhere.

## Project layout

```
my-game/
  project.json        { "name": "My Game", "mainScene": "scenes/main.scene.json" }
  scenes/*.scene.json
  scripts/*.ts
  assets/
```

## Tests

```bash
npm test
```

## License

MIT. See [LICENSE](LICENSE).
