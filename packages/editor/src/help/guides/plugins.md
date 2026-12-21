# Plugins

<!-- keywords: plugin, plugins, add-on, addon, extension, mod, share, make a plugin, plugin.json -->

A plugin adds things to Spinneret: new node types, ready-made scripts and Help pages. It's an ordinary folder in your project, `plugins/<id>/`, so you can open and change anything in it. Open **🧩 Plugins** in the editor's top bar to:

- **turn plugins on or off** for this project (the game only loads the ones that are on);
- **Add** an official plugin, which copies it into your project as your own editable copy;
- make a **New plugin** from a working template;
- **Edit** a plugin's files.

Use a plugin's node types like any other: **+** in the Scene panel lists them.

## What's in a plugin

```
plugins/weather/
  plugin.json      name, version, what it adds
  main.ts          node types written in TypeScript
  rain.silk        or written as scripts (Silk or TypeScript)
  help/weather.md  pages for Help
```

`plugin.json`:

```json
{
  "id": "weather",
  "name": "Weather",
  "version": "1.0.0",
  "author": "You",
  "description": "Rain and snow.",
  "main": "main.ts",
  "nodes": { "Puddle": { "file": "puddle.silk" } },
  "help": ["help/weather.md"],
  "icons": { "Rain": "🌧" }
}
```

- **main**: a TypeScript module that lists node types with `definePlugin`. This suits node types that need Inspector properties of their own.
- **nodes**: node types written as scripts. `"Puddle": { "file": "puddle.silk" }` turns the Silk script `puddle.silk` (`extends Area2D`, say) into a node type called **Puddle**.
- **help**: Markdown pages that show in Help under **Plugins**.
- **icons**: an emoji for each node type in the Scene tree.

```ts
// plugins/weather/main.ts
import { Node2D, definePlugin } from "@engine/runtime";

class Rain extends Node2D {
  static readonly typeName = "Rain";
  strength = 1;
}

export default definePlugin({ nodes: [Rain], start: () => console.log("weather ready") });
```

## Using a plugin from Silk

Silk scripts use a plugin through its nodes. Find the node with `$`, then call its functions: `$World.dig_down(x, y, level)`.

If a plugin can't load (a typo in its code), the game still starts. The error names the plugin in Output, and its nodes are missing until it's fixed.
