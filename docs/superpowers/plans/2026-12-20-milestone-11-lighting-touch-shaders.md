# Milestone 11 — 2D lighting, touch controls, shaders Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Light-mapped 2D lighting with shadows, on-screen touch controls, and Godot-style sprite and screen shaders, each with Help.

**Architecture:** Lighting renders a light map (ambient + additive stencil-shadowed lights) and multiplies the 2D image by it with a top quad. Touch controls are DOM controls that feed a virtual input source. Shaders wrap a `fragment()` body into a ShaderMaterial; shaded sprites draw outside the batch; screen shaders are post-processing passes.

**Tech Stack:** TypeScript, three.js 0.187, Vitest, React editor.

**Spec:** docs/superpowers/specs/2026-12-20-milestone-11-lighting-touch-shaders-design.md

## Global Constraints
- No new npm packages. 2D is the focus; 3D must keep working.
- Every engine change updates Help in the same commit (CLAUDE.md); `npm test` green after every task.
- No lighting work at all when a scene has no CanvasModulate and no lights.

## Review Focus
- A shader that fails to compile: sprite falls back to its normal look, error reported once (not every frame).
- A light inside an occluder, or with range 0 / energy 0: no NaNs, no crash.
- Touch control released by pointercancel or by leaving the element: the action is released.
- Removing a lit/shaded node mid-game: its meshes and targets are disposed.
- The editor viewport (camera override) still lights and shades correctly.

---

### Task 1: Virtual input + touch controls
**Files:** runtime `src/input/Input.ts`, `src/ui/TouchControls.ts` (TouchButton, VirtualJoystick), registry/index; editor Inspector/SceneTree icons; Help (Input ref, node refs, howto/input.md "phones" recipes, a touch guide note); export.mjs + play.html touch CSS; tests.
- `Input.pressAction(action, strength = 1)`, `Input.releaseAction(action)`, `Input.isTouchscreen()`; touch on the game counts as Mouse:Left with position.
- TouchButton props: action ("jump"), text, size, showOn ("touch" | "always"). Pointer down presses; up/cancel/leave releases.
- VirtualJoystick props: leftAction/rightAction/upAction/downAction (move_*), deadzone 0.2, radius 48, showOn. Drag sets strengths per axis; release clears.
- Tests: button press/release incl. pointercancel; joystick strengths and deadzone; `getAxis` sees virtual input; showOn hides when not touch.

### Task 2: 2D lighting and shadows
**Files:** runtime `src/nodes2d/Light2D.ts` (PointLight2D, CanvasModulate, LightOccluder2D), `src/render2d/lighting.ts` (collectLighting, shadowQuads, tileOccluderSegments, LightRenderer), TileMapLayer `castShadows`, Viewport wiring; editor icons; Help (node refs, howto/world.md lighting recipes, a lighting guide); tests.
- Pure: `collectLighting(root)` → null when nothing to light; `shadowQuads(light, segments, far)`; `tileOccluderSegments(layer, rect)` outer edges only.
- Rendering: LightRenderer (render target with stencil, light quad shader, shadow mesh, multiply overlay). Browser-checked.

### Task 3: Sprite shaders
**Files:** runtime `src/render2d/shader2d.ts` (parseShader, buildMaterial), Sprite2D `shader` + `shaderParams` + set/getShaderParam, batcher skips shaded sprites, shader error reporting; editor: Inspector shader params editor, `.shader` files open in the script editor, "New shader" templates; Help (Shaders guide with the built-ins, recipes for flash/outline/dissolve/wave, Sprite2D ref); tests (parse uniforms/defaults/hints, compile wrapper, fallback on error, params saved).

### Task 4: Screen shaders
**Files:** runtime `src/nodes/ScreenShader.ts`, Viewport post chain (bloom optional + ShaderPass per ScreenShader); templates Vignette/CRT/Grayscale; Help (recipe + ref); tests (collect screen shaders in order, enabled flag).

### Task 5: Demo + review
Pixel Hop: touch joystick + jump button; a dark "cave" corner is out of scope for the demo level—instead a new example scene `scenes/night.scene.json` reachable from the title with lights, shadows from the tilemap, and a hit-flash shader on the player. Full suite, browser checks (lights, shadows, shaders, touch emulation), self-review, push `milestone-11`, fast-forward `main`.
