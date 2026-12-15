# Milestone 1 — Spinning Cube Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A user opens the editor, adds a cube, attaches a script that rotates it, presses Play to see it spin, and exports a static site that does the same.

**Architecture:** npm workspaces monorepo. `packages/runtime` is a small engine core (node tree, lifecycle loop, scene JSON, script registry) wrapping three.js. `packages/editor` is a React + Vite app that renders a project's scene in edit mode, with a Vite dev-server plugin giving it read/write access to the project folder. Play and Export both use `packages/runtime/player` so behavior is identical.

**Tech Stack:** TypeScript 5, three.js, React 18, Vite 5, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-15-three-engine-design.md`

## Global Constraints

- Runtime must not import anything from the editor.
- Rendering is plain three.js; no custom renderer, no react-three-fiber in the runtime.
- Scenes are plain JSON files named `*.scene.json`; scripts are plain `.ts` files in the project's `scripts/`.
- Lifecycle hook names are exactly `_ready()`, `_process(delta: number)`, `_physicsProcess(delta: number)` (seconds).
- Scripts do not run in edit mode.
- No package installed without Zeus's go-ahead (approved list: three, @types/three, typescript, vite, vitest, react, react-dom, @types/react, @types/react-dom, @vitejs/plugin-react).

## Review Focus

1. A script that throws in `_process` — the game keeps running, the error is logged with the node's path, and that node's `_process` stops (pinned in Task 4).
2. A scene JSON with an unknown node `type` — loads as a plain `Node`, keeps its data, and logs a warning (Task 3).
3. Two siblings given the same name — the second is renamed `Name2`, `Name3`, … like Godot (Task 1).
4. Pressing Play with unsaved changes — the scene is saved first, so Play shows what's on screen (Task 7).
5. Deleting the selected node — selection clears and the Inspector empties instead of crashing (Task 6).

---

### Task 1: Workspace scaffold + Node tree

**Files:**
- Create: `package.json` (workspaces `packages/*`, scripts `test`, `dev`, `export`), `tsconfig.base.json`, `packages/runtime/package.json`, `packages/runtime/tsconfig.json`
- Create: `packages/runtime/src/Node.ts`, `packages/runtime/src/index.ts`
- Test: `packages/runtime/test/Node.test.ts`

**Interfaces:**
- Produces: `class Node { name: string; parent: Node | null; readonly children: Node[]; addChild(n: Node): void; removeChild(n: Node): void; getNode(path: string): Node | null; getPath(): string; static readonly typeName: string /* "Node" */; _ready?(): void; _process?(delta: number): void; _physicsProcess?(delta: number): void }`

- [ ] **Step 1: Write failing tests** — `addChild sets parent`, `removeChild clears parent`, `getNode("A/B") finds nested child`, `getPath() returns "/root/A/B"` (root named `root`), `duplicate sibling names become "Cube2", "Cube3"`, `addChild of a node with an existing parent moves it`.
- [ ] **Step 2: Run** `npm test -w packages/runtime` → FAIL (module not found).
- [ ] **Step 3: Implement `Node`** in `Node.ts`; re-export from `index.ts`.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(runtime): node tree`.

### Task 2: 3D node types + type registry

**Files:**
- Create: `packages/runtime/src/nodes/Node3D.ts`, `MeshInstance3D.ts`, `Camera3D.ts`, `DirectionalLight3D.ts`, `OmniLight3D.ts`, `packages/runtime/src/registry.ts`
- Test: `packages/runtime/test/nodes.test.ts`

**Interfaces:**
- Consumes: `Node`.
- Produces: `class Node3D extends Node { readonly object3d: THREE.Object3D; position: THREE.Vector3; rotation: THREE.Euler; scale: THREE.Vector3 }` (the three properties are the `object3d`'s own). Adding a Node3D child to a Node3D parents their `object3d`s.
  `class MeshInstance3D extends Node3D { mesh: { kind: "box" | "sphere" | "plane"; size: number }; color: string /* "#cccccc" */ }`
  `Camera3D { fov: number /* 75 */; current: boolean }`, `DirectionalLight3D { color: string; intensity: number /* 1 */ }`, `OmniLight3D { color: string; intensity: number; range: number /* 10 */ }`.
  `registerNodeType(cls)`, `createNode(typeName: string): Node` (unknown → `Node`), `listNodeTypes(): string[]`.
  `static props: PropDef[]` on each type where `type PropDef = { name: string; kind: "number" | "string" | "color" | "vector3" | "boolean" | "enum"; options?: string[] }` — drives the Inspector.

- [ ] **Step 1: Failing tests** — `Node3D child's object3d parent is the parent's object3d`, `setting mesh.kind rebuilds geometry (geometry type is BoxGeometry/SphereGeometry)`, `createNode("MeshInstance3D") returns a MeshInstance3D`, `createNode("Nope") returns a Node`, `every registered type exposes props`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** the node classes and registry; register built-ins in `registry.ts`.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(runtime): 3D node types`.

### Task 3: Scene serialization

**Files:**
- Create: `packages/runtime/src/scene.ts`
- Test: `packages/runtime/test/scene.test.ts`

**Interfaces:**
- Consumes: `createNode`, `PropDef`.
- Produces: `type NodeJSON = { type: string; name: string; props: Record<string, unknown>; script?: string; children: NodeJSON[] }`; `type SceneJSON = { version: 1; root: NodeJSON }`; `serializeScene(root: Node): SceneJSON`; `deserializeScene(json: SceneJSON): Node`. Vectors serialize as `[x, y, z]`; rotation in degrees. `Node.script?: string` holds a project-relative script path (e.g. `"scripts/Spin.ts"`).

- [ ] **Step 1: Failing tests** — `round-trip preserves names, types, props and hierarchy`, `rotation stored in degrees ([0, 90, 0])`, `script path survives round-trip`, `unknown type loads as Node, keeps its props in the JSON on re-save, warns once` (Review Focus 2), `version other than 1 throws "Unsupported scene version"`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(runtime): scene JSON`.

### Task 4: Scripts + SceneTree loop

**Files:**
- Create: `packages/runtime/src/SceneTree.ts`, `packages/runtime/src/scripts.ts`
- Test: `packages/runtime/test/SceneTree.test.ts`

**Interfaces:**
- Consumes: `Node`, `deserializeScene`.
- Produces: `type ScriptModule = { default: new () => Node }` (a script's default export is a class extending a node type).
  `attachScripts(root: Node, load: (path: string) => Promise<ScriptModule>): Promise<Node>` — for each node with `script`, builds an instance of the script class, copies name/props/children over, and swaps it in; returns the new root.
  `class SceneTree { constructor(root: Node, opts: { mode: "edit" | "play" }); start(): void /* calls _ready depth-first, children before parent, like Godot */; tick(delta: number): void /* _process on every node; fixed 60 Hz _physicsProcess via accumulator */; readonly errors: { path: string; error: unknown }[] }`
  In `"edit"` mode `start`/`tick` call no hooks.

- [ ] **Step 1: Failing tests** — `_ready order is children-first`, `tick(0.1) calls _process with 0.1`, `tick(1/30) calls _physicsProcess twice with 1/60`, `edit mode calls no hooks`, `throwing _process logs path to errors, other nodes keep ticking, that node is skipped next tick` (Review Focus 1), `attachScripts replaces node with script class instance keeping props and children`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(runtime): scene tree and scripts`.

### Task 5: Player + Viewport renderer

**Files:**
- Create: `packages/runtime/src/Viewport.ts`, `packages/runtime/src/player.ts`, `packages/runtime/player.html`
- Test: `packages/runtime/test/Viewport.test.ts`

**Interfaces:**
- Consumes: `SceneTree`, `Node3D`, `Camera3D`.
- Produces: `class Viewport { constructor(canvas: HTMLCanvasElement, root: Node); readonly scene: THREE.Scene; activeCamera(): THREE.Camera /* first Camera3D with current=true, else a default camera at [0,2,5] looking at origin */; render(): void; resize(w: number, h: number): void; dispose(): void }`
  `runPlayer(opts: { canvas: HTMLCanvasElement; sceneUrl: string; loadScript: (path: string) => Promise<ScriptModule> }): Promise<{ stop(): void }>` — fetch scene, deserialize, attachScripts, SceneTree("play").start, requestAnimationFrame loop calling tick + render.

- [ ] **Step 1: Failing tests** (Vitest, no WebGL: inject renderer factory) — `activeCamera picks the current Camera3D`, `falls back to default camera when none`, `top-level Node3D objects are added to scene`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(runtime): viewport and player`.

### Task 6: Editor shell — panels, selection, gizmos

**Files:**
- Create: `packages/editor/` (Vite + React app): `src/App.tsx`, `src/state/editorStore.ts`, `src/panels/SceneTreePanel.tsx`, `src/panels/ViewportPanel.tsx`, `src/panels/InspectorPanel.tsx`, `src/panels/FileSystemPanel.tsx`, `src/styles.css`
- Test: `packages/editor/test/editorStore.test.ts`

**Interfaces:**
- Consumes: runtime exports.
- Produces: `createEditorStore(root: Node)` returning `{ getState(): { root: Node; selected: Node | null; dirty: boolean }; select(n: Node | null): void; addNode(typeName: string, parent?: Node): Node; deleteNode(n: Node): void; setProp(n: Node, name: string, value: unknown): void; subscribe(fn: () => void): () => void }`. Any mutation sets `dirty = true`.
  Viewport panel uses three's `OrbitControls` and `TransformControls` (W/E/R = move/rotate/scale, like Godot); clicking a mesh selects its node.
  Inspector renders one input per `PropDef`.

- [ ] **Step 1: Failing tests** — `addNode adds under selected node or root`, `deleteNode of selected clears selection` (Review Focus 5), `setProp updates node and marks dirty`, `subscribe fires on change`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement store, then panels.** **Step 4: Run** → PASS; `npm run dev -w packages/editor` opens without console errors and a box can be added, selected, moved.
- [ ] **Step 5: Commit** `feat(editor): panels and selection`.

### Task 7: Project files, Play

**Files:**
- Create: `packages/editor/vite-plugin-project.ts`, `packages/editor/src/project.ts`, `examples/spinning-cube/` (`project.json`, `scenes/main.scene.json`, `scripts/Spin.ts`)
- Test: `packages/editor/test/project-plugin.test.ts`

**Interfaces:**
- Produces: dev-server routes `GET /__project/files` → `string[]` (relative paths), `GET /__project/file?path=` → contents, `PUT /__project/file?path=` → writes. Paths resolving outside the project root → 403. Project root comes from `ENGINE_PROJECT` env var (default `examples/spinning-cube`).
  `project.json`: `{ "name": string, "mainScene": string }`.
  `Spin.ts`: `export default class Spin extends MeshInstance3D { speed = 1; _process(d: number) { this.rotation.y += this.speed * d } }`.
  Play button: if `dirty`, save scene first (Review Focus 4), then open `/play.html?scene=<path>` which calls `runPlayer`, loading scripts via Vite's `import("/@fs/...")`.

- [ ] **Step 1: Failing tests** — `lists files`, `reads and writes a file`, `rejects ../ path traversal with 403`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement plugin, file panel wiring, Save (Ctrl+S), Play.** **Step 4: Run** → PASS; manual: open example, press Play, cube spins.
- [ ] **Step 5: Commit** `feat(editor): project files and play`.

### Task 8: Export

**Files:**
- Create: `scripts/export.mjs`, `packages/runtime/vite.export.config.ts`
- Test: `scripts/export.test.mjs`

**Interfaces:**
- Produces: `npm run export -- <projectDir> <outDir>` builds a static site: `index.html` running `runPlayer` on `mainScene`, scripts bundled, `scenes/` and `assets/` copied.

- [ ] **Step 1: Failing test** — exporting `examples/spinning-cube` produces `index.html`, a JS bundle containing `Spin`, and `scenes/main.scene.json`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** with Vite's `build()` API. **Step 4: Run** → PASS; serve `outDir` and confirm the cube spins.
- [ ] **Step 5: Commit** `feat: static export`.
