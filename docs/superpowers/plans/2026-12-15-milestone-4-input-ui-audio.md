# Milestone 4 — Input, UI, Audio Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Everything needed for a small playable game: named input actions (keyboard, mouse, gamepad), on-screen UI (labels, buttons, panels, bars), and sound (music, effects, 3D positional).

**Architecture:** Godot-style. An `Input` singleton reads an action map from `project.json` (`"input": { "jump": ["Space", "Gamepad:A"] }`) and is polled by scripts. UI nodes (`Control` and subclasses) are real HTML elements laid over the 3D view, so text is crisp and buttons are accessible. Audio uses three.js's Web Audio wrappers behind a small backend interface so it can be tested and swapped. A tiny `Signal` class (`button.pressed.connect(fn)`) mirrors Godot signals.

**Tech Stack:** No new packages (browser Gamepad API, DOM, Web Audio via three.js).

**Spec:** `docs/superpowers/specs/2026-12-15-three-engine-design.md`

## Global Constraints

- No new npm packages.
- Input names follow Godot: `Input.isActionPressed("jump")`, `isActionJustPressed`, `isActionJustReleased`, `getAxis("move_left","move_right")`, `getVector(left,right,up,down)`.
- Key names are `KeyboardEvent.code` values (`KeyW`, `Space`, `ArrowLeft`); mouse is `Mouse:Left|Right|Middle`; gamepad is `Gamepad:A|B|X|Y|LB|RB|LT|RT|Select|Start|Up|Down|Left|Right|LeftStickLeft|LeftStickRight|LeftStickUp|LeftStickDown`.
- UI and audio do nothing in edit mode except show UI where it will appear.
- New projects get default actions: `ui_accept`, `move_left`, `move_right`, `move_forward`, `move_back`, `jump`.

## Review Focus

1. A key held while the game tab loses focus — releases on blur so the player doesn't run forever (Task 1).
2. `isActionJustPressed` is true for exactly one frame even when the frame rate is high and several ticks happen (Task 1).
3. An action name that isn't in the map — returns false/0 with one warning, never throws (Task 1).
4. A Button pressed from a script handler that removes the button — no crash (Task 3).
5. Audio started before the player has clicked anything (browser autoplay rules) — starts once the player interacts instead of failing silently (Task 4).

---

### Task 1: Input runtime

**Files:** Create `packages/runtime/src/input/Input.ts`, `src/input/defaults.ts`; Modify `SceneTree.ts`, `player.ts`, `index.ts`, `scripts/export.mjs`, `packages/editor/src/play.ts`; Test `packages/runtime/test/input.test.ts`

**Interfaces:**
- `type InputMap = Record<string, string[]>`; `DEFAULT_INPUT_MAP`.
- `Input` (singleton object): `setActions(map)`, `attach(target: EventTarget): () => void` (keydown/keyup/mousedown/mouseup/mousemove/blur), `poll(gamepads?: (Gamepad|null)[])`, `endFrame()`, `isActionPressed(a)`, `isActionJustPressed(a)`, `isActionJustReleased(a)`, `getActionStrength(a): number`, `getAxis(neg, pos): number`, `getVector(l, r, u, d): { x: number; y: number }` (length ≤ 1), `isKeyPressed(code)`, `mousePosition {x,y}`, `mouseDelta {x,y}`.
- SceneTree calls `Input.poll()` at the start of `tick` and `Input.endFrame()` at the end (play mode only).
- `runPlayer` opts gain `input?: InputMap` (default `DEFAULT_INPUT_MAP`) and attaches to `window`.

- [ ] Failing tests: `pressing a bound key makes the action pressed`, `just-pressed lasts exactly one frame` (RF2), `blur releases everything` (RF1), `unknown action returns false and warns once` (RF3), `getAxis and getVector combine keys`, `gamepad buttons and sticks map to actions (deadzone 0.2)`, `mouse buttons and position`.
- [ ] Run → FAIL; implement; run → PASS. Commit `feat(runtime): input actions`.

### Task 2: Input Map editor

**Files:** Create `packages/editor/src/panels/ProjectSettings.tsx`, `src/state/inputMap.ts`; Modify `App.tsx`, `project.ts`, `styles.css`; Test `packages/editor/test/inputMap.test.ts`

**Interfaces:**
- Pure helpers: `addAction(map, name)`, `removeAction(map, name)`, `renameAction(map, from, to)`, `addBinding(map, action, binding)` (no duplicates), `removeBinding(map, action, binding)`, `bindingLabel(binding): string` (`KeyW`→`W`, `ArrowLeft`→`←`, `Gamepad:A`→`🎮 A`).
- ⚙ **Project** button opens a dialog: action list, "+ Add action", each binding as a chip with ×, "+ Key" waits for the next key/mouse/gamepad press. Saved into `project.json` (`input`), kept with `name` and `mainScene`.

- [ ] Failing tests for each helper. Run → FAIL; implement; run → PASS; manual: add an action, bind a key, reload, it's still there. Commit `feat(editor): input map settings`.

### Task 3: UI nodes

**Files:** Create `packages/runtime/src/Signal.ts`, `src/ui/Control.ts` (Control, Label, Button, Panel, ProgressBar); Modify `Viewport.ts`, `registry.ts`, `index.ts`, editor `SceneTreePanel.tsx` icons; Test `packages/runtime/test/ui.test.ts`

**Interfaces:**
- `class Signal<T extends unknown[] = []> { connect(fn): () => void; disconnect(fn); emit(...args) }`.
- `Control extends Node { anchor: "top-left"|"top"|"top-right"|"left"|"center"|"right"|"bottom-left"|"bottom"|"bottom-right"|"full"; offset: [x, y] (px); size: [w, h] (px, 0 = fit content); visible: boolean; readonly element: HTMLElement | null }` — element created only when `document` exists; child Controls nest inside it.
- `Label { text; fontSize /*24*/; color /*#ffffff*/ }`, `Button { text; readonly pressed: Signal }`, `Panel { color /*#000000*/; opacity /*0.5*/ }`, `ProgressBar { value /*0*/; max /*100*/; color /*#4caf50*/ }`.
- `Viewport` gets a UI layer element over the canvas; top-level Controls attach there; `Viewport.setInteractive(bool)` (editor: false = UI ignores clicks).

- [ ] Failing tests (jsdom-free: elements tested via a minimal fake `document` injected in the test): `Signal connect/emit/disconnect`, `disconnect during emit is safe` (RF4), `Label text/fontSize/color reach the element`, `anchor positions element (center → 50%/translate)`, `child Control nests inside parent element`, `Button click emits pressed once`, `ProgressBar fill width = value/max`, `Controls without document still store props and serialize`.
- [ ] Run → FAIL; implement; run → PASS. Commit `feat(runtime): UI nodes`.

### Task 4: Audio

**Files:** Create `packages/runtime/src/audio/audio.ts`, `src/nodes/AudioPlayer.ts` (AudioPlayer, AudioPlayer3D); Modify `Node.ts` (engine start hook), `SceneTree.ts`, `Viewport.ts` (listener on active camera), `registry.ts`, `index.ts`; Test `packages/runtime/test/audio.test.ts`

**Interfaces:**
- `type AudioBackend = { load(url: string): Promise<unknown>; createVoice(opts: { positional: boolean; object?: THREE.Object3D }): Voice; resume(): Promise<void>; isRunning(): boolean }`, `type Voice = { setBuffer(b: unknown); play(); stop(); setVolume(v: number); setLoop(l: boolean); isPlaying(): boolean; dispose() }`. `setAudioBackend(b | null)` (null = three.js Web Audio backend).
- `Node._engineStart?(): void` — called by `SceneTree.start()` in play mode before `_ready`, for built-in behavior.
- `AudioPlayer extends Node { stream: string /* file, .mp3/.ogg/.wav */; volume /*1*/; loop /*false*/; autoplay /*false*/; play(); stop(); readonly playing: boolean }`; `AudioPlayer3D extends Node3D` same props, positional.
- If the backend isn't running yet (no user gesture), `play()` waits and starts on the first input event (RF5) — `Input.attach` calls `resumeAudio()`.

- [ ] Failing tests with a fake backend: `autoplay starts in play mode only`, `play before load starts once loaded`, `volume/loop forwarded`, `stop stops`, `play waits for audio unlock then starts` (RF5), `stream serializes`.
- [ ] Run → FAIL; implement; run → PASS. Commit `feat(runtime): audio`.

### Task 5: Make the example a tiny game

**Files:** Modify `examples/spinning-cube` (rename display name "Crate Push"): player-controlled crate (`scripts/Player.ts`: WASD/arrows push, Space jumps when grounded-ish), `Label` score showing height, `Button` "Reset", `AudioPlayer` jump sound (`assets/jump.wav`, generated tone), default input map in `project.json`; README sections for Input, UI, Audio.

- [ ] Manual: Play → arrow keys move crate, Space jumps with sound, Reset button works, label updates; export works the same.
- [ ] Commit `feat(example): playable crate demo`.
