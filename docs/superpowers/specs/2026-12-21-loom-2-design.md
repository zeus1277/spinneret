# Loom 2: voxel modelling + textures and painting (design)

**Why:** Zeus's game (his own Minecraft / Lay of the Land) is made of voxels. Loom 2 lets him, and any Spinneret developer, make voxel items, tools, machine parts, props and creatures inside the editor. Polygon models also get textures he can paint directly. Approved 2026-12-21 ("Go ahead" after the Loom 2 summary).

## Decisions (my calls)
- **Voxel objects.** A Loom object can be a voxel object:
  - a sparse set of coloured cubes (`"x,y,z"` → palette index), with a palette of up to 255 colours and a voxel size (default 1/16 m, so a 16-voxel item is 1 m);
  - drawn and exported with merged faces (greedy per colour) and vertex colours, so a .glb has one material.
  - **Tools:** add (on the face you click, or on the ground grid), erase, paint, box (two clicks), fill (recolour the connected same-colour voxels), and mirror on X (every edit is copied across).
  - **Shift+A** offers "Voxel model". `.vox` files from MagicaVoxel or Goxel import (SIZE/XYZI/RGBA chunks).
- **UVs and textures** for polygon objects:
  - each face corner gets a UV;
  - **Smart unwrap** groups faces by facing direction and connection, projects each group flat, and packs the groups into the square;
  - each object can have one texture (RGBA, 256 × 256 by default), stored in the .loom as PNG (base64), and encoded and decoded with the built-in CompressionStream, with no library.
- **Paint mode** (polygon objects):
  - brush dabs at the clicked point (the UV comes from the triangle hit), with a size, colour and hardness;
  - fill face;
  - one undo step per stroke.
  - Export: the texture goes on the object's materials (it's multiplied by the material colour, so leave it white to see the paint as is).
- **Drawing:** evaluate() gains UVs. With UVs, each face corner is its own vertex (seams stay sharp), with smooth or flat normals.

## Not in Loom 2
- Layers, image brushes and stencils.
- Several textures per object, and normal or roughness maps.
- Exporting .vox.
