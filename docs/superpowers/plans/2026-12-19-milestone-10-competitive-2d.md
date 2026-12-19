# Milestone 10 — Competitive 2D Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Build every "Not yet" from Help, plus the features people expect from a modern 2D engine (Godot, GameMaker, Construct, Defold). Each feature ships with its Help: reference entries, recipes, and guide updates.

**Standing rule (from Zeus):** every change to the engine or script library updates the Help section in the same commit. This is enforced by tests:
- the existing sync tests (every node type and Inspector property is documented; every code example uses real APIs);
- **new:** every value the runtime exports is either documented in the Script Reference or explicitly listed as engine-internal (with a reason);
- **new:** a list of "Not yet" phrases that must disappear once a feature lands.

This rule is written into `CLAUDE.md` at the repo root.

**Tech Stack:** TypeScript, three.js, Rapier, React 18, Vitest. No new packages.

## Global Constraints

- No new npm packages.
- 2D first. Everything works in Play and in exports.
- Pausing must apply: Timers, Tweens and camera shake stop while paused unless their node's processMode says otherwise.
- Every task: runtime tests, then Help (reference + recipes), then `npm test` green.

## Review Focus

1. A tween on a node that gets freed mid-tween stops quietly.
2. One-way platform: a character jumping up through it isn't stopped; one falling onto it lands; dropping through works; a RigidBody2D also lands on it.
3. A character on a moving platform moves with it, including when the platform is moved by an AnimationPlayer.
4. Collision layers: a body on layer 2 isn't hit by things whose mask doesn't include 2, both for bodies and for Area2D events.
5. The mouse's world position is right under a zoomed and moved Camera2D, and in "pixel" display mode with letterboxing.

---

### Task 1: Help enforcement + CLAUDE.md
`CLAUDE.md` (the rule, plus how to run tests), `editor/src/help/internal.ts` (exports that are engine plumbing, each with a reason), and a test: every runtime export is documented or listed. A test that "Not yet" phrases are gone for features that landed (the list grows as tasks land).

### Task 2: Node helpers: Timer, groups, findChild
`Timer` node (waitTime, oneShot, autostart; start(), stop(), timeLeft, isStopped(); `timeout` signal; respects pause). `node.addToGroup / removeFromGroup / isInGroup`, a `groups` prop (comma list in the Inspector), `Game.getNodesInGroup(name)`, and `node.findChild(name, recursive = true)`. Help: reference + recipes (timers recipe rewritten, "act on all enemies").

### Task 3: Tweens
`node.tween()` → a `Tween` with `to(target, props, seconds, ease?)`, `delay(s)`, `call(fn)`, `parallel()`, `loop(n?)`, `then(fn)`, `kill()`, `finished` signal and `await tween.done`. Eases: linear, inQuad/outQuad/inOutQuad, inCubic/outCubic/inOutCubic, outBack, outElastic, outBounce. Tweens are driven by the SceneTree, respect the owner's pause state, and die with their owner. Works on numbers, `{x, y}` vectors and "#rrggbb" colors. Help: Tween API page + recipes (fade, pop-in, bob, shake, UI slide).

### Task 4: Collision layers, masks, queries
`collisionLayer` / `collisionMask` (1–32 as bit flags; the Inspector shows a layer grid) on PhysicsBody2D and Area2D. Areas get `areaEntered` / `areaExited`, `getOverlappingBodies()` and `getOverlappingAreas()`. `Physics2D.raycast(from, to, { mask?, exclude? })` → `{ node, point, normal } | null`, and `Physics2D.pointQuery(p)`. A RayCast2D node (target, mask, enabled; `isColliding()`, `getCollider()`, `getCollisionPoint()`). Help.

### Task 5: Platformer physics: one-way platforms, drop-through, riding platforms
`CollisionShape2D.oneWay` (blocks only from above, relative to the shape's up), a per-tile `oneWay` flag in the TileSet editor, `CharacterBody2D.dropThrough(seconds = 0.25)`, and characters standing on a moving body (static, kinematic or animated) are carried by it. RigidBody2D lands on one-way platforms too. Help: replace the Not-yets, add recipes.

### Task 6: Mouse in the world + player key rebinding
`Node2D.getGlobalMousePosition()` and `Input.mouseWorldPosition` (2D camera, zoom and display mode aware), `Sprite2D.containsPoint` recipe for clicking sprites, `Input.setBindings(action, bindings)`, `Input.captureNextInput(): Promise<string | null>`, `Input.saveBindings()` / `Input.loadBindings()` (SaveData). Help: replace the Not-yets, add a "controls menu" recipe.

### Task 7: Parallax2D + camera shake + scene fades + debug overlay
`Parallax2D` node (scrollScale, repeatSize, autoscroll, offset; its children scroll relative to the camera and can repeat endlessly). `Camera2D.shake(strength, seconds)`. `Game.changeScene(path, { fade: seconds, color })`. A debug overlay in Play (F3): FPS, node count and collision shapes. Help.

### Task 8: Audio buses, pitch, world text, pathfinding
Audio buses (`Audio.setBusVolume("music", 0.5)`, `bus` prop on players; "master", "music", "sfx"), `pitch` and `pitchRandom` props. `Label2D` (text drawn in the 2D world, e.g. damage numbers). `AStarGrid2D` (grid pathfinding with `setSolid`, `findPath`, and `fromTileMap(layer)`). Help: references + recipes (enemy that walks around walls, damage numbers, volume sliders).

### Task 9: Demo + review
Pixel Hop gets a one-way platform, a moving platform it can ride, a tweened "+1" Label2D on coin pickup, and coins in a "coins" group. Full suite, browser checks, push.
