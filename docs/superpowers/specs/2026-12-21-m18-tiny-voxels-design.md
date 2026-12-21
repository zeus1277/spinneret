# M18 — Tiny-voxel world, shape tools, blueprints (design)

**Why:** Zeus's game takes its look and feel from *Lay of the Land*: the ground and buildings are made of the same small true voxels. You shape the world with tools, and anything you build can be saved as a blueprint and placed again. This is his chisel/prefab idea. Later milestones build on it: M19 living world (sand, water, fire), M20 physical crafting, M21 Create-style machines, M22 moving builds and custom trains.

**Approved (2026-12-21):** tiny cubes like LotL; shape tools, blueprints, living world and physical crafting all wanted, in the order above. The M17 smooth Voxel Terrain plugin stays in the library.

## Decisions
- New official plugin **Voxel World** (`plugins/voxel-world`), node **VoxelWorld**. Voxel = 0.25 m, so a 1 m block = 4×4×4. Chunks are 32³ voxels (8 m). Each voxel is one material id stored in a Uint8Array per chunk, with 0 = air.
- Generator: per-column height from fbm, plus biomes from two noise maps:
  - plains: grass over dirt;
  - desert: sand over sandstone;
  - snowy mountains: snow over stone, taller;
  - forest: grass with simple voxel trees.
  Under the top layers there is stone. Caves come from 3D noise sampled on a 4-voxel grid and interpolated, for speed. The bottom layers are bedrock, which can't be broken.
- Mesher:
  - Greedy faces per axis and side, merged only when the material and the corner shading (ambient occlusion) match.
  - Faces are culled against neighbour chunks.
  - Voxel-scale colour variation comes from a small shader tweak (hash of the voxel position), so merged faces still look textured.
- Collision: one trimesh per chunk, rebuilt on edit. Aiming uses an exact voxel ray walk (DDA), not physics.
- Shape tools are pure functions that return voxel lists:
  - sphere brush and cube brush;
  - box (solid or hollow) and wall;
  - cylinder (solid or hollow) and cone;
  - sloped roof (a ramp along x or z).
  The world applies a list with one material, or removes it.
- Previews: the shape is meshed into a see-through ghost mesh.
- Blueprints:
  - capture the voxels between two corners, store them as run-length encoded data, and give them a name;
  - place one at a point with 0–3 quarter turns;
  - a ghost preview shows where it will go;
  - they're kept in the world's save and can be exported and imported as JSON.
- Blocks: `placeBlock(cell)` fills a 1 m cube on the 1 m grid. Chiselling is removing or adding single voxels.
- Save and load: only edited chunks are saved, run-length encoded, as a diff against the generator.
- Demo: Voxel Valley is rebuilt on Voxel World. It has a tool bar (dig, chisel, block, box, wall, cylinder, cone, roof, blueprint save/place) and a material bar.

## Not now (later milestones)
- Physics of sand, water and fire (M19).
- Items, crafting and tool tiers (M20).
- Machines (M21) and trains (M22).
- Moving meshing into a worker thread is deferred until speed needs it.
