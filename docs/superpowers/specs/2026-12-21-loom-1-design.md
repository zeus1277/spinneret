# Editor plugins + Loom 1: a Blender-style modeller as a plugin (design)

**Why:** Zeus wants to refine and polish his game (his own Minecraft / Lay of the Land) without leaving Spinneret, and wants the modeller to be universal: an optional plugin any developer can turn on, the way Unreal folds tools in as features. The approved plan, from the conversation of 2026-12-21:
1. **Editor plugins** (an engine feature) let plugins add tools to the editor itself.
2. **Loom**, a Blender-style modeller, comes in stages: Loom 1 modelling, Loom 2 voxels and painting, Loom 3 subdivision, booleans and sculpting, Loom 4 bones and animation.

No new packages yet: Zeus hasn't answered about three-mesh-bvh, and three.js's raycaster is fine for game-sized models.

## Editor plugins
- `plugin.json` may name an `editor` module (`"editor": "editor.tsx"`). The editor loads it; games never do.
- It default-exports `defineEditorPlugin({ fileEditors, menuItems })`, imported from `@engine/editor`:
  - a **file editor** opens files with an extension (`.loom`) in a tab, like the pixel editor. It gets `{ path, active, readText, writeText, writeBytes, setDirty, openFile }`.
  - **menu items** go in the Plugins menu (for example "Loom → New model…"), and get `{ files, readText, writeText, openFile }`.
- React, three.js and the engine resolve to the editor's own copies, so plugins share them.

## Loom 1
- **Data:** a `.loom` file holds objects. Each object has a name, a transform, a polygon mesh (vertices plus faces as vertex lists, n-gons allowed, a material per face), a mirror-X flag and a smooth flag. It also holds the materials (colour, roughness, metalness).
- **Mesh tools** (pure code, `mesh.ts`):
  - primitives: cube, plane, cylinder, UV sphere, torus;
  - move, rotate and scale the selection;
  - extrude faces (a region, with side walls on its outline);
  - inset faces (each face on its own);
  - loop cut (an edge ring across quads);
  - bevel edges (chamfer, with corner patches and welding);
  - merge vertices at their centre;
  - delete faces or vertices;
  - recalculate normals;
  - the evaluated mesh with mirror and flat or smooth normals.
- **Editor UI** (`editor.tsx`):
  - a three.js viewport: orbit with middle-drag or Alt+drag, pan with Shift, zoom with the wheel, front/side/top views on the numpad (1/3/7);
  - object mode and edit mode (Tab), and vertex/edge/face selection (1/2/3);
  - Blender keys: G/R/S with X/Y/Z locks (Enter or click confirms, Esc or right-click cancels), E, I, Ctrl+R, Ctrl+B, M, X/Delete, Shift+A, A / Alt+A, Ctrl+Z / Ctrl+Shift+Z, Ctrl+S;
  - a toolbar with every action, for people without the keys;
  - a properties panel: name, position, rotation and scale, mirror, smooth, and the material of the selection.
- **Saving:** `.loom` (JSON), plus a `.glb` beside it on every save (three's GLTFExporter, already in three.js), which ModelInstance3D can show in any scene.

## Not in Loom 1
- Voxel mode and texture painting (Loom 2).
- Subdivision, booleans and sculpting (Loom 3).
- Bones and animation (Loom 4).
- Typing exact numbers while transforming, edge and vertex extrude, proportional editing.
