# Machines

<!-- keywords: machines, create mod, kinetic, rotation, rpm, stress, shaft, cog, gear, crank, water wheel, engine, drill, mill, press, belt, conveyor, chest, automation, factory -->

Create-style machines for a **VoxelWorld**: sources make rotation, shafts and cogs carry it, and machines run on it.

Add one **Machines** node next to the VoxelWorld. Its **World** is `../World`. Parts go in 1 m block cells (a voxel cell ÷ 4) that have no ground in them, and each part faces one way: `"x+"`, `"x-"`, `"y+"`, `"y-"`, `"z+"` or `"z-"`.

## The parts

| Part | What it does |
|---|---|
| `crank` | A source: 32 RPM and 256 SU while you `turn(cell)` it (call that every frame while a button is held). It drives the cell it faces. |
| `water_wheel` | A source: 16 RPM and 512 SU when there's water in its metre or the one below. Its axle goes through both sides. |
| `engine` | A source: 64 RPM and 4096 SU while it has coal. `fuel(cell, inventory, count)` feeds it, and each coal lasts 20 s. It drives the cell it faces. |
| `shaft` | Carries rotation along its axis. |
| `cog` | Carries rotation along its axis, and turns the cogs next to it (same axis) the other way. |
| `drill` | Digs the metre in front of it voxel by voxel. It's driven from behind, and what it digs goes into a chest or belt beside it. |
| `mill` | Grinds what you put in (recipes with station `"mill"`). Driven from behind, its output goes out the front. |
| `press` | Presses what you put in (recipes with station `"press"`). Driven from behind, its output goes out the front. |
| `belt` | Carries items toward where it faces. It's driven by a shaft at its side, and belts in a row link up. |
| `chest` | Holds 18 slots. `chest(cell)` is its Inventory. |

## Stress and speed

Parts that touch the right way form a **network**:

- its speed is its fastest running source's;
- every machine uses **impact × RPM** stress units (SU): drill 4, mill 4, press 8, belt 1 per segment;
- if that's more than the sources' **capacity**, the network is **overstressed** and stops;
- if two sources would turn it opposite ways, it's **jammed** and stops.

`network(cell)` tells you `rpm`, `used`, `capacity`, `overstressed` and `jammed`, which is handy for a HUD like Create's goggles.

```silk
extends CharacterBody3D

every frame:
    aim = $"../Machines".aim($Camera3D, 6)
    if aim:
        n = $"../Machines".network(aim.cell)
        $"../Info".text = aim.kind + ": " + str(n.rpm) + " RPM, " + str(n.used) + " / " + str(n.capacity) + " SU" + (" OVERSTRESSED" if n.overstressed else "")
    if aim and pressed("use") and aim.kind == "crank":
        $"../Machines".turn(aim.cell)

on press build:
    aim = $"../Machines".aim($Camera3D, 6)
    if aim:
        $"../Machines".place("shaft", aim.place, "x+")  # next to the part you're looking at
```

- `place(kind, cell, facing)` puts a part in a cell and `remove(cell)` takes it out. `part_at(cell)` and `list()` say what's where.
- `aim(camera, reach)` gives the part you look at: its `cell`, `kind`, the side hit (`normal`) and the free cell in front of that side (`place`).
- `insert(cell, item, count)` puts items into a chest, a machine, an engine (coal) or the start of a belt.
- `info(cell)` shows a part's `rpm`, `fuel`, `input`, `output` and `progress`.

## Where things go

- A machine hands what it makes to a chest beside it, a belt that starts beside it, or the next machine in front.
- If there's nowhere to put it, the machine waits with it, so nothing is lost. If you set **Drops** to an ItemDrops node, it falls on the ground instead.
- Belts hand items to whatever is past their end.

## Survival

Set **Inventory** to the player's. Placing a part then uses that item (`"shaft"`, `"drill"` …) from the bag, and removing it gives it back, along with anything inside it. Make the parts at a Workbench.

**Drill Tier** is the hardest ground drills can dig. With Voxel World's tiers, 1 is stone and 2 is iron ore.

The parts and their numbers are in `parts.ts`, and the network rules are in `network.ts`, so you can add your own.
