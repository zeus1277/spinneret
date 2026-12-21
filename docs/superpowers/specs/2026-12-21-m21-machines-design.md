# M21 — Create-style machines (design)

**Why:** Zeus's game is about automation in the long run: factories, machines, and eventually trains (M22). Create's heart is turning power: sources spin shafts, cogs carry the rotation, machines run on it, and every network has a stress budget. This milestone brings that to Voxel World as an engine plugin. Zeus's own game (Voxel Valley) lives only on his Mac, and it's updated there.

## Decisions (my calls; Zeus handed me the how)
- **New official plugin "Machines"** with one manager node, **Machines**. It works like VoxelWorld and ItemDrops: `place(kind, cell, facing)`, `remove(cell)`, `aim(camera)`, `save()`/`load()`. Parts sit on the 1 m grid (block cells) and need the space to be empty of voxels.
- **Parts** (the catalog in `parts.ts` can be edited and added to):
  - **Sources:**
    - hand **crank**: 32 RPM while you turn it, 256 SU;
    - **water wheel**: 16 RPM when there's water in or beside its cell, 512 SU;
    - **engine**: burns coal, 64 RPM, 4096 SU.
  - **Moving the power:**
    - **shaft** along its axis;
    - **cog**, which works like a shaft and also turns the cogs beside it in its plane, the other way.
  - **Machines that use power:**
    - **drill**: digs the 1 m block in front, voxel by voxel, faster at higher RPM;
    - **mill**: grinds items, with recipes at station "mill";
    - **press**: presses items, with recipes at station "press";
    - **belt**: carries items along.
  - **Storage:** a **chest** holds 18 slots.
- **Networks:** parts that touch the right way form a network.
  - Its speed is the fastest running source's speed.
  - Direction comes from the sources and flips across cog-to-cog contact.
  - Each machine uses `impact × RPM` stress units (SU) of the sources' capacity. If the total is more than the capacity, the network is **overstressed** and stops.
  - If two sources would turn it opposite ways, it's **jammed** and stops.
  - `network(cell)` reports RPM, used and capacity SU, and overstressed or jammed, which is handy for a HUD (Create's goggles).
- **Item flow:** a machine puts what it makes out its back (a drill) or its front (a mill or press). It goes into a chest, a belt or another machine there, or else onto the ground through ItemDrops, if one is set. A belt hands items to whatever is past its end. In survival (with `inventory` set), placing a part uses that item from the bag, and removing it gives it back.
- **Drawing:** simple shapes (cylinders and boxes). Rotors visibly turn at their RPM and direction, and items move along belts as little cubes of their colour. Machines have box colliders, so you can bump into them and stand on them.

## Not now
- Moving builds and trains (M22).
- Fans, deployers, funnels and arms.
- Item filters.
- Gearboxes and speed-changing gears.
