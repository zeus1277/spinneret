# Milestone 5 — Project Manager, 2D Core, 2D Physics Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make 2D the engine's main focus while keeping 3D: a Godot-style Project Manager that asks "2D or 3D?", 2D nodes drawn with Pixi-style batching on three.js, pixel-perfect display, a 2D editor view, and 2D physics with CharacterBody2D.

**Architecture:**
- **Projects:** The dev server manages a projects folder (`ENGINE_PROJECTS_DIR`, default `<repo>/../Game Projects`) and switches the open project at runtime; with no project open the editor shows the Project Manager.
- **2D drawing:** 2D nodes live in their own three.js scene, drawn after the 3D scene with an orthographic camera (1 unit = 1 px, y down, like Godot).
- **Batching:** Sprites don't create meshes. A `SpriteBatcher` packs them, in draw order, into a few big buffers with up to 8 textures per batch (Pixi's multi-texture batching).
- **2D physics:** Rapier 2D, at 50 px per meter internally.

**Tech Stack:** three.js, @dimforge/rapier2d-compat 0.21 (approved), Pillow (only to draw demo art in the sandbox).

**Spec:** `docs/superpowers/specs/2026-12-15-three-engine-design.md` (+ 2D-first decision, below)

## Global Constraints

- 2D uses Godot conventions: pixels, y down, `rotationDegrees`, `zIndex`, `position`/`scale` as {x, y}.
- 2D and 3D can be in the same scene; 3D draws first, 2D on top.
- Pixel-art textures default to nearest filtering (crisp); project setting can switch to smooth.
- Existing 3D projects keep working unchanged (missing `type` = "3d").

## Review Focus

1. Opening the editor with no projects → asked 2D or 3D, never a blank editor (Task 1).
2. Creating a project whose name already exists → gets a free folder name, never overwrites (Task 1).
3. Many sprites with different textures keep correct draw order across batch boundaries (Task 3).
4. CharacterBody2D landing on a floor → `isOnFloor()` true and it stops falling; walking into a wall stops sideways (Task 4).
5. Pixel-perfect window resize to odd sizes → art stays sharp and letterboxed, never stretched unevenly (Task 2).

---

### Task 1: Project Manager
Files: `packages/editor/vite-plugin-project.ts`, `vite.config.ts`, `src/projects/ProjectManager.tsx`, `src/projects/templates.ts`, `src/main.tsx`, `src/project.ts`; tests `test/projects.test.ts`.
- Server: `GET /__projects` → `{ dir, current, recent: {name,path,type}[] }`; `POST /__projects/create {name, type: "2d"|"3d"}` → creates `<dir>/<Name>` (free name), template files, opens it; `POST /__projects/open {path}` (must contain project.json); `POST /__projects/close`. Recent list kept in `<dir>/.engine-recent.json` (max 12, newest first). `/__project/*` routes answer 409 when nothing is open.
- Templates: `templateFiles(name, type): Record<string,string>` — 2D: Node2D root "Main" + Camera2D, `display: {width: 320, height: 180, stretch: "pixel"}`; 3D: today's camera/sun/floor. Both get default input map, `scripts/`, `assets/` (via `.gitkeep`).
- UI: first run (no recent) → "What are you making?" big **2D** / **3D** cards + name → Create. Otherwise list recent + New + Open-by-path. Topbar gets "⌂ Projects" to go back.
- Tests: create 2D/3D writes template, free names, open rejects folders without project.json, recent list order/dedupe/limit, routes 409 with no project.

### Task 2: 2D nodes, Viewport 2D pass, display
Files: `packages/runtime/src/nodes2d/Node2D.ts`, `Sprite2D.ts`, `Camera2D.ts`, `src/textures.ts`, `src/Viewport.ts`, `registry.ts`, `index.ts`; tests `test/nodes2d.test.ts`.
- `Node2D { position: Vec2; rotation (rad); rotationDegrees; scale: Vec2; zIndex; ySort; globalPosition (get) }` — Vec2 writes through to the object3d. Node2D/Node3D share the "hook object3d into nearest ancestor object" rule.
- `Sprite2D { texture: string; centered; flipH; flipV; hframes; vframes; frame; modulate (color); readonly frameSize {w,h}; containsPoint(globalX, globalY) }`.
- `Camera2D { current; zoom; smoothing (0 = off); limitLeft/Top/Right/Bottom }`.
- `loadTexture(path)` cached, nearest filtering by default (`setTextureFilter("nearest"|"linear")`).
- Viewport: `scene` (3D) + `scene2d`; render 3D then 2D; default 2D view shows (0,0)…(w,h). `display: {width,height,stretch:"pixel"|"fit"|"none"}` → pixel: canvas renders at design size, CSS-scaled by the largest whole number that fits, centered (letterbox) with `image-rendering: pixelated`.
- Tests: transforms write through, rotationDegrees ↔ rotation, nesting with plain Node between, sprite frame math (hframes/frame → UV rect), containsPoint with rotation/flip/centered, camera zoom/limits math, pixel-perfect scale calculation for odd sizes (RF5).

### Task 3: Sprite batcher (Pixi-style)
Files: `packages/runtime/src/render2d/SpriteBatcher.ts`; test `test/batcher.test.ts`.
- `SpriteBatcher.build(sprites: Sprite2D[] /* in draw order */): BatchPlan` → `{ batches: { textures: Texture[]; start: number; count: number }[] }`, max 8 textures/batch, max 4096 sprites/batch; writes positions/uvs/colors/texture index into one growing buffer; draw order = zIndex, then tree order (ySort parents order children by y).
- Shader: picks texture by index; discards alpha < 0.01; modulate color.
- Tests: 1000 same-texture → 1 batch; 2 alternating → 1 batch; 10 textures → 2 batches with order kept (RF3); zIndex/ySort ordering; hidden sprites skipped; vertex corners match transform.

### Task 4: 2D physics
Files: `packages/runtime/src/physics2d/PhysicsWorld2D.ts`, `src/nodes2d/PhysicsBody2D.ts` (StaticBody2D, RigidBody2D, CharacterBody2D, Area2D), `CollisionShape2D.ts`; SceneTree/player hook; tests `test/physics2d.test.ts`.
- `CollisionShape2D { shape: {kind:"rect"|"circle"|"capsule"; size:[w,h]} }`; `RigidBody2D { mass, gravityScale, linearVelocity: Vec2-like, applyImpulse([x,y]), teleport([x,y]) }`; `CharacterBody2D { velocity: {x,y}; moveAndSlide(): void; isOnFloor(); isOnWall(); isOnCeiling(); floorSnap }`; `Area2D { bodyEntered: Signal<[Node]>; bodyExited: Signal<[Node]> }`.
- Gravity default (0, 980) px/s²; `sceneHas2DPhysics`; SceneTree gets `physics2d?` stepped with 3D physics.
- Tests: rigid box rests on floor; character falls, lands → isOnFloor, velocity.y zeroed (RF4); walks into wall → stops; jump leaves floor; Area2D enter/exit once each; no Rapier 2D load for scenes without 2D bodies.

### Task 5: Editor 2D view
Files: `packages/editor/src/panels/View2DPanel.tsx`, `src/view2d/*`, `App.tsx` (tabs ▦ 2D / ◆ 3D), `SceneTreePanel` icons, Inspector `texture` picker (file kind), shape outline drawing.
- Pan (middle/right drag or Space+drag), wheel zoom at cursor, pixel grid when zoomed in, game-resolution frame, click-select topmost (sprites by pixels' rect, other Node2D by a small marker), drag to move, corner handles scale, top handle rotates (Shift = 15° steps), undoable via beginEdit/endEdit generalized to 2D.
- Drag a .png from FileSystem into the 2D view → Sprite2D at that spot.
- Tests: pure helpers `screenToWorld/worldToScreen`, `zoomAt`, `pickTopmost`, `snapAngle`; manual screenshots.

### Task 6: 2D demo + docs + sync
- `examples/platformer-2d` (type 2d, 320×180 pixel): Player (CharacterBody2D + Sprite2D sheet, run/jump script), platforms, coins (Area2D) with score Label, camera follow with limits; art generated with Pillow (original).
- README 2D section; copy example into the projects folder so it shows in Recent; sync to Mac.
