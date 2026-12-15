# Three-based Game Engine — Design

Date: 2026-12-15 · Owner: Zeus · Lead: Claude

## Intent
Long-term vision (Zeus): an open-source game-making ecosystem — this engine and renderer, plus Blender and other tools in the pipeline — and eventually a site like itch.io where people make games and publish them.

A game engine built on three.js that feels as approachable as Godot: open an editor, build a scene from nodes, attach scripts, press Play, export. Likely future home for Zeus's voxel game (unconfirmed).

## Direction update (Dec 15)
- 2D is the main focus (pixel art, tilemaps, platformers/top-down), 3D stays fully supported; projects are created as 2D or 3D.
- Rendering stays on three.js, adopting Pixi's proven 2D techniques (multi-texture batching, atlases, chunked tilemaps, bitmap text, filters).
- Roadmap: M5 Project Manager + 2D core + 2D physics → M6 pixel editor + AnimatedSprite2D → M7 tilemap editor → M8 animation player + state machine graph → M9 polish (scene switching, autoloads, save/load, output panel, asset browser, particles, visuals) → desktop app (Tauri).

## Goals (v1)
- Browser-based editor with four Godot-style panels: Scene Tree, 3D Viewport, Inspector, FileSystem.
- Node system with Godot-like types: Node, Node3D, MeshInstance3D, Camera3D, DirectionalLight3D / OmniLight3D, StaticBody3D / RigidBody3D (physics milestone).
- Scripts as TypeScript classes extending a node type, with `_ready()`, `_process(delta)`, `_physicsProcess(delta)` hooks.
- Scenes saved as readable JSON (`.scene.json`); scenes can be instanced inside other scenes (prefabs).
- Play button runs the current scene in a separate tab/window via the same runtime the export uses.
- Export: static site (HTML + JS bundle + assets) hostable anywhere.

## Non-goals (for now)
- Matching Godot feature-for-feature (animation editor, shader graph, 2D engine, networking, visual scripting).
- Mobile/console export. Desktop packaging (Tauri/Electron) is a later milestone, not v1.
- A custom renderer — three.js does the rendering, untouched.

## Anti-goals
- An editor that only works if you already know three.js. If a new user must write renderer boilerplate, we failed.
- Runtime and editor diverging: a scene must behave the same in Play and in Export.
- Locking users in: scenes are plain JSON, scripts are plain TS.

## Constraints
- Built on plain three.js (not react-three-fiber) for the runtime.
- Reuse existing, maintained libraries where they fit (see Approaches / Integrations).
- Downloads/installs: Claude asks Zeus first and says what each one does.

## Approaches considered
1. **Fork the official three.js editor** — fast start, but its object model is raw three.js objects with no node/script lifecycle; retrofitting Godot-style nodes fights its design.
2. **Build on Needle Engine** — strong, but tied to Unity/Blender as the editor and its own component model; not a Godot-style standalone editor.
3. **Own engine core + own editor, integrating proven pieces (chosen)** — a small runtime (node tree, lifecycle, serialization) wrapping three.js, plus a React editor UI. Reuses three's OrbitControls/TransformControls, Rapier for physics, Vite for dev/build. Most work, but it's the only one that delivers the Godot workflow on plain three.js.

## Architecture
- `packages/runtime` — engine core, no editor code. Node tree, lifecycle loop, scene (de)serialization, node-type registry, input, resource loading (GLTF via three's GLTFLoader). Ships in exports.
- `packages/editor` — React app. Panels, selection, undo/redo (command pattern), gizmos, file browser over a project folder, Play/Export buttons. Uses the runtime to display scenes in edit mode (scripts don't run; `_process` suppressed).
- Project folder layout (what a user sees):
  `project.json`, `scenes/`, `scripts/`, `assets/`.
- Scripts are compiled by Vite on the fly; the editor reads exported property declarations (decorator or static `props` list) to show them in the Inspector — the Godot `@export` equivalent.

## Milestones
1. **Spinning cube**: runtime core + editor shell; add a MeshInstance3D, write a script that rotates it, Play, Export.
2. Undo/redo, scene instancing (prefabs), GLTF model import (drag from Finder / Blender exports), viewport-selectable cameras and lights, Backspace delete, script/node type mismatch warning.
3. Physics (Rapier) bodies + colliders.
4. Input map, UI overlay, audio.
5. Desktop editor: wrap the editor in Tauri (preferred: small installers, native file access) with Electron as fallback.
6. Game export targets: every game exports both as a browser build (static site) and as a downloadable desktop app (Windows/macOS/Linux via the same Tauri/Electron shell), from one Export dialog.
7. Voxel-specific tooling if the game moves here.
8. Ecosystem: Blender pipeline, public open-source repo, and a hosting site for publishing games (itch.io-style).

## Decided by Zeus
- Approve design above; Claude leads; integrate existing tools where possible; ask before downloads.

## Claude's calls (correct if wrong)
- TypeScript throughout; React for editor UI (familiar from React Native); Vitest for tests.
- Browser-first editor; file access via a local dev server (Vite) so it works the same in the sandbox and on Zeus's machine.

- Claude builds, Zeus reviews. Dependencies for Milestone 1 approved.
- Long-term: editor wrapped in Tauri or Electron; games ship both as browser builds and downloadable desktop apps.

## Open
- Is this the voxel game's engine (shapes priorities like chunked meshes) or a general product?
