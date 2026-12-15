# three-engine

A Godot-style game engine built on three.js.

## Run the editor

```bash
npm install
npm run dev                                   # opens the "Crate Push" demo in examples/spinning-cube
ENGINE_PROJECT=/path/to/your/game npm run dev # open another project
```

Open http://localhost:5173. Panels: **Scene** (node tree, ＋ to add, 🗑 to delete), **Viewport** (W move, E rotate, R scale, F focus, drag to orbit), **Inspector**, **FileSystem** (double-click a scene to open it).
**Ctrl/Cmd+S** saves, **F5 / ▶ Play** runs the scene in a new tab, **Ctrl/Cmd+Z** undoes, **Ctrl/Cmd+Shift+Z** redoes. Delete or Backspace removes the selected node. Cameras and lights show as small icons in the viewport you can click.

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
