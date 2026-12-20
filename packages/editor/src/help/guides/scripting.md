# Scripting basics

Scripts live in `scripts/` and are written in **Silk**, Spinneret's own easy language (see [Silk](help:guide-silk)), or in **TypeScript**. Every example below has a tab for each. A script **extends a node type**; attach it to a node of that type with **Script → New** in the Inspector (the small **TS** button makes a TypeScript one). The code editor knows the whole engine: hover anything for its docs, and type `this.` to see what's available.

```ts
import { Node2D } from "@engine/runtime";

export default class Spinner extends Node2D {
  speed = 90; // degrees per second

  // Once, when the scene starts.
  _ready() {
    console.log("I'm", this.name);
  }

  // Every frame. delta = seconds since the last frame.
  _process(delta: number) {
    this.rotationDegrees += this.speed * delta;
  }
}
```

## The lifecycle

- `_ready()`: once, after its children are ready. Look up nodes and connect signals here.
- `_process(delta)`: every frame. Use it for visuals and timers.
- `_physicsProcess(delta)`: 60 times a second. Use it for movement, physics and reading jump presses.

Always multiply speeds by `delta`, so the game runs the same on fast and slow screens.

## Talking to other nodes

```ts
const score = this.getNode<Label>("../HUD/Score");
if (score) score.text = "Coins: 3";
```

To call your own methods on another script's node, give `getNode` a type that has them:

```ts
this.getNode<Node & { addCoin(): void }>("../../HUD")?.addCoin();
```

## Signals

Signals let nodes react to things without checking every frame:

```ts
_ready() {
  this.getNode<Button>("Play")!.pressed.connect(() => this.startGame());
  this.getNode<Area2D>("Goal")!.bodyEntered.connect((body) => console.log(body.name, "made it!"));
}
```

Make your own with `new Signal()` ([Signal](help:ref-Signal)).

## Errors

If a script crashes, that node's script stops, the error shows in **Output** with the node's path, and the rest of the game keeps running.

## The script library

Everything is imported from `"@engine/runtime"`. See the **Nodes** and **Scripting API** sections of this Help. The most used are [Game](help:ref-Game), [Input](help:ref-Input), [SaveData](help:ref-SaveData) and [Signal](help:ref-Signal).
