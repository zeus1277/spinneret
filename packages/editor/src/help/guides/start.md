# Getting started

Welcome to **Spinneret**! It makes games that run in the browser, built on three.js, and it works a lot like Godot. **2D comes first**, and 3D works too. Scripts are written in **Silk**, Spinneret's own easy language, or in JavaScript/TypeScript if you prefer.

## The editor at a glance

- **Scene** (top left): the tree of nodes in the scene you're editing. **＋** adds a node and 🗑 deletes one.
- **FileSystem** (bottom left): your project's files. Drag images, sounds and models in from Finder.
- **2D / 3D views** (middle): click to select, drag to move, scroll to zoom, right-drag to pan.
- **Inspector** (right): the selected node's settings. Click **?** next to its type for its page in this Help.
- **Bottom panel**: **Output** (what your game prints), **Assets** (pictures of your files), plus **Animation** and **State Machine** when you select those nodes.
- **▶ Play** (F5) runs the game from its main scene. **▶ Scene** (F6) runs only the scene you're editing.

## How a game is made

1. A **scene** is a tree of **nodes**. A level, the player, a coin and the title screen are each scenes. See [Nodes & scenes](help:guide-nodes).
2. Each node does one job: show an image ([Sprite2D](help:ref-Sprite2D)), collide ([StaticBody2D](help:ref-StaticBody2D)), play a sound ([AudioPlayer](help:ref-AudioPlayer)) and so on.
3. A **script** gives a node behaviour. It's a TypeScript class that extends the node's type. See [Scripting basics](help:guide-scripting).
4. Press **▶ Play** to try it. Anything your scripts print shows up in **Output**.

Ready? Build [your first 2D game](help:guide-first-2d).
