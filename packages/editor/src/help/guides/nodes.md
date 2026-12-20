# Nodes & scenes

## Nodes

Everything in a game is a **node**. Nodes have a **name**, a **type** that says what they do, and **children**. Moving a node moves its children with it.

```
Main (Node2D)
├─ Level (TileMapLayer)
├─ Player (CharacterBody2D)   ← script: player.silk
│  ├─ Sprite (AnimatedSprite2D)
│  ├─ Shape (CollisionShape2D)
│  └─ Camera2D
└─ HUD (Panel)
   └─ Score (Label)
```

- **2D nodes** ([Node2D](help:ref-Node2D) and up) are positioned in pixels with y pointing down.
- **3D nodes** ([Node3D](help:ref-Node3D)) are in metres with y pointing up.
- **UI nodes** ([Control](help:ref-Control)) sit on top of the screen.

## Finding other nodes

```ts
this.getNode("Sprite");          // a child
this.getNode("../Coins");        // a sibling
this.getNode("HUD/Score");       // deeper
this.getNode("/root/Global");    // an autoload, from anywhere
```

## Groups

Tag nodes with **Groups** (in the Inspector, or `addToGroup("enemies")`), then reach all of them with `Game.getNodesInGroup("enemies")`. To find one node by name anywhere below, use `this.findChild("Boss")`.

## Scenes and prefabs

A **scene** is a tree of nodes saved as a `.scene.json`. Any part of a scene can be saved as its own scene with the 📦 button and reused. Drag it into another scene to make copies. Edit the original and every copy updates.

At runtime, spawn copies with `Game.instantiate` ([Game](help:ref-Game)).

## Order matters

- **Drawing (2D):** higher **Z Index** draws on top. With the same Z Index, later nodes in the tree draw on top. **Y Sort** on a parent draws its children by height, for top-down games.
- **_ready:** children are ready before their parent, so a parent can use its children in `_ready`.
