# Loom

<!-- keywords: loom, model, modelling, modeling, 3d model, blender, mesh, extrude, inset, bevel, loop cut, vertex, edge, face, glb, prop, low poly -->

A Blender-style 3D modeller inside Spinneret. Make props, items, machine parts and buildings without leaving the editor. Turn Loom on in 🧩 **Plugins**, then use **Plugins → Loom → New model…** (or open any `.loom` file).

Saving (**Ctrl+S**) writes the `.loom` model and a `.glb` beside it. Drag the `.glb` into a 3D scene (it becomes a **ModelInstance3D**), and save the model again whenever you change it.

## Moving round the view

- **Middle-drag**, or **Alt + drag**, orbits round the model. Add **Shift** to pan.
- The **wheel** zooms.
- **Numpad 1 / 3 / 7** show the front, side and top. **Home** shows everything.

## Object mode and edit mode

- **Tab** switches modes.
- **Object mode** works on whole objects: click to select one, then **G** moves it, **R** rotates it, **S** scales it. **Shift+D** copies it, **X** deletes it, and **Shift+A** adds a shape (cube, plane, cylinder, sphere, torus).
- **Edit mode** works on the active object's mesh. **1 / 2 / 3** select vertices, edges or faces. Click to select, **Shift+click** to add, and **A** to select all or none.

## Tools

| Key | Tool |
|---|---|
| **G / R / S** | Move, rotate, scale the selection. Then **X / Y / Z** locks an axis. **Click** or **Enter** keeps it, **right click** or **Esc** cancels. |
| **E** | Extrude the selected faces, then move the mouse to pull them out. |
| **I** | Inset: a smaller face inside each selected face. Move the mouse toward the middle. |
| **Ctrl+B** | Bevel the selected edges: move the mouse to widen. |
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

## Coming later

Voxel modelling and texture painting, smooth subdivision, booleans, sculpting, and bones and animation are planned for later versions of Loom.
