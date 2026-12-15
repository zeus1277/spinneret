# three-engine

A Godot-style game engine built on three.js.

## Run the editor

```bash
npm install
npm run dev                                   # opens examples/spinning-cube
ENGINE_PROJECT=/path/to/your/game npm run dev # open another project
```

Open http://localhost:5173. Panels: **Scene** (node tree, ＋ to add, 🗑 to delete), **Viewport** (W move, E rotate, R scale, F focus, drag to orbit), **Inspector**, **FileSystem** (double-click a scene to open it).
**Ctrl+S** saves, **F5 / ▶ Play** runs the scene in a new tab.

## Scripts

A script is a TypeScript class that extends a node type. Attach it in the Inspector's **Script** field.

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
