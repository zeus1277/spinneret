# Milestone 3 — Script Editor + Physics Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Edit scripts inside the editor (TypeScript highlighting, errors, engine-aware autocomplete) and give games physics (gravity, collisions, rigid/static bodies).

**Architecture:** The center area gets Godot-style tabs: **3D** plus one tab per open script. Scripts use Monaco (VS Code's editor) with the TypeScript language service; the dev server sends it the engine's own source and three.js's type files so `this.` autocompletes `rotation`, `position`, `_process`… Physics is a runtime feature built on Rapier, loaded only when a scene contains a physics body; it steps inside `SceneTree`'s fixed 60 Hz loop.

**Tech Stack:** monaco-editor 0.58 (approved), @dimforge/rapier3d-compat 0.12 (approved). dompurify pinned to 3.5.1 via `overrides` to clear Monaco's known advisory.

**Spec:** `docs/superpowers/specs/2026-12-15-three-engine-design.md`

## Global Constraints

- Monaco is editor-only; it must never end up in an exported game.
- Rapier is loaded with a dynamic import only when a scene has a physics body, so games without physics don't download it.
- Physics runs only in play mode; in the editor, bodies are just nodes you place.
- Node names and hooks follow Godot: `StaticBody3D`, `RigidBody3D`, `CollisionShape3D` (child of a body).

## Review Focus

1. Unsaved script changes when pressing Play — scripts are saved first, like scenes (Task 1).
2. A script with a TypeScript error — editor shows the squiggle but still saves; Play shows the error overlay rather than a blank page (Task 1).
3. A body with no CollisionShape3D child — doesn't crash; warns once naming the body (Task 3).
4. A rigid body nested under a moved/rotated parent — falls from where it appears, not from the parent's origin (Task 3).
5. A scene with no physics bodies — Rapier isn't loaded (Task 3).

---

### Task 1: Script editor (tabs, open/save, new script)

**Files:** Create `packages/editor/src/scripting/ScriptEditor.tsx`, `src/scripting/monaco.ts`, `src/scripting/templates.ts`, `src/state/tabs.ts`; Modify `App.tsx`, `project.ts`, `InspectorPanel.tsx`, `FileSystemPanel.tsx`, `SceneTreePanel.tsx`, `styles.css`; Test `packages/editor/test/scripting.test.ts`

**Interfaces:**
- `scriptTemplate(className: string, baseType: string): string` — `import { <Base> } from "@engine/runtime";` + `export default class <Class> extends <Base> { _ready() {} _process(delta: number) {} }`. Class names sanitized to PascalCase identifiers (`"my cube" → "MyCube"`, leading digit → prefixed `_`).
- `createTabs()` store: `{ getState(): { tabs: string[]; active: "3d" | string; dirty: Set<string> }, open(path), close(path), activate(id), setDirty(path, bool), subscribe }`.
- Project actions: `readText(path): Promise<string>`, `writeText(path, text): Promise<void>`, `createScriptFor(node): Promise<string>` (writes `scripts/<Name>.ts` with a free name, attaches it — undoable via `setScript`), `openScript(path)`.
- Double-click `.ts` in FileSystem, 📜 badge in Scene, or **Edit**/**New** next to the Script field opens a tab. Cmd/Ctrl+S in a script tab saves that script. Play saves dirty scripts first (RF1).

- [ ] Failing tests: `scriptTemplate produces a class extending the base`, `class names are sanitized`, `tabs open/activate/close, closing active falls back to 3d`, `opening an open tab just activates it`, `dirty tracking`.
- [ ] Run → FAIL; implement; run → PASS; manual: open Spin.ts, edit, save, Play shows change.
- [ ] Commit `feat(editor): built-in script editor`.

### Task 2: Engine-aware autocomplete

**Files:** Modify `packages/editor/vite-plugin-project.ts`, `src/scripting/monaco.ts`; Test extend `packages/editor/test/project-plugin.test.ts`

**Interfaces:**
- `GET /__engine/types` → `{ files: Record<string, string> }` with keys `file:///node_modules/@engine/runtime/src/...ts`, `file:///node_modules/@types/three/...d.ts`, plus a `package.json` for each so module resolution works.
- `createProjectHandler(root, { engineRoot?: string })` gets the repo paths; types are built once and cached.
- Monaco TS defaults: `module ESNext`, `moduleResolution NodeJs`, `target ES2022`, `strict`, `paths: { "@engine/runtime": ["node_modules/@engine/runtime/src/index.ts"] }`, `baseUrl: "file:///"`.

- [ ] Failing tests: `types route includes engine index and three's index.d.ts`, `types route only serves .ts / .d.ts / package.json`.
- [ ] Run → FAIL; implement; run → PASS; manual (headless): typing `this.` in Spin.ts lists `rotation` and `_process`; a wrong property shows an error marker.
- [ ] Commit `feat(editor): engine autocomplete in scripts`.

### Task 3: Physics runtime

**Files:** Create `packages/runtime/src/physics/PhysicsWorld.ts`, `src/nodes/PhysicsBody3D.ts` (StaticBody3D, RigidBody3D), `src/nodes/CollisionShape3D.ts`; Modify `SceneTree.ts`, `player.ts`, `registry.ts`, `index.ts`; Test `packages/runtime/test/physics.test.ts`

**Interfaces:**
- `CollisionShape3D extends Node3D { shape: { kind: "box" | "sphere" | "capsule"; size: [number, number, number] } }` — box uses size as full extents; sphere radius = size[0]/2; capsule radius = size[0]/2, height = size[1].
- `StaticBody3D extends Node3D`. `RigidBody3D extends Node3D { mass: number /*1*/; gravityScale: number /*1*/; linearVelocity: THREE.Vector3 (get/set); applyImpulse(v: THREE.Vector3 | [number,number,number]): void }`.
- `class PhysicsWorld { static async create(gravity?: [number,number,number] /* [0,-9.81,0] */): Promise<PhysicsWorld>; addTree(root: Node): void; step(dt: number): void; dispose(): void }` — bodies use the node's world transform at creation (RF4); after each step rigid bodies write their world transform back into local position/rotation.
- `sceneHasPhysics(root: Node): boolean`. `SceneTree` gets `physics?: PhysicsWorld` (optional ctor option); stepped before `_physicsProcess` each fixed step. `runPlayer` creates the world only if `sceneHasPhysics` (RF5) via dynamic import of Rapier.

- [ ] Failing tests: `rigid box falls and rests on static floor (y≈0.5 after 3 s)`, `gravityScale 0 floats`, `applyImpulse moves body`, `nested rigid body starts at its world position` (RF4), `body without shape warns once and doesn't crash` (RF3), `sceneHasPhysics false for plain scene` (RF5), `physics doesn't run in edit mode`.
- [ ] Run → FAIL; implement; run → PASS.
- [ ] Commit `feat(runtime): physics with Rapier`.

### Task 4: Physics in the editor + example

**Files:** Modify `packages/editor/src/editorIcons.ts`, `SceneTreePanel.tsx` (icons), `InspectorPanel.tsx` (shape editor), `examples/spinning-cube/scenes/main.scene.json` (add a falling crate on a static floor), `README.md`; Test `packages/editor/test/scripting.test.ts` (shape prop editing via store)

**Interfaces:**
- Collision shapes draw as cyan wireframes in the viewport (editor-only) and are clickable.
- Inspector `shape` prop: kind select + X/Y/Z size.

- [ ] Failing test: `setProp on shape updates CollisionShape3D and is undoable`.
- [ ] Run → FAIL; implement; run → PASS; manual: Play shows the crate falling onto the floor; export does too.
- [ ] Commit `feat(editor): physics shapes in the editor`.
