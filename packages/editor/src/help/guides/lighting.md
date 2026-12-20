# 2D lighting

Lighting makes a level dark and lets lights, like torches or a lantern on the player, light it back up. Walls throw shadows.

## The three nodes
- **CanvasModulate**: darkens the whole world to its **Color** (e.g. `#202038` for night). Use one per scene.
- **PointLight2D**: a round light. **Range** is how far it reaches, **Energy** how bright, **Falloff** how quickly it fades (1 = soft, 3 = a tight bright spot), **Color** its tint.
- **LightOccluder2D**: a box or circle that blocks light and casts a shadow. In the editor it's drawn in purple; a light's range is the dashed yellow circle.

On a **TileMapLayer**, tick **Cast Shadows** and every solid tile blocks light too.

## Good to know
- Lights only reveal the world's real colours: they can't make things brighter than they are without lighting.
- The HUD (Labels, Panels, Buttons) is never darkened.
- The side of a wall that faces a light stays lit; the shadow falls behind it.
- A scene with no CanvasModulate and no lights costs nothing extra.
- With no CanvasModulate, lights just brighten (good for a sunset glow).

See [World recipes](help:howto-world) for torches, flicker and glowing pickups.
