# Shaders

A shader changes how something is drawn, pixel by pixel: flash white when hit, glow with an outline, dissolve away, ripple like water. Shaders run on the graphics card, so they're fast.

## Use a ready-made one
1. In **FileSystem**, click **✨＋** and pick a starting point: Flash, Outline, Dissolve, Wave, Grayscale, or Blank.
2. Select a **Sprite2D** (or AnimatedSprite2D) and set its **Shader** to the new file.
3. Its settings appear under **Shader Params** in the Inspector. Change them there, or from code with `setShaderParam`.

## How a shader file looks
```glsl
// Settings ("uniforms"). The default comes after =.
uniform float amount = 0.0;
uniform vec4 tint : color = vec4(1.0, 0.0, 0.0, 1.0); // ": color" shows a colour picker

void fragment() {
  // COLOR starts as this pixel of the sprite. Change it.
  COLOR.rgb = mix(COLOR.rgb, tint.rgb, amount);
}
```

Built in:
- `COLOR`: the pixel's colour (red, green, blue, alpha from 0 to 1). Change it.
- `UV`: where in the image this pixel is (0 to 1 across and down).
- `TIME`: seconds, for animation.
- `TEXTURE`: the image. Read other pixels with `texture2D(TEXTURE, UV + offset)`.
- `TEXTURE_PIXEL_SIZE`: the size of one image pixel in UV units.
- `MODULATE`: the sprite's Modulate colour.
- `FRAME_RECT`: the area of the current frame on a sprite sheet (`x, y` = one corner, `z, w` = the other, in UV units). Keep `UV` inside it when you move pixels around, or you'll see bits of the next frame.

Setting types: `float`, `int`, `bool`, `vec2`, `vec3`, `vec4`. Shaders are written in GLSL, the language of graphics cards.

## When it goes wrong
Save the file and the sprite updates straight away. If the shader has a mistake, the sprite goes back to its normal look and **Output** says which line is wrong, e.g. `line 6: 'COLR' : undeclared identifier`.

## The whole screen
A **ScreenShader** node runs a shader over everything on screen, after it's drawn: **✨＋** has Vignette, CRT and Grayscale to start from. In a screen shader, `TEXTURE` is the finished picture and `UV` goes from the bottom-left (0, 0) to the top-right (1, 1) of the screen. Several ScreenShaders run one after another, in scene-tree order. See [Effects recipes](help:howto-effects).
