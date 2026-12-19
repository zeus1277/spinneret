# Milestone 9 — Polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Everything a real game needs before we wrap the editor as a desktop app: spawning scenes at runtime, switching scenes, global (autoload) scripts, save data, an Output panel, an asset browser, particles, and 3D environment (sky, fog, shadows, bloom).

**Architecture:** The runtime gets a persistent `root` holder above the current scene. Autoloads live there, `Game.changeScene` swaps the scene under it, and the SceneTree "readies" any node that appears after start. Physics worlds find new bodies themselves each step. Particles share one pure simulation (`particles/sim.ts`); 2D particles draw in the sprite pass's order like tilemaps, 3D ones use `THREE.Points`. `WorldEnvironment` configures the 3D scene, with optional bloom through three's EffectComposer (from `three/examples`, no new packages). In the editor the bottom area becomes one tabbed panel: Output, Assets, plus Animation / State Machine when open.

**Tech Stack:** TypeScript, three.js (incl. `three/examples/jsm/postprocessing`), Rapier, React 18, Vitest. No new packages.

**Spec:** `docs/superpowers/specs/2026-12-15-three-engine-design.md` (roadmap: "M9 polish (scene switching, autoloads, save/load, output panel, asset browser, particles, visuals)").

## Global Constraints

- 2D is the main focus; 3D keeps working.
- No new npm packages.
- Scene JSON stays `version: 1`; project settings live in `project.json`.
- Exported games (scripts/export.mjs) must support everything Play supports (autoloads, changeScene, instantiate).
- Everything edited in the editor is undoable and saved like other props.

## Review Focus

1. `changeScene` called from inside a script's `_process` (the scene that's running removes itself) → the switch happens after the frame, with no errors and no double `_ready`.
2. Spawning a scene with physics bodies into a scene that had no physics → the physics world is created and the body collides.
3. A node that's `queueFree`d and a body re-parented mid-game → the physics body is removed or re-added correctly, with no ghost colliders.
4. An autoload script that throws in `_ready` → it's reported in Output and the game still runs.
5. Bloom on with the "pixel" display mode → it still renders at the game resolution, crisp.

---

### Task 1: Runtime spawning, scene switching, autoloads

**Files:**
- Modify: `runtime/src/SceneTree.ts` (newcomers), `Node.ts` (absolute `getNode("/root/...")`), `physics2d/PhysicsWorld2D.ts` and `physics/PhysicsWorld.ts` (discover new bodies every step; forget dropped ones), `player.ts`, `index.ts`, `scripts/export.mjs` (autoload)
- Create: `runtime/src/game.ts`
- Test: `runtime/test/game.test.ts`, additions to `test/physics2d.test.ts`

**Interfaces — Produces:**
```ts
type Autoload = { name: string; path: string };            // path: a .ts script (node of that class) or a .scene.json
type GameRuntimeOptions = { fetchJSON: FetchSceneJSON; loadScript: ScriptLoader; autoload?: Autoload[];
  ensurePhysics(scene: Node): Promise<void> };              // player creates physics worlds on demand
function createGameRuntime(opts): Promise<GameRuntime>;
interface GameRuntime { readonly root: Node; readonly tree: SceneTree; readonly currentScene: Node | null;
  instantiate(path: string): Promise<Node>; changeScene(path: string): Promise<void>; reloadScene(): Promise<void>; }
const Game: { instantiate; changeScene; reloadScene; readonly currentScene; autoload<T extends Node>(name): T | null };  // facade over the running GameRuntime
// SceneTree: physics/physics2d become settable; nodes that appear after start() get _engineStart + _ready once (children first) at the start of the next tick.
// PlayerOptions gains: autoload?: Autoload[].
```
The root holder is a `Node` named `"root"`: children are the autoloads (in order), then the current scene. `getNode("/root/Global")` resolves from the topmost ancestor.

- [ ] Tests: a spawned node gets `_ready` exactly once (children before parent) on the next tick; re-parenting doesn't re-ready; `/root/X` paths resolve; `createGameRuntime` loads autoloads (script and scene kinds) before the main scene, and `Game.autoload("Global")` returns it; `changeScene` from inside `_process` swaps after the frame (old scene gone, new scene readied once, autoload kept); `reloadScene` gives a fresh copy; `instantiate` returns a node with scripts attached; a script error in an autoload `_ready` lands in `tree.errors` and the scene still runs.
- [ ] Physics2D tests: a StaticBody2D added after `addTree` is collided with after the next step; a removed body stops colliding; re-adding it works again.
- [ ] Implement; `runPlayer` uses `createGameRuntime`; `ensurePhysics` creates the 2D/3D worlds when a scene needs them and assigns them to the tree; export passes `pj.autoload`.
- [ ] Runtime suite passes. Commit `feat(runtime): spawn scenes, change scenes, autoloads`.

### Task 2: Save data

**Files:** Create `runtime/src/SaveData.ts`; export it. Test `runtime/test/saveData.test.ts`.

**Produces:**
```ts
const SaveData: { set(key: string, value: unknown): void; get<T>(key: string, fallback: T): T; has(key): boolean;
  remove(key): void; clear(): void; setNamespace(ns: string): void; setStorage(s: StorageLike | null): void };
```
JSON values; keys are namespaced by project name (`<ns>:<key>`) in `localStorage`. Unreadable or missing values give `fallback`. Without storage (private mode) it keeps values in memory.

- [ ] Tests with a fake storage: round-trip objects/numbers, fallback on missing and corrupt JSON, namespace isolation, `clear` only clears its namespace, the in-memory fallback works.
- [ ] Implement; `runPlayer` sets the namespace from the project name (new `PlayerOptions.name`; export passes `pj.name`). Commit `feat(runtime): SaveData`.

### Task 3: Bottom panel with Output + Assets

**Files:** Create `editor/src/bottom/BottomPanel.tsx`, `editor/src/bottom/output.ts`, `editor/src/bottom/OutputPanel.tsx`, `editor/src/bottom/AssetsPanel.tsx`, `editor/src/bottom/assets.ts`; modify `App.tsx` (the Animation and State Machine docks become tabs), `play.ts` (forward logs), `styles.css`. Tests `editor/test/output.test.ts`, `editor/test/assets.test.ts`.

**Produces:**
```ts
type LogEntry = { level: "log" | "warn" | "error"; text: string; source: "game" | "editor"; time: number; count: number };
createOutputLog(limit = 500): { add(level, text, source): void; entries(): LogEntry[]; clear(): void; subscribe(fn): () => void };  // repeats of the last line bump count
const OUTPUT_CHANNEL = "engine-output";                      // BroadcastChannel name used by play.ts → editor
assetKind(path): "image" | "sprite" | "tileset" | "pixel" | "scene" | "model" | "audio" | "script" | "other";
filterAssets(files, { query, kind }): string[];              // case-insensitive name match, sorted by kind then name
```
Play tab: console.log/warn/error, uncaught errors and script errors (with node path) are posted to the channel; the game tab also gets a `▶ started <scene>` line. The Output tab shows entries with level colors, ×count, Clear, filter buttons (all / warnings / errors) and a red badge on the tab when new errors arrive while it's hidden. The Assets tab shows a grid with thumbnails for images/sprites/tilesets (first frame), icons for the rest, a search box and kind chips; it uses the same drag data as FileSystem (drag into the scene); double-click opens it (same as FileSystem).

- [ ] Tests for output log (limit, repeat counting, clear, subscribe) and asset kind/filter.
- [ ] Implement; browser check: play the game, `console.log` from a script shows in the editor Output; Assets grid shows the Pixel Hop images; dragging a sprite from Assets adds it.
- [ ] Commit `feat(editor): bottom panel with Output and Assets`.

### Task 4: Particles

**Files:** Create `runtime/src/particles/sim.ts`, `runtime/src/particles/Particles2D.ts`, `runtime/src/particles/Particles3D.ts`; modify `render2d/SpriteBatcher.ts` (`CustomDrawable2D` interface; tilemaps and particles both use it), registry/index. Test `runtime/test/particles.test.ts`.

**Produces:**
```ts
type EmitterSettings = { amount: number; lifetime: number; oneShot: boolean; explosiveness: number /*0..1*/; direction: number[] /*2 or 3*/;
  spread: number /*degrees*/; speedMin: number; speedMax: number; gravity: number[]; scaleStart: number; scaleEnd: number;
  colorStart: string; colorEnd: string; damping: number };
class ParticleSim { constructor(dims: 2 | 3, seed?: number); update(dt: number, s: EmitterSettings, emitting: boolean): void;
  readonly count: number; readonly pos: Float32Array; readonly life: Float32Array /*0..1 age*/; restart(): void; finished: boolean }
class Particles2D extends Node2D   // props: emitting, amount, lifetime, oneShot, explosiveness, direction(v2), spread, speedMin, speedMax,
                                   // gravity(v2), scaleStart, scaleEnd, colorStart, colorEnd, damping, texture(file .png), size, localCoords
  restart(): void; readonly finished: Signal<[]>;
class Particles3D extends Node3D   // same props with vector3 direction/gravity, size (world units)
```
Emission: `amount` particles per `lifetime`; explosiveness 1 = all at once. A one-shot emits one cycle, then sets `emitting = false` and emits `finished` when the last particle dies. 2D uses an InstancedMesh of quads (texture or a soft round default) drawn in the 2D draw order; positions are world-space unless `localCoords`. In the editor, particles preview while selected or `emitting` (they run in `_engineProcess` in play, and the editor views tick them).

- [ ] Tests: deterministic seed; emits `amount` per lifetime; explosiveness 1 spawns all on the first update; gravity pulls; one-shot finishes and fires `finished` once; `restart` resets; no NaN with amount 0 or lifetime 0; 2D draw order sits between sprites by zIndex (collectDrawables).
- [ ] Implement; the editor 2D and 3D views call a preview tick for particle nodes.
- [ ] Commit `feat(runtime): Particles2D and Particles3D`.

### Task 5: 3D environment: sky, fog, shadows, bloom

**Files:** Create `runtime/src/nodes/WorldEnvironment.ts`; modify `Viewport.ts` (apply the environment, shadows, bloom composer), `DirectionalLight3D.ts`/`OmniLight3D.ts` (`shadows` prop), `MeshInstance3D.ts`/`ModelInstance3D.ts` (`castShadow`, `receiveShadow`), registry/index. Test `runtime/test/environment.test.ts`.

**Produces:**
```ts
class WorldEnvironment extends Node   // props: background enum "color"|"sky", color, skyTop, skyHorizon, skyBottom, ambientColor, ambientEnergy,
                                      // fog (bool), fogColor, fogNear, fogFar, toneMapping enum "none"|"aces"|"agx", exposure, bloom (bool), bloomStrength, bloomThreshold, bloomRadius
applyEnvironment(scene: THREE.Scene, env: WorldEnvironment | null, sky: SkyDome): void;   // pure, testable
```
Without a WorldEnvironment, the current defaults stay. The sky is a gradient dome (a ShaderMaterial on a big sphere that follows the camera), so it needs no textures. Bloom uses EffectComposer + RenderPass(3D) + RenderPass(2D, no clear) + UnrealBloomPass + OutputPass, and is only created when the environment asks for it and the renderer is a real WebGLRenderer. Shadows turn on `renderer.shadowMap` (PCFSoft) only when a light has `shadows`.

- [ ] Tests (no WebGL): `applyEnvironment` sets background/fog/ambient; removing the node restores the defaults; a light with `shadows` sets `castShadow`; mesh cast/receive props reach the THREE meshes (including loaded models' children).
- [ ] Implement; browser check in Crate Push: sky + shadows + bloom render.
- [ ] Commit `feat(runtime): WorldEnvironment (sky, fog, tone mapping, bloom) and shadows`.

### Task 6: Editor settings for autoloads and the main scene

**Files:** modify `editor/src/panels/ProjectSettings.tsx` (tabs: Input Map | Autoload | General), `project.ts` (`setAutoload`, `setMainScene`), `vite-plugin-project.ts` (nothing if project.json writes already go through `/__project/file`). Test `editor/test/projectSettings.test.ts` (pure helpers `addAutoload`, `removeAutoload`, `moveAutoload` with name validation: identifier, unique).

- [ ] Tests for the helpers; implement the UI (add from a script/scene picker, name, reorder ↑↓, remove; main scene select); Play picks the setting up.
- [ ] Commit `feat(editor): Autoload and main-scene settings`.

### Task 7: Demos, README, review

- Pixel Hop:
  - a `scenes/title.scene.json` (Label title, best score, Play button) as the main scene;
  - a `Global` autoload (`scripts/Global.ts`) that keeps the coin total and the best (SaveData);
  - coins burst into a one-shot Particles2D when collected (spawned with `Game.instantiate("scenes/sparkle.scene.json")`);
  - collecting all coins shows "Level complete" and returns to the title with `Game.changeScene`.
- Crate Push: a WorldEnvironment with sky, fog, shadows from the sun, light bloom.
- README sections: Scenes & autoloads, Save data, Output & Assets, Particles, Environment.
- Full suite, play both demos headless, export Pixel Hop and play the export. Final self-review per executing-plans.
