# Loom

<!-- keywords: item model, block model, tool model, loom, model, modelling, modeling, 3d model, blender, mesh, extrude, inset, bevel, loop cut, vertex, edge, face, glb, prop, low poly, send to game, export to game, game block, blocks.json, voxel, voxels, magicavoxel, vox, goxel, palette, paint, texture, uv, unwrap, brush, recover, crash, unsaved, autosave, x-ray, xray -->

A Blender-style 3D modeller inside Spinneret. Make props, items, machine parts and buildings without leaving the editor. Turn Loom on in 🧩 **Plugins**, then use **Plugins → Loom → New model…** (or open any `.loom` file).

Saving (**Ctrl+S**) writes the `.loom` model and a `.glb` beside it. Drag the `.glb` into a 3D scene (it becomes a **ModelInstance3D**), and save the model again whenever you change it.

### Your work is looked after

- **Saving is all or nothing.** If a save fails (a full disk, say), Loom tells you, the old file stays whole, and your work stays open.
- **If Spinneret closes before you saved**, open the model again: Loom offers to bring your unsaved changes back. It keeps a copy a few seconds after each change.
- If the file was **changed outside Loom** (a pull from GitHub, another window), saving asks before writing over it.
- **Undo** goes back 200 steps, even in big painted models, and brings your selection back too.

## Moving round the view

- **Middle-drag**, or **Alt + drag**, orbits round the model. Add **Shift** to pan.
- The **wheel** zooms.
- **Numpad 1 / 3 / 7** show the front, side and top. **Home** shows everything.
- **Alt+Z** (or **X-ray** on the toolbar in edit mode) shows vertices and edges through the model, so you can select the ones at the back. Without it you only select what you can see.

## Object mode and edit mode

- **Tab** switches modes.
- **Object mode** works on whole objects: click to select one, then **G** moves it, **R** rotates it, **S** scales it. **Shift+D** copies it, **X** deletes it, and **Shift+A** adds a shape (cube, plane, cylinder, sphere, torus, or a voxel model).
- **Edit mode** works on the active object's mesh. **1 / 2 / 3** select vertices, edges or faces. Click to select, **Shift+click** to add, and **A** to select all or none.

## Tools

| Key | Tool |
|---|---|
| **G / R / S** | Move, rotate, scale the selection. Then **X / Y / Z** locks an axis. **Click** or **Enter** keeps it, **right click** or **Esc** cancels. |
| **E** | Extrude the selected faces, then move the mouse to pull them out. |
| **I** | Inset: a smaller face inside each selected face. Move the mouse toward the middle. |
| **Ctrl+B** | Bevel the selected edges: move the mouse to widen. It stops before a face would shrink away. |
| **Ctrl+R** | Loop cut: click an edge, and a loop is cut across the ring of faces it's on. |
| **M** | Merge the selected vertices at their middle. |
| **X / Delete** | Delete the selected faces (or the faces of the selected vertices or edges). |
| **Shift+A** | Add a shape into the mesh. |
| **Ctrl+Z / Ctrl+Shift+Z** | Undo / redo. |

Every tool is also on the toolbar, and the bar at the bottom tells you what the mouse does now.

## The side panel

- **Objects**: click one to make it active.
- **Object**: its name, position, rotation and scale.
  - **Mirror on X**: model one half and the other half follows. The middle is joined.
  - **Smooth shading**: blends the faces for round things.
- **Materials**: colours. **Use** gives one to the selected faces (in object mode, the whole object). Each material becomes a material in the `.glb`.

## Voxel models

A voxel model is built from small cubes, like MagicaVoxel. Add one with **Shift+A → Voxel model**, then press **Tab** to edit it.

| Key | Voxel tool |
|---|---|
| **1** Add | Click the side of a cube to put a new cube there. Click the ground to start somewhere new. |
| **2** Erase | Click a cube to remove it. |
| **3** Paint | Click a cube to give it the chosen colour. |
| **4** Box | Click one corner, then the other, to fill a box with cubes. |
| **5** Fill | Click a cube to recolour all the touching cubes that have its colour. |

- **Palette** (side panel): click a colour to use it, change it with the colour box, and **＋** adds one. Changing a palette colour changes every cube that uses it.
- **Cube size**: how big each cube is in the scene (1/16 of a metre to start).
- **Mirror on X** works here too: whatever you do on one side happens on the other.
- **Import .vox…** (in the **Add** menu) opens a file from MagicaVoxel or Goxel as a new voxel model.

When you save, touching cubes of the same colour are joined into big faces, so the `.glb` stays small. The colours are stored on the vertices.

## Send to game

Turn a voxel model straight into part of your game (the game must use the **Voxel World** plugin):

1. Select the voxel model. Under **Send to game** in the side panel, give it a **Name**.
2. Choose what it becomes:
   - **A block (1 m)**: one block with an item of its own, like a lantern, a carved brick or an ore. Choose what mines it and the tool tier it needs.
   - **A blueprint**: a build of any size, like a dungeon room, an arch or a train front.
3. Press **🎮 Send to game**. It's written into the game's `blocks.json`, and it's there the next time you press **Play**: blocks in the creative bag, blueprints in the paste tool. Sending one with the same name again updates it.

The world's voxels are 0.25 m. Set **Cube size** to 0.25 to make blocks voxel for voxel. With smaller cubes, each world voxel takes the colour most of it has, so fine details get simpler. A block is 1 m, so make it 4 cubes wide at 0.25 m (or 16 at 1/16 m).

### Items and shaped blocks without sending

With the Voxel World plugin, a game can also use a `.loom` file directly as an **item's model** (in the hand, on the
ground, and as its inventory picture) or as a **block's model** (a crafting table with legs, a chest with a lid):
list it in blocks.json under `models`, or give a material a `model` (see the Voxel World help). Then saving in Loom is
all it takes: press Play and the change is there. Use 1/16 m cubes: 16 across is 1 m.

## Painting textures

Paint colours and details straight onto a model (not voxel models; use their Paint tool instead).

1. Select the object and press **P** (or **Paint** on the toolbar). The first time, Loom lays the model's faces out flat on a 256 × 256 texture (this is called *UV unwrapping*) and fills it with the object's colour.
2. Drag on the model to paint. **Brush** paints round dabs; **Fill** fills the face you click.
3. Choose the colour, **Size** (also **[** and **]**), **Hard** (a sharp or soft edge) and **Strength** on the toolbar.
4. Each stroke is one undo step. **P** or **Tab** leaves paint mode.

You can keep changing the shape after painting. Extruding, insetting, bevelling, cutting and the rest keep the paint where it is. New faces start with the paint from the edge they came from, and they get their own room on the texture the next time you go into paint mode. **Unwrap** lays all the faces out again evenly (good after scaling parts of a model a lot), and the paint moves with them.

The texture is saved inside the `.loom`, and the `.glb` gets it as an image on the model's materials.

## Coming later

Smooth subdivision, booleans, sculpting, and bones and animation are planned for later versions of Loom.
