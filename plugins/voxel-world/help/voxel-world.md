# Voxel World

<!-- keywords: buildings, house designs, my own houses, custom village, export building, building design, vegetation, tall grass, ferns, mushrooms, vines, falling leaves, loading, loading screen, progress, load progress, is loaded, preload, item models, item model, loom items, tool models, held item model, item icons, model block, shaped block, crafting table model, chest model, is ready at, spawn falls, sky, day, night, day night cycle, time of day, sunset, sunrise, moon, stars, clouds, shadows, wind, leaves sway, grass, flowers, plants, effects, particles, break particles, place pop, held item sway, bob, world settings, amplified, world type, biome size, caves amount, apply settings, village, villages, structures, buildings, windmill, watchtower, well, ruin, ruins, dungeon, dungeons, loot, chest, chests, generated buildings, glow, lantern, loading, slow loading, terrain loads slow, workers, background threads, view distance, render distance, far land, horizon, lod, level of detail, chunks loading, pop in, fog, look, looks, texture, pattern, speckle, grain, cracks, bricks, tiles, planks, ores, rocks, granite, marble, tree kinds, new materials, define material, own blocks, custom blocks, blocks.json, define block, loom blocks, send to game, path, paths, curve, curved wall, row, lay in a row, bend, track, rails, road, fence, sweep, survival, creative, tool tier, pickaxe, shovel, ore, iron, coal, inventory, voxel world, tiny voxels, water, lakes, bucket, fire, sand, gravel, falling sand, living world, flowing water, micro voxels, lay of the land, minecraft, dig, build, blueprint, prefab, chisel, shape tools, cylinder, cone, roof, wall, blocks, biomes, world generation, seed, ocean, continents, mountains, rivers, caves, taiga, jungle, savanna, swamp, birch, spruce, dark oak, acacia, tree shapes, cut down tree, fell, chop, logs, sticks, leaves fade, leaf decay, spawn, land near, block art, textures, pixel art, 16x16, mining, break time, hardness, hits, cracks, held item, hand, first person tool, pickaxe model, axe, shovel, punch -->

A world made of tiny voxels, 0.25 m cubes, so a 1 m block is 4 × 4 × 4. The ground and everything you build are made of the same voxels, like *Lay of the Land*. The world comes from a seed and has:

- rolling hills, forests with trees, deserts and snowy mountains;
- lakes with sand beaches;
- layers of dirt and stone, with caves underneath;
- bedrock at the bottom that can't be broken.

Only the part near the player is drawn and solid, so the world can be as big as you like.

## Setting it up

1. In a 3D scene, add a **VoxelWorld** with **+**. Leave it at the origin (0, 0, 0).
2. Add a first-person **Player** next to it: a **CharacterBody3D** with a capsule **CollisionShape3D** and a **Camera3D** at eye height. See "How do I make a first-person player" in Help.
3. Add a **DirectionalLight3D** (the sun) and a **WorldEnvironment** (the sky).

The properties:

- **Seed** chooses the world.
- **Follow** is the node it's drawn around (`../Player`). Nothing is ever built inside that node.
- **View Distance** is how many 8 m chunks are drawn in full each way (6 = 48 m, 10 = 80 m). Nearer chunks and the ones in front of the camera come first, and empty sky above the land costs nothing.
- **Use Workers** (on by default) makes and shapes chunks on background threads, like block games do, so the game keeps running smoothly while the land fills in. Chunks you've changed, and worlds made with `set_generator`, are still done on the main thread. Where background threads can't run (tests), everything is done on the main thread.
- **Far Distance** (metres, default 320) draws the land simply past that, out to the horizon, so mountains and coasts show from far off. It only works with the standard world. 0 turns it off.
- **Build Time** is how many milliseconds a frame may spend drawing new chunks (default 7). More fills the view faster but can stutter.
- For a soft edge, turn on **Fog** in the WorldEnvironment and set **Fog Far** a little under Far Distance.
- **Height Chunks** is how tall the world is (12 = 96 m; the sea is at 24 m).
- Turn off **Standard World** for flat ground at 10 m.

## Cells

A voxel's place is its **cell**: whole numbers like `{x: 8, y: 40, z: 8}`. Multiply by 0.25 for metres. `cell_at(position)` and `position_of(cell)` convert between the two.

## Aiming

```silk
extends CharacterBody3D

on press dig:
    aim = $"../World".aim($Camera3D, 6)  # what you look at, up to 6 m away (None if nothing)
    if aim:
        $"../World".dig(aim.cell, 2)

on press build:
    aim = $"../World".aim($Camera3D, 6)
    if aim:
        $"../World".set(aim.place, "planks")  # one voxel
```

`aim` gives you:

- `cell`: the voxel you hit;
- `place`: the empty voxel in front of it, where building goes;
- `normal`: the side you hit;
- `position`: the point you hit, in metres;
- `material` and `distance`.

## Changing the world

- `set(cell, "brick")` sets one voxel (`""` removes it). `get(cell)` says what's there (`""` for air).
- `dig(cell, radius)` digs a round hole. `fill(cell, radius, "dirt")` adds round ground. `paint(cell, radius, "sand")` changes the material without changing the shape.
- `place_block(cell, "planks")` places a 1 m block on the 1 m grid. It fills the empty part of that block, so it sits snugly on bumpy ground. `remove_block(cell)` removes one, and `block_cells(cell)` lists its 64 voxels.
- Building only fills empty space and never goes inside the player. Bedrock can't be changed.

## Shape tools

`shape(kind, a, b, material, hollow)` builds a shape between two cells and `remove_shape(kind, a, b)` removes one:

- `"box"`: corners a and b (`hollow` keeps only its shell);
- `"wall"`: a straight wall from a to b, from the lower height to the higher;
- `"roof"`: a sloped roof over the rectangle a to b, rising to a ridge;
- `"cylinder"`: a is the centre of its base, b sets the radius (sideways) and the top (`hollow` makes a round tower);
- `"cone"`: like the cylinder, narrowing to a point;
- `"sphere"` and `"cube"`: a is the centre, b sets the size.

`preview_shape(kind, a, b, hollow)` shows a see-through preview first and `hide_preview()` hides it.

```silk
extends CharacterBody3D

# Two clicks: the first sets corner a, the second builds.
corner = None

on press build:
    aim = $"../World".aim($Camera3D, 8)
    if not aim:
        return
    if corner == None:
        corner = aim.place
    else:
        $"../World".shape("box", corner, aim.place, "brick", True)
        $"../World".hide_preview()
        corner = None
```

## Blueprints (prefabs)

- `save_blueprint("Tower top", a, b)` saves everything between two cells under a name.
- `place_blueprint("Tower top", cell, turns)` puts it back with its lowest corner at `cell`, turned by `turns` quarter turns (0–3).
- `preview_blueprint(name, cell, turns)` shows where it would go.
- `blueprint_names()` lists them. `export_blueprint(name)` gives JSON text to share, and `import_blueprint(json)` adds one.

Air in a blueprint doesn't carve away what's already there.

## Paths and curves

Lay things in a row, and bend the row into a curve: walls, roads, fences, pipes, train track. A path goes from cell `a` to cell `b` and, if you give a `bend` cell, curves so it passes through it (the bend is the middle of the curve). Height goes smoothly from `a` to `b`. Paths can be up to 256 cells long.

- `build_path(a, b, bend, what, options)` builds along it (only into empty space) and returns the curve. `bend` can be `None` for a straight row.
  - If `what` is a **material**, it lays a solid ribbon. `options` can set `{"width": 3, "height": 4}` (both 1 by default): a curved wall is width 1 and a few tall, a road is a few wide and 1 tall.
  - If `what` is a **blueprint's name**, the blueprint is swept along the curve: its length runs along the path and repeats, its width goes across (centred on the path) and its height goes up. Save a short piece of track, fence or decorated wall as a blueprint, then lay it along any curve.
- `preview_path(a, b, bend, what, options)` shows it see-through first (red in survival when something's missing). `hide_preview()` hides it.
- `remove_path(a, b, bend, options)` carves the same ribbon out (`{"width": 3, "height": 2}`, or `{"what": "Track"}` for a blueprint's size).
- `path_cost(...)` says what a path is made of and `path_missing(...)` what's missing from the inventory (same arguments as `build_path`). In survival a path needs everything first, like a blueprint.
- `path(a, b, bend)` gives the curve without building anything. A curve has `length` (in cells), `at(t)` (the point at `t`, 0 at the start to 1 at the end), `at_distance(d)`, `direction(t)`, `points(step)` and `to_json()` (keep it in a save, and get it back with `VoxelPath.from(data)` in TypeScript).

Rows and curves with two keys: **R** starts a row (the next click sets where it ends), **C** bends it towards where you're aiming, and a click builds it. Right-click cancels.

```silk
extends CharacterBody3D

# R: start a row here.  C: bend it.  Click: build.  Right-click: cancel.
start = None
end = None
bend = None
bending = False
what = "brick"

def aimed():
    aim = $"../World".aim($Camera3D, 30)
    return aim.place if aim else None

every frame:
    if start == None:
        return
    spot = aimed()
    if spot == None:
        return
    if bending:
        bend = spot
    elif end == None:
        $"../World".preview_path(start, spot, None, what, {"height": 3})
        return
    $"../World".preview_path(start, end, bend, what, {"height": 3})

on press row:          # R
    start = aimed()
    end = None
    bend = None
    bending = False

on press curve:        # C
    if end != None:
        bending = True

on press build:        # left click
    if start == None:
        return
    if end == None:
        end = aimed()
        return
    $"../World".build_path(start, end, bend, what, {"height": 3})
    $"../World".hide_preview()
    start = None

on press cancel:       # right click
    start = None
    $"../World".hide_preview()
```

Add `row` (R), `curve` (C), `build` (left mouse) and `cancel` (right mouse) to the Input Map.

## How materials look

**Block art:** every material gets a 16 × 16 pixel picture for its block tops, sides and bottoms, made from its colour and look: grass with dirt sides, bark and rings on logs, planks, bricks, cobblestone, ore in stone, and so on. A 0.25 m voxel shows its piece of the block's picture, so carved blocks keep their look. Turn **Block Art** off on the VoxelWorld for plain colours with patterns instead. Names pick some pictures: anything ending in `_log` is a log, `stripped_` logs have no bark, names with `leaves`, `cobble`, `glass`, `cloth` or `concrete` get those pictures; otherwise the look's pattern decides (below).

Every voxel gets its own shade, and each material can have a **pattern** across its voxels, so the world doesn't look painted. The built-in materials already have one: grass has blades, stone cracks, wood grain up the log, planks boards, sand ripples, brick bricks and mortar, and ores glint.

`set_look(material, look)` changes one. A look has:

- `pattern`: `plain`, `speckle`, `grain` (lines up a log, rings on top), `cracks`, `blades`, `ripples`, `glints`, `bricks`, `tiles` or `planks`;
- `accent`: the pattern's colour (the cracks, the mortar, the glints…), like `"#5c5e64"`;
- `variation`: how much each voxel's shade differs, from 0 (flat) to 1;
- `amount`: how much of the pattern there is, 0 to 1;
- `scale`: the pattern's size in voxels (brick length, tile size, crack size…).

```silk
extends Node3D

on start:
    $"../World".set_look("stone", {pattern: "cracks", accent: "#55575d", variation: 0.25, amount: 0.7, scale: 8})
```

`look(material)` gives a material's look back.

## The standard world

It's made like Minecraft's, from the **Seed** (the same seed always makes the same world):

- **Land and sea:** continents and oceans with beaches, plains and hills, steep mountains with snowy peaks, and rivers winding to the sea. The sea is at 24 m.
- **Biomes:** `ocean`, `beach`, `river`, `plains`, `forest`, `birch_forest`, `dark_forest`, `taiga`, `snowy_plains`, `desert`, `savanna`, `jungle`, `swamp`, `mountains` and `snowy_peaks`. Colder up high, like real mountains.
- **Underground:** big open caves and long tunnels (some open at the surface), coal and iron at their own depths, bedrock at the bottom.
- **Blocks:** the ground is made of whole 1 m blocks, so it looks blocky like Minecraft; you still dig and build voxel by voxel.
- **Trees** are built voxel by voxel: trunks that taper, thin branches, and leaves in loose clumps. Each biome has its own kinds: `oak`, `big_oak`, `birch`, `dark_oak`, `spruce`, `tall_spruce`, `acacia`, `jungle`, `jungle_bush` and `swamp_oak`.

`land_near(x, z)` gives the nearest spot on dry land, for starting the player somewhere sensible:

```silk
extends CharacterBody3D

on start:
    var spot = $"../World".land_near(position.x, position.z)
    position.x = spot.x
    position.y = spot.y + 1.2
    position.z = spot.z
```

## Cutting trees down

Cut through a trunk (or a branch) so the part above has nothing holding it up, and that part comes down. The **felled** signal says where and what it gives: the trunk's wood (one per voxel, like digging) and **sticks** from the branches (if your game has a `stick` item). The tree's leaves fade by themselves a few seconds later; break them before then to keep them. `leaf_fade` is how long that takes (seconds, between two numbers: `[2, 14]`).

```silk
extends Node3D

on start:
    when $"../World".felled (at, drops):
        for d in drops:
            $"../Player/Inventory".add(d.item, d.count)
```

## Mining like a block game

Blocks take a few hits to break, and the right tool is faster:

- `break_info(cell, item)` says how long breaking the 1 m block there takes holding `item` (seconds), and whether it gives anything (`harvest`). The right tool (DIG's `tool`: shovel, axe or pick) is quicker the better it is (tier 1 ×2, tier 2 ×4, tier 3 ×6…). Your hand or the wrong tool is slow, and anything that needs a tool (stone, ores) gives nothing without it. In creative it's 0 (instant); bedrock and water never break (a huge number).
- How hard a material is: `hardness` in its definition (`define_material` or blocks.json), or the built-in ones (dirt 0.5, wood 2, stone 1.5, ores 3…).
- `crack(cell, progress)` shows cracks on the block (`progress` 0–1); `crack(None)` hides them.
- `mine_block(cell, item)` breaks the block once the time's up.

```silk
extends CharacterBody3D

progress = 0.0

every frame:
    world = $"../World"
    aim = world.aim($Camera3D, 6)
    if aim and pressed("use"):
        info = world.break_info(aim.cell, "")
        progress += delta / Math.max(0.05, info.seconds)
        world.crack(aim.cell, progress)
        if progress >= 1:
            world.mine_block(aim.cell, "")
            progress = 0.0
    else:
        progress = 0.0
        world.crack(None)
```

**HeldItem** shows what's in your hand, bottom right in first person: your hand, a pixel-style tool (items with `model` or `tool` "pick", "axe", "shovel" or "stick", in the item's `color`), or a little block of the material with its block art. Put it under the Camera3D, set **World** to the VoxelWorld, and set its `item` each frame. `swing()` swings it once; `mining = True` keeps swinging.

## Items and blocks made in Loom

Make what items look like in **Loom** (voxel models, 1/16 m cubes) and list them in blocks.json:

```json
"models": { "iron_pick": "models/items/iron_pick.loom", "bucket": "models/items/bucket.loom" },
"materials": [
  { "name": "crafting_table", "color": "#b88a55", "model": "models/blocks/crafting_table.loom", "tool": "axe" }
]
```

- **models**: an item's model is shown in the player's hand (HeldItem), lying on the ground (ItemDrops) and as its
  picture in the hotbar and bag. Flat models (tools, 2 cubes thick) are held side on, like a block game's.
- A material with a **model** is still a whole 1 m block to walk on, mine and place, but it's drawn with the model
  (a crafting table with legs, a chest with a lid, a lantern). Make it 16 × 16 × 16 cubes to fill the block. Add
  `"glow": true` for one that shines.
- The game reads the `.loom` files themselves: change a model in Loom, save, and press Play to see it.
- From a script: `$World.set_block_model("lantern", "models/blocks/lantern.loom")`, and for items see **ItemModels**.

Hold a player still until `$World.is_ready_at(position)` is true, so they don't fall through ground that's still
being built (a new world's spawn point can be far from where the scene put them).

## Day and night (Sky)

Add a **Sky** (🌅) next to your WorldEnvironment and DirectionalLight3D (named Sun). It draws a sky with a square sun,
a moon and stars, and blocky clouds drifting overhead, and runs a day: blue noon, orange sunrises and sunsets, dark
starry nights lit by the moon. It moves, tints and dims the sun light (with shadows near the camera) and sets the
WorldEnvironment's ambient light, sky and fog colours as the time passes. Water mirrors the sky's colour.

- **Time** is the hour (0–24): 6 sunrise, 12 noon, 18 sunset. **Day Minutes** is how long a day lasts (20, like a
  block game). Turn **Running** off to stop the clock.
- **Clouds**, **Cloud Height** and **Cloud Cover** (0–1); **Shadows** and **Shadow Distance** (metres).

```silk
$Sky.set_time(18)                  # sunset
if $Sky.is_night:
    spawn_monsters()
when $Sky.new_day (day):
    print("Day " + str(day))
var data = $Sky.save()             # and $Sky.load(data): the time and day count, for your save
```

## Wind, leaves and plants

- Leaves sway in the wind, and **plants** grow on top of grassy blocks: short grass, **tall grass** (about two blocks
  high), **ferns**, flowers (red, yellow, blue and white) and now and then a red or brown **mushroom**. Turn them off
  with **Plants**. They're decoration: they go away by themselves when you build on or dig the block.
- **Falling leaves**: leaves drift down from the trees near the player, tumble in the wind, land and fade.
  **Falling Leaves** sets how many (0 = none, 1 = normal, 2 = lots). They're only for looks.
- **Vines** hang from the edges of jungle and swamp trees, and a few dark oaks. They're leaves, so they sway too
  (and you get leaves if you dig them). Your own trees with the `jungle` or `swamp_oak` shape get them as well.
- **Wind** sets how strongly leaves and plants move, and how far falling leaves blow (0 = still, 1 = a breeze,
  2 = windy).

## Effects

With **Effects** on, chips fly while you mine, a block bursts into pieces when it breaks, and it pops when it's placed.
Make your own with `$World.burst(position, "stone", 20)`.

The **HeldItem** bobs as you walk, lags behind as you turn and comes up from below when you switch items (**Sway**,
0 = held still).

## New-world settings

- **World Type**: standard, **amplified** (huge mountains and deep valleys; the world is made at least 16 chunks
  tall) or flat.
- **Biome Size** (1 = normal, 0.25–4), and how many **caves** (0–2), how much **ore** (0–3), how many **trees** (0–3)
  and how common **structures** are (0–3). 0 means none.

From a script (for example with the choices from a MainMenu's Create World screen):

```silk
$World.apply_settings({seed: "12345", type: "amplified", biomeSize: 2, caves: 1.5, ores: 1, trees: 0.5, structures: 1})
```

Anything left out stays as it is. If the world is already showing, it's made again from the new settings.

## Loading before you play

A VoxelWorld builds the area around the player before the game starts, like a block game's "Loading terrain" screen.
It builds every chunk within **Preload Distance** chunks (0 = 5) from the ground down to two chunks under the lowest
ground there, and the player's own column all the way down. It builds faster while loading, then waits a few frames so
the shaders and materials are ready. The rest of the view distance, and caves further down, stream in while you play. You can ask how far along it is:

- `load_progress`: `{stage, done, total, fraction}`. The stage is "Loading blocks", then "Building terrain" (chunks
  `done` out of `total`), then "Preparing shaders", then "Ready". `fraction` goes from 0 to 1 and never goes backwards.
- `is_loaded`: true once it's ready. The `loaded` signal fires once, at that moment.

Loading starts again after `apply_settings`. A **LoadingScreen** (Inventory UI) shows all of this as a
progress bar; you can also check it yourself:

```silk
when $World.loaded:
    print("The world is ready")
```

## Villages, windmills and dungeons

The standard world can build structures as it's made, from your own blocks, the same for a seed every time:
**village** (houses facing a well, dirt paths, farms, lamp posts, a chest), **windmill** (with sails that turn),
**watchtower** (steps up to a lookout with a chest), **well**, **ruin** (broken walls, a buried chest) and **dungeon**
(rooms and corridors underground, a chest in each room), and **building** (one of your own designs, standing on its
own: see Your own buildings). None are built until your game asks for them.

In blocks.json:

```json
"structures": [
  { "kind": "village", "biomes": ["plains"], "chance": 0.25,
    "style": { "wall": "planks", "frame": "wood", "roof": "dark_planks", "path": "gravel", "light": "lantern", "chest": "chest" } },
  { "kind": "windmill", "biomes": ["plains", "savanna"], "chance": 0.15, "style": { "cloth": "white_cloth" } },
  { "kind": "dungeon", "biomes": [], "chance": 0.4, "style": { "wall": "mossy_cobble", "chest": "chest" } }
],
"loot": {
  "village": [{ "item": "bread", "min": 1, "max": 3 }, { "item": "iron_ingot", "chance": 0.3 }]
}
```

- The world is split into 96 m regions. Each may hold one structure on the surface: the first in the list whose biomes
  fit and whose `chance` comes up (so list rarer kinds first). Dungeons are rolled on their own, underground.
- **style** says which block each part is made of: wall, frame, roof, floor, foundation, path, glass, fence, light,
  chest, farmland, crop, water and cloth (the windmill's sails). Anything left out uses a plain default.
- For lights, make a glowing material (`"glow": true` in `materials`). Don't use fire: it spreads.
- Trees don't grow through structures, and the ground under them is levelled.
- **Wind Speed** (turns a second) is how fast windmill sails go.

From a script:

```silk
$World.add_structure("watchtower", {biomes: ["forest", "taiga"], chance: 0.2, style: {frame: "spruce_log"}})
$World.define_loot("tower", [{item: "arrow", min: 2, max: 8}])
var table = $World.loot_at(cell)        # "village", "tower", "ruin", "dungeon" or "" (none, or opened already)
var items = $World.open_loot(cell)      # [{item, count}]: the same for that chest every time; then it's opened
var near = $World.structures_near(position, 300)   # [{kind, x, y, z}] in metres
```

Opened chests are remembered in the world's save. Loot counts for materials (glass, planks…) are in blocks.

## Your own buildings, voxel by voxel

Build a house the way you'd build anything else: chisel, shape tools, single voxels, with window frames, beams, trims
and a shaped roof. Then copy it (two corners) to save it as a blueprint, and make it one of your game's buildings.
Its **front is the -z side** (the door goes there). Its **bottom metre (4 voxels) is its floor**, set into the
ground.

- `use: "village"` (the default): villages use your houses instead of the plain built-in ones. Each house faces the
  well, gets a path to its door and a loot spot in any chest. Give `biomes` to keep a house to villages there (desert
  houses for desert villages). Villages with no house of yours for their biome keep the built-in ones.
- `use: "alone"`: it stands on its own (a cabin, a tower, a shrine) in `biomes`, with `chance` per region.
- `weight`: how often it's picked compared with your other designs (1 = normal).

From a script, while the game is played from the editor (Play, or the desktop app), save it into your project:

```silk
var path = $World.export_building("my_house", {name: "Cottage", use: "village"})
```

That writes `buildings/cottage.json` and adds it to blocks.json's `"buildings"` list. It takes a moment; the
`building_saved (name, path, error)` signal says when it's done (error is "" when it worked). `biome_at(position)`
tells you the biome a spot is in, for example to make a house for the villages where you're standing. From then on, every new
village uses it whenever the game starts. You can also add designs while the game runs:
`$World.add_building("my_house", {use: "alone", biomes: ["forest"], chance: 0.2})`. It takes a blueprint's name or a
design file.

```json
"buildings": [
  { "file": "buildings/cottage.json", "use": "village", "weight": 2 },
  { "file": "buildings/hunters_cabin.json", "use": "alone", "biomes": ["forest", "taiga"], "chance": 0.2 }
]
```

A design file lists its materials by name, so it keeps working when you add more materials. A material the game
doesn't have is left out, with a warning. Structures already built keep their old houses; new ones use the new
designs. `building_names()` lists them, and `building_from_blueprint(name)` gives a blueprint as a design file.

## Your own materials, ores, rocks and trees

- `define_material({name, color, look, tool, tier, drop, item, clear})` adds a material (or changes one): its colour, its look, what digs it (`tool` and `tier`, like the built-in ones), what it drops (`drop`, or the material itself), its item's name, and `clear: True` for see-through ones like tinted glass. It gets an item, so it shows up in the creative bag.
- `add_ore(material, {rarity, min_y, max_y})` puts pockets of it in the stone between two heights (metres). `rarity` is 0 to 1.
- `add_rock(material, {size, amount, min_y, max_y})` puts big patches of another stone in the stone, like granite or marble. `size` is in metres.
- `add_tree(wood, leaves, {biomes, weight, height, shape})` adds a kind of tree to some biomes (by name, see above). `shape` is one of the tree shapes above (`oak` if you leave it out), `weight` says how common it is compared with the other kinds in that biome, and `height` is roughly how tall the trunk is in metres.
- After adding ores, rocks or trees once the world is running, `regenerate()` remakes the parts of the world nobody has changed.

The easiest place for all of this is the game's `blocks.json` (the same file Loom's **Send to game** writes). The world reads it when it starts:

```json
{
  "version": 1,
  "materials": [
    { "name": "marble", "color": "#e8e4dc", "look": { "pattern": "cracks", "accent": "#b8b4ac" }, "tool": "pick", "tier": 1 },
    { "name": "birch_log", "color": "#e6e0cf", "look": { "pattern": "grain", "accent": "#3b3b3b" }, "tool": "axe" },
    { "name": "birch_leaves", "color": "#9ccc65" }
  ],
  "rocks": [{ "material": "marble", "size": 6, "amount": 0.3, "maxY": 20 }],
  "ores": [{ "material": "marble", "rarity": 0.2 }],
  "trees": [{ "wood": "birch_log", "leaves": "birch_leaves", "biomes": ["birch_forest"], "shape": "birch", "weight": 1 }],
  "blocks": []
}
```

## Your own blocks

Make blocks and blueprints of your own in **Loom** (a voxel model, then **Send to game**). They're written into the game's `blocks.json`, and the world loads that file when it starts. Set the world's **Blocks** property to use another file, or leave it empty for none.

- A **block** is a 1 m block (4 × 4 × 4 voxels) with an item of its own. It shows up in the creative bag, `place_block(cell, "lantern")` puts a whole one down (snapped to the 1 m grid), and in survival placing it takes one from the inventory. Mining all of its voxels (with the tool it needs) gives the block back.
- A **blueprint** is any size: place it like any other blueprint (`place_blueprint("Arch", cell)`) or lay it along a path.
- Each colour becomes a material of its own (`lantern_1`, `lantern_2`…).
- `is_block("lantern")` says whether something is one of your blocks, and `block_names()` lists them.
- From a script, `define_block({id, name, kind, size, cells, palette, tool, tier})` adds one without Loom. `cells` lists every voxel, x fastest, then z, then y: 0 is air, 1 is the first colour in `palette`, and so on.

## The living world

With **Living World** on (it is by default), the world moves by itself, **Ticks Per Second** times a second (10):

- **Sand** falls, sinks through water, and slides into 45° piles. **Gravel** falls straight down.
- **Water** falls and flows toward drops nearby. When there's water on top of it, it spreads, so pools level out and go still. Water is never made or lost by flowing, so a lake you drain stays drained. Lakes stay still until something disturbs them, such as digging next to one.
- **Fire** spreads to leaves (fast), planks and wood (slower) and burns them away. It dies out after a while and goes out in water. Stone, sand, glass and grass don't burn.

Water and fire aren't solid: you can walk into them, and you can build in them. `aim` looks through them, unless you pass `True` third, as in `aim($Camera3D, 6, True)`, which hits water. That's how a bucket works:

```silk
extends CharacterBody3D

bucket = 0  # voxels of water in the bucket (64 = 1 m³)

on press scoop:
    aim = $"../World".aim($Camera3D, 6, True)
    if aim and aim.material == "water" and bucket == 0:
        bucket = $"../World".scoop(aim.cell, 64)

on press pour:
    aim = $"../World".aim($Camera3D, 6)
    if aim and bucket > 0:
        bucket -= $"../World".pour(aim.place, bucket)

on press light:
    aim = $"../World".aim($Camera3D, 6)
    if aim:
        $"../World".ignite(aim.place)
```

Set the materials directly too: `set(cell, "water")`, `set(cell, "sand")`. The simulation is in `sim.ts`:

- `sim.flammable` says how easily each material burns;
- `sim.flow_reach` is how far water looks for a drop.

## Survival and creative

Leave **Inventory** empty for **creative**: build anything for free, and dig anything but bedrock. Set it to the player's Inventory node (`../Player/Inventory`) for **survival**:

- **Digging needs the right tool.** Each material needs a tool kind and a tier (`DIG` in `grid.ts`):

  | Material | Needs |
  |---|---|
  | dirt, grass, sand, gravel, snow, clay | a shovel, or just your hands (tier 0) |
  | wood, planks | an axe, or hands |
  | stone, cobble, sandstone, brick, coal ore | a pick of tier 1 (wooden) |
  | iron ore | a pick of tier 2 (stone) |
  | bedrock | never |

  The player digs with the best tool they carry, so there's nothing to switch. A tool is any item with `tool` and `tier`: `Items.define({id: "stone_pick", tool: "pick", tier: 2, model: "pick", color: "#8a8c90"})`. `can_dig(cell)` says whether they can dig a cell right now.
- **What you dig goes into the inventory.** Stone gives cobble, grass gives dirt, coal ore gives coal, and glass breaks. Nothing is dug that wouldn't fit.
- **Building uses voxels from the inventory.** Shapes place as many as you have, while a 1 m block needs all 64. A blueprint needs every part: `blueprint_cost(name)` lists them and `blueprint_missing(name, cell, turns)` says what's still missing.
- For machines, `extract(cell, tier)` takes one voxel and returns what it drops, without a tool or the bag (the **Machines** plugin's drill uses it).
- Every material is also an item (a little block in its colour, stacks of 9,999), so it shows on a Workbench and in ItemDrops.
- The world has **coal ore** and **iron ore** in its stone (iron only deeper down).

## Saving

```silk
extends CharacterBody3D

on start:
    $"../World".load(SaveData.get("world"))

def save_game():
    SaveData.set("world", $"../World".save())  # your changes, your blueprints, and what's still moving
```

## Make it yours

- **Materials:** grass, dirt, stone, sand, sandstone, snow, wood, leaves, planks, brick, glass (see-through), cobble, gravel, clay, water, fire, coal ore, iron ore and bedrock. `materials()` lists them.
- **Colours and new materials:** `set_color("stone", "#7a7f8f")` changes a colour and `add_material("marble", "#eeeeea")` adds a material.
- **Your own world:** `set_generator(fn)` fills each chunk your own way.
- **The code:** all of it is in your project:
  - `grid.ts` is the world's voxels, `worldgen.ts` makes the standard world and its biomes, `trees.ts` the tree shapes and `fell.ts` cutting trees down;
  - `mesher.ts` is how it's drawn;
  - `shapes.ts` and `blueprint.ts` are the tools;
  - `sim.ts` is the living world;
  - `main.ts` is the node.
