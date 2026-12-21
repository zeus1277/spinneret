# M19 — Living world (design)

**Why:** Lay of the Land's world reacts: sand collapses, water flows, fire spreads. Zeus wants flowing water he can redirect with Minecraft-style buckets, and streams and water through the world. Next up after this are physical crafting (M20), machines (M21) and trains (M22).

## Decisions (my calls; Zeus handed me the how)
- **One simulation over the voxel grid (`sim.ts`).**
  - It ticks at a fixed rate (10 a second) and only looks at **active** voxels: ones that just changed and their neighbours. A still world costs nothing.
  - Each tick has a cap (3,000 updates), so a lake pouring into a cave can't freeze the game. It runs only inside drawn chunks.
  - It uses a seeded random generator, so tests are repeatable.
- **Sand** falls, sinks through water, and slides down diagonally into 45° piles. **Gravel** falls straight down (it stays in steep stacks).
- **Water** is finite, like real water. It isn't Minecraft's endless water, so redirecting it means something. A water voxel:
  1. falls if the voxel below is empty;
  2. otherwise flows sideways toward an edge it can drop over;
  3. otherwise, if there's water on top of it (pressure), spreads sideways.

  So pools level out into sheets and then go still. The total amount never changes.
- **Fire** is a glowing material that burns. Each tick a fire voxel may light flammable neighbours (leaves fast, planks and wood slower), which then turn into fire. Fire burns out after a while, faster with nothing to burn. Water puts it out, and stone, sand and glass don't burn.
- **World generation:** lakes. Low ground below the water level (11 m) fills with water and gets sand beaches. Lakes stay still until something disturbs them, such as digging next to one.
- **Drawing:** the mesher splits faces into solid, see-through (glass), liquid (water, drawn see-through blue) and glowing (fire, unlit and bright). Water and fire aren't solid: the player falls through them and they get no colliders. Aiming passes through water unless asked to hit it (for buckets).
- **Buckets:** `scoop(cell, max)` takes up to `max` voxels of the connected water, starting from the top. `pour(cell, amount)` puts that much water down, spreading out from the cell. In the demo a bucket holds 64 voxels (1 m³).
- **Saving:** the voxels are in the grid's save as before. The active list is saved too, so flowing water keeps flowing after a load.

## Not now
- Swimming and buoyancy.
- Water pressure through pipes and water wheels (M21 machines).
- Lava, gas, smoke particles, and lights from fire.
