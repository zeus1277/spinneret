# Milestone 11 — 2D lighting, touch controls, shaders

Zeus asked for the engine to compete with other 2D engines; Milestone 10's rulings deferred these three. 2D stays the focus, 3D must keep working, no new npm packages, and Help is updated in the same change as every feature (CLAUDE.md).

## Goals
- **2D lighting:** dark levels, torches, glowing pickups, light that walls block (shadows). The way Godot users expect: a `CanvasModulate` darkens the world, `PointLight2D`s light it back up, `LightOccluder2D`s and tilemap walls cast shadows.
- **Touch controls:** games play on phones. An on-screen joystick and buttons drive the same input actions as the keyboard, so scripts don't change. They hide on computers.
- **Shaders:** custom looks per sprite (hit flash, outline, dissolve, wave) and for the whole screen (CRT, vignette, grayscale), written in a small Godot-like GLSL format, with ready-made templates.

## Non-goals
- Normal maps, 3D-style lighting of 2D sprites, light masks/layers (later).
- A visual shader graph. Shaders on tilemaps or particles.
- Gestures (pinch, swipe) beyond what pointers give.

## Anti-goals
- Lighting must cost nothing when a scene has no CanvasModulate or lights (Pixel Hop unchanged).
- A broken shader must not black out the game: it falls back to the normal look and the error shows in Output.

## Approaches (my calls; Zeus handed me the how)
**Lighting.** (a) A light map: render the ambient colour plus each light (additive, with stencil shadows) into an off-screen texture, then multiply the 2D image by it, using a full-screen quad drawn last in the 2D scene. (b) Per-sprite lighting in the batch shader, looping over lights. (c) A deferred normal-map pipeline. **Picked (a):** one pass per light, no change to the sprite batcher, works with tilemaps, particles and Label2D for free, and stencil shadows are a known technique. (b) can't do shadows cheaply; (c) is far more than a first lighting system needs. Cost: the HUD isn't lit (it's DOM, which is what we want) and emissive sprites need a light on them for now.

**Shadows.** Every occluder edge is extruded away from the light into a quad, written into the stencil buffer; the light then draws only where the stencil is clear. Tilemaps cast shadows from the outer edges of solid tiles only (edges between two solid tiles are skipped), and only from tiles within the light's range.

**Shaders.** A `.shader` file holds a `void fragment()` that reads/writes `COLOR`, with `UV`, `TIME`, `TEXTURE`, `TEXTURE_PIXEL_SIZE` built in, like Godot's canvas_item shaders. `uniform` lines can have defaults (`uniform float speed = 2.0;`) and a `: color` hint; the engine strips these before compiling and shows each uniform in the Inspector. A sprite with a shader leaves the batch and draws with its own mesh. A `ScreenShader` node applies the same format to the whole frame (`TEXTURE` = the screen) through the post-processing chain. Alternatives: raw three.js ShaderMaterial (too hard for beginners) or a fixed list of effects (not open-ended); the templates give the fixed-list convenience anyway.

**Touch.** `Input.pressAction(action, strength)` / `releaseAction(action)` add a virtual input source. `TouchButton` and `VirtualJoystick` are UI controls (DOM elements with pointer events, so multi-touch just works) that call them. `showOn: "touch"` hides them unless the device has a touch screen; the editor always shows them. Touching the game also counts as the left mouse button.

## Rules a builder needs
- PointLight2D: `color`, `energy` (brightness, 1), `range` (radius px, 128), `falloff` (1 = smooth; higher = tighter), `shadows` (on), `enabled`.
- CanvasModulate: `color` (ambient, e.g. #303050). No CanvasModulate + lights → the ambient is white, so lights only brighten.
- LightOccluder2D: `shape` like CollisionShape2D (rect/circle). TileMapLayer: `castShadows` (off by default).
- Shader uniforms types: float, int, bool, vec2, vec3, vec4; `: color` on vec3/vec4 shows a colour picker. Script API: `setShaderParam(name, value)`, `getShaderParam(name)`.
- Templates (editor "New shader"): Flash, Outline, Dissolve, Wave, Grayscale; screen: Vignette, CRT, Grayscale.
- Export page and Play page: no page scroll/zoom from touches on the game.
- Pixel Hop: touch joystick + jump button (touch devices only).
