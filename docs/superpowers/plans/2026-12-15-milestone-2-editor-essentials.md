# Milestone 2 — Editor Essentials Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Undo/redo, prefabs (scene instancing), GLTF model import, viewport-selectable cameras/lights, Backspace delete, and a warning when a script's class doesn't match its node.

**Architecture:** Undo lives in the editor store as a command history. Instancing is a runtime feature (`instance` field in NodeJSON, resolved from a preloaded scene map) so Play and Export behave like the editor. Models are a new runtime node, `ModelInstance3D`, that loads through a swappable resource-URL resolver (editor/play: dev-server raw route; export: relative path).

**Tech Stack:** as Milestone 1 (three.js GLTFLoader ships with three — no new packages).

**Spec:** `docs/superpowers/specs/2026-12-15-three-engine-design.md`

## Global Constraints

- No new npm packages.
- Runtime must not import editor code; Play and Export must load instanced scenes and models exactly like the editor shows them.
- Undo history is per open scene, cleared when another scene is opened, capped at 200 steps.
- Instanced scenes save only a reference (`"instance": "scenes/x.scene.json"`) plus the instance root's props — never a copy of the prefab's children.

## Review Focus

1. Undo of a delete restores the node at its old position in the tree and the editor keeps working (Task 1).
2. A scene that instances a missing file still opens: the instance becomes a plain Node keeping its `instance` path, with a warning (Task 2).
3. A prefab that instances itself, directly or through another prefab, gives a clear error instead of hanging (Task 2).
4. A model file that fails to load leaves the node in place, logs an error naming the file, and doesn't break the editor or game (Task 4).
5. Dropping a file whose name already exists in `assets/` doesn't overwrite it — it's saved as `name-2.glb` etc. (Task 4).

---

### Task 1: Undo/redo

**Files:** Modify `packages/editor/src/state/editorStore.ts`, `packages/editor/src/App.tsx`, `packages/editor/src/panels/ViewportPanel.tsx`; Test `packages/editor/test/undo.test.ts`

**Interfaces:**
- Produces on the store: `undo(): void`, `redo(): void`, state fields `canUndo: boolean`, `canRedo: boolean`; `beginEdit(node: Node): void` / `endEdit(node: Node): void` snapshot position/rotation/scale around a gizmo drag and record one step. All existing mutating actions (`addNode`, `deleteNode`, `rename`, `setProp`, `setScript`) become undoable. `setProp` on the same node+prop within 600 ms merges into one step. `setRoot` clears history. Ctrl/Cmd+Z = undo, Ctrl/Cmd+Shift+Z and Ctrl+Y = redo (not while typing in a field).

- [ ] **Step 1: Failing tests** — `undo addNode removes it, redo re-adds same node`, `undo deleteNode restores at same index with same parent` (RF1), `undo setProp restores old value`, `rapid setProp on same prop merges into one step`, `new action after undo clears redo`, `gizmo begin/end records one step`, `setRoot clears history`, `history capped at 200`.
- [ ] **Step 2: Run** `npm test -w packages/editor` → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(editor): undo/redo`.

### Task 2: Runtime scene instancing

**Files:** Modify `packages/runtime/src/Node.ts`, `src/scene.ts`, `src/player.ts`, `src/index.ts`; Create `src/instancing.ts`; Test `packages/runtime/test/instancing.test.ts`

**Interfaces:**
- `Node.instance?: string` (prefab path on an instance root); `Node.owner?: Node` (set on every node that came from a prefab, pointing at the instance root).
- `NodeJSON.instance?: string`. `deserializeScene(json, opts?: { scenes?: Record<string, SceneJSON> })`. Instance node: build the prefab's tree, then apply the instance node's `name`, `props`, `script`. Missing prefab → plain Node with `instance` kept + one warning (RF2).
- `serializeScene` writes instance roots as `{type, name, instance, props, children}` where `children` holds only nodes NOT owned by that instance.
- `collectInstancePaths(json: SceneJSON): string[]`; `loadSceneBundle(path: string, fetchJSON: (p: string) => Promise<SceneJSON | null>): Promise<{ scene: SceneJSON; scenes: Record<string, SceneJSON> }>` — recursive, throws `Scene "x" instances itself` on cycles (RF3).
- `runPlayer` opts change: `{ canvas, scenePath: string, fetchJSON, loadScript }` (replaces `sceneUrl`).

- [ ] **Step 1: Failing tests** — `instance builds prefab children marked with owner`, `instance root props override prefab root props`, `serialize writes reference only`, `round-trip keeps extra children added under an instance`, `missing prefab → plain Node keeping instance path, warns` (RF2), `loadSceneBundle collects nested prefabs`, `direct and indirect cycles throw "instances itself"` (RF3).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement; update play.ts and export entry to the new runPlayer opts.** **Step 4: Run** all tests → PASS.
- [ ] **Step 5: Commit** `feat(runtime): scene instancing`.

### Task 3: Prefabs in the editor

**Files:** Modify `editorStore.ts`, `project.ts`, `SceneTreePanel.tsx`, `FileSystemPanel.tsx`, `InspectorPanel.tsx`; Test `packages/editor/test/prefab.test.ts`

**Interfaces:**
- Store: `addInstance(path: string, scenes: Record<string, SceneJSON>, parent?: Node): Node` (undoable); `branchToScene(node: Node): SceneJSON` (node becomes the prefab root, position reset to 0); `replaceWithInstance(node: Node, path: string, scenes): Node` (undoable).
- Project: opening a scene uses `loadSceneBundle`; "Save branch as scene" writes `scenes/<Name>.scene.json` (suffix `-2`… if taken) then replaces the branch with an instance. Dragging a `.scene.json` from FileSystem onto the Scene panel instances it under the selection. Nodes with an `owner` show dimmed and can't be deleted or renamed; the instance root shows a 🔗 badge.

- [ ] **Step 1: Failing tests** — `addInstance adds prefab under selection`, `undo addInstance removes it`, `branchToScene zeroes root position and keeps children`, `replaceWithInstance swaps branch for instance at same index`, `deleteNode refuses owned nodes`.
- [ ] **Step 2–4:** Run → FAIL, implement, run → PASS; manual: save Cube as prefab, instance it twice, Play shows both.
- [ ] **Step 5: Commit** `feat(editor): prefabs`.

### Task 4: GLTF models

**Files:** Create `packages/runtime/src/resources.ts`, `src/nodes/ModelInstance3D.ts`; Modify `registry.ts`, `index.ts`, `packages/editor/vite-plugin-project.ts`, `project.ts`, `play.ts`, `FileSystemPanel.tsx`, `ViewportPanel.tsx`, `SceneTreePanel.tsx`; Test `packages/runtime/test/model.test.ts`, extend `packages/editor/test/project-plugin.test.ts`

**Interfaces:**
- `setResourceUrlResolver(fn: (path: string) => string)`, `resolveResourceUrl(path)`, `setModelLoader(fn: (url: string) => Promise<THREE.Object3D>)` (default: three's GLTFLoader, `.scene`).
- `class ModelInstance3D extends Node3D { model: string /* "" */; readonly loaded: Promise<void> }` — setting `model` loads it as the node's child object; a newer `model` wins over a slower older load; failure logs `Failed to load model "<path>"` and leaves the node empty (RF4).
- Dev server: `GET /__project/raw?path=` serves bytes with a content type; `PUT /__project/file` writes raw bytes; `POST /__project/upload?dir=assets&name=x.glb` writes bytes and returns the saved path, adding `-2`, `-3`… when taken (RF5).
- Editor: dropping files from Finder on FileSystem uploads to `assets/`; dragging a `.glb`/`.gltf` onto the Scene panel or viewport adds a `ModelInstance3D`.

- [ ] **Step 1: Failing tests** — `setting model loads via loader and adds the object`, `newer model wins race`, `failed load logs and leaves node empty` (RF4), `model serializes as a string prop`; plugin: `raw returns exact bytes`, `upload avoids overwriting` (RF5).
- [ ] **Step 2–4:** Run → FAIL, implement, run → PASS; manual: export a cube from Blender as .glb, drop it in, Play.
- [ ] **Step 5: Commit** `feat: GLTF model import`.

### Task 5: Small fixes

**Files:** Modify `ViewportPanel.tsx`, `packages/runtime/src/scripts.ts`; Test `packages/runtime/test/SceneTree.test.ts`

**Interfaces:**
- Editor-only icons for Camera3D / DirectionalLight3D / OmniLight3D in the viewport (not in the game), clickable to select.
- Backspace deletes the selection like Delete (not while typing).
- `attachScripts` warns `Script "<path>" extends <ScriptBase> but node "<name>" is a <NodeType>` when the script class isn't a subclass of the node's class, and still copies matching props.

- [ ] **Step 1: Failing test** — `attachScripts warns on type mismatch and keeps matching props`.
- [ ] **Step 2–4:** Run → FAIL, implement, run → PASS; manual: click camera icon selects it; Backspace deletes.
- [ ] **Step 5: Commit** `fix: viewport icons, backspace, script type warning`.
