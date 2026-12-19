# Milestone 8 — Animation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Godot-style animation: an AnimationPlayer with keyframed property tracks and a timeline editor, playback of Blender (glTF) animation clips, and an AnimationTree state machine with a visual graph editor.

**Architecture:** Runtime gets a pure `animation/` module (data types + sampling), an `AnimationPlayer` node that keys any node property through the existing PropDef get/set path, clip playback on `ModelInstance3D` via `THREE.AnimationMixer`, and an `AnimationTree` that drives anything "playable" (AnimationPlayer, AnimatedSprite2D, ModelInstance3D). The editor gets a bottom Animation dock (timeline) and a State Machine dock (SVG graph); all edits go through `store.setProp` so undo/redo and saving work unchanged.

**Tech Stack:** TypeScript, three.js (AnimationMixer), React 18, Vitest. No new packages.

**Spec:** `docs/superpowers/specs/2026-12-15-three-engine-design.md` (roadmap: "M8 animation player + state machine graph").

## Global Constraints

- 2D is the main focus; 3D must keep working.
- No new npm packages (none are needed; ask first if that changes).
- Scene JSON stays `version: 1`; new data lives in node props.
- Editor previews must never be saved into the scene: saving writes the pre-preview values.
- Everything a user edits is undoable.

## Review Focus

1. A track whose target node was renamed/deleted → the player skips it (no crash) and the timeline shows the row as missing.
2. Saving while scrubbing the timeline → the scene file holds the un-animated values.
3. An AnimationTree pointing at a missing or wrong-type target → warns once, does nothing.
4. A non-looping animation in a tree state with an "at end" transition → transitions exactly once when it finishes.
5. Keys at identical times / zero-length animations → sampling returns the last key, no NaN.

---

### Task 1: Animation data + AnimationPlayer (runtime)

**Files:**
- Create: `packages/runtime/src/animation/Animation.ts`, `packages/runtime/src/animation/AnimationPlayer.ts`
- Modify: `packages/runtime/src/Node.ts` (PropDef kinds `"animations"`), `registry.ts`, `index.ts`
- Test: `packages/runtime/test/animation.test.ts`

**Interfaces — Produces:**
```ts
type Ease = "linear" | "step" | "in" | "out" | "inOut";
type Key = { t: number; v: unknown; ease?: Ease };           // ease applies to the segment starting at this key
type Track = { path: string; prop: string; keys: Key[] };    // path relative to the player's parent ("." = parent)
type AnimationData = { length: number; loop: boolean; tracks: Track[] };
type AnimationLibrary = Record<string, AnimationData>;
function sampleTrack(track: Track, t: number): unknown;      // keys sorted by t; before first → first.v; after last → last.v
function lerpValue(a: unknown, b: unknown, f: number): unknown; // numbers, number[] (vectors), "#rrggbb" colors; anything else steps (a until f>=1)
class AnimationPlayer extends Node {                         // props: animations (kind "animations"), autoplay (kind "animation"), speedScale
  animations: AnimationLibrary;
  readonly animationFinished: Signal<[string]>;
  animationNames(): string[]; play(name?: string): void; stop(reset?: boolean): void; pause(): void;
  seek(time: number, apply?: boolean): void; isPlaying(): boolean;
  readonly currentAnimation: string; readonly currentTime: number;
  apply(name: string, time: number): void;                   // set every track's target prop (editor preview uses this)
}
```

- [ ] Test: `sampleTrack` linear midpoint of numbers (0→10 at t=0.5 of 0..1 = 5), vector `[0,0]→[10,20]` gives `[5,10]`, color `#000000→#ffffff` at 0.5 gives `#808080`, `step` ease holds, `in` at 0.5 < linear, booleans/strings step, duplicate times return last key, empty keys → undefined.
- [ ] Test: AnimationPlayer `play("bob")` then `tree.tick(0.5)` moves a sibling Sprite2D's position per a vector2 track; looping wraps; non-looping stops at end, emits `animationFinished("bob")` once, `isPlaying()` false; `autoplay` starts on `_engineStart`; `speedScale 2` doubles speed; missing target is skipped without throwing; round-trips through `serializeScene`.
- [ ] Implement; `getPropValue`/`setPropValue` are the only way props are read/written.
- [ ] Run `npx vitest run` in runtime → all pass. Commit `feat(runtime): AnimationPlayer with keyframed property tracks`.

### Task 2: glTF clip playback + "playable" interface (runtime)

**Files:** Modify `resources.ts` (gltf loader sets `scene.animations = gltf.animations`), `nodes/ModelInstance3D.ts`; Create `animation/Playable.ts`. Test `test/model.test.ts`.

**Produces:**
```ts
interface Playable { play(name?: string): void; stop(): void; animationNames(): string[]; isPlaying(): boolean;
  readonly animationFinished: Signal<[string]>; }
function isPlayable(n: unknown): n is Playable;
// ModelInstance3D new props: animation (kind "animation"), autoplay, speedScale, loop; play(name, fade = 0.2) crossfades.
```
AnimatedSprite2D gains `isPlaying()` if missing.

- [ ] Test (fake model loader returning an Object3D with one `AnimationClip` "Wave" moving a child's position.x 0→1 over 1s): `animationNames()` = ["Wave"], autoplay plays on start, `tree.tick(0.5)` moves the child ~0.5, non-loop emits `animationFinished("Wave")`, `isPlayable` true for AnimationPlayer/AnimatedSprite2D/ModelInstance3D and false for Node2D.
- [ ] Implement with `THREE.AnimationMixer` updated in `_engineProcess`; `loop` maps to `LoopRepeat`/`LoopOnce` + `clampWhenFinished`.
- [ ] Tests pass. Commit `feat(runtime): play Blender/glTF animation clips`.

### Task 3: AnimationTree state machine (runtime)

**Files:** Create `animation/AnimationTree.ts`; PropDef kind `"statemachine"`; registry/index. Test `test/animationTree.test.ts`.

**Produces:**
```ts
type SMState = { name: string; animation: string; x: number; y: number };
type SMTransition = { from: string; to: string; condition?: string; atEnd?: boolean };  // from "*" = any state; condition "!x" = x is false
type StateMachine = { start: string; states: SMState[]; transitions: SMTransition[] };
class AnimationTree extends Node {   // props: target (string path, default "../AnimationPlayer"), machine (kind "statemachine"), active (boolean)
  machine: StateMachine; set(param: string, value: boolean): void; get(param: string): boolean;
  travel(state: string): void; readonly currentState: string; readonly stateChanged: Signal<[string, string]>;
  parameterNames(): string[];        // condition names used by transitions (without "!")
}
```
Rules: on start enter `start`; each `_engineProcess` evaluate transitions from the current state first, then `*`, in list order; take the first whose condition holds AND (if `atEnd`) whose animation has finished since entering; one transition per frame; entering a state calls `target.play(animation)`. A transition with neither condition nor atEnd is ignored.

- [ ] Tests with a fake playable target: starts in `start`; `set("moving", true)` → run; `"!moving"` back to idle; `*`→hurt beats normal ones; atEnd fires once after the target's `animationFinished`; missing target warns once and does not throw; `stateChanged` emits (from,to); round-trip serialize.
- [ ] Implement. Commit `feat(runtime): AnimationTree state machine`.

### Task 4: Animation timeline dock (editor)

**Files:** Create `editor/src/anim/ops.ts` (pure edits), `editor/src/anim/animEdit.ts` (pinned player, playhead, preview + restore), `editor/src/anim/AnimationDock.tsx`; modify `App.tsx` (bottom dock below the center views), `InspectorPanel.tsx` (🔑 per animatable prop while the dock is open; "animations" kind shows "edit in Animation panel" button), `project.ts` (save serializes with previews restored). Test `editor/test/animOps.test.ts`, `editor/test/animEdit.test.ts`.

**Produces (ops, all return new libraries — never mutate):**
```ts
addAnimation(lib, name): AnimationLibrary   // length 1, loop false; name made unique ("bob 2")
renameAnimation(lib, from, to); removeAnimation(lib, name); setAnimMeta(lib, name, {length?, loop?})
insertKey(lib, anim, path, prop, t, v): AnimationLibrary   // creates the track; replaces a key within 1e-4 s
moveKey(lib, anim, trackIdx, keyIdx, t); removeKey(lib, anim, trackIdx, keyIdx); setKey(lib, anim, trackIdx, keyIdx, {v?, ease?})
removeTrack(lib, anim, trackIdx); trackPath(player, target): string   // path from player's parent to target
```
animEdit: `open(player)`, `close()` (restores), `seek(t)` (captures originals the first time a prop is touched, then `player.apply`), `restoreForSave<T>(fn: () => T): T`, `subscribe`.

Dock UI: animation select + new/rename/delete, length, loop, ▶/■ preview, time ruler with draggable playhead (snap 0.05 s, Alt = no snap), one row per track (`Hero › position`, red if target missing), diamonds per key (click select, drag to move, Delete removes), selected key editor (value text/number fields by type, ease select). Opens when an AnimationPlayer is selected; stays pinned until ✕.

- [ ] Tests: each op (incl. unique names, key replace within 1e-4, immutability); animEdit seek previews and `close()` restores; `restoreForSave` returns un-animated `serializeScene` and leaves the preview applied after.
- [ ] Implement; verify in headless Chromium: create anim, key a sprite position at 0 and 1, scrub, save → file has original position.
- [ ] Commit `feat(editor): Animation timeline`.

### Task 5: State machine graph dock (editor)

**Files:** Create `editor/src/anim/smOps.ts`, `editor/src/anim/StateMachineDock.tsx`; wire in `App.tsx` (opens when an AnimationTree is selected), Inspector "statemachine" kind button. Test `editor/test/smOps.test.ts`.

**Produces:** `addState(sm, name, animation, x, y)` (unique names; first state becomes start), `removeState` (drops its transitions; start moves to first remaining), `renameState` (updates transitions + start), `moveState`, `addTransition(sm, from, to)` (no duplicates, no self), `updateTransition(sm, i, patch)`, `removeTransition`, `setStart`.

UI: SVG canvas, pannable; states as rounded boxes (start = green border), drag to move; arrows with mid-arrowheads (two-way transitions offset); double-click empty → new state (animation chosen from the target's `animationNames()`); Shift-drag from a state to another → transition; side panel for selected state (name, animation, Set as start, delete) or transition (condition text with "!" hint, At end checkbox, delete); "Any state" pseudo-node for `*`.

- [ ] Tests for every op; then browser check: build idle↔run with conditions, save, reload, graph identical.
- [ ] Commit `feat(editor): State machine graph`.

### Task 6: Demos, README, review

- Pixel Hop: Player gets an `AnimationTree` (target `../Sprite`) idle/run/jump/fall driven by params `moving`, `onFloor`, `falling`; Player.ts sets params instead of calling `play`. Coin prefab gets an AnimationPlayer `bob` (Sprite position y 0 → -3 → 0, 1 s loop, inOut, autoplay).
- README: Animation section (AnimationPlayer + timeline, keying, glTF clips, AnimationTree).
- Full suite + play the demo headless. Final self-review per executing-plans.
