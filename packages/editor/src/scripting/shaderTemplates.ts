/** Starter shaders for "New shader". Sprite shaders go on a Sprite2D's Shader; screen ones on a ScreenShader. */
export type ShaderTemplate = { key: string; label: string; screen: boolean; code: string };

export const SHADER_TEMPLATES: ShaderTemplate[] = [
  {
    key: "blank",
    label: "Blank sprite shader",
    screen: false,
    code: `// A sprite shader. COLOR starts as the sprite's pixel; change it.
// Built in: UV, TIME (seconds), TEXTURE, TEXTURE_PIXEL_SIZE, FRAME_RECT, MODULATE.
uniform float strength = 1.0;

void fragment() {
  COLOR.rgb *= strength;
}
`,
  },
  {
    key: "flash",
    label: "Flash (hit flash)",
    screen: false,
    code: `// Turns the sprite a solid colour. Set "amount" from code when hit, then tween it back to 0.
uniform float amount = 0.0;
uniform vec4 flash_color : color = vec4(1.0, 1.0, 1.0, 1.0);

void fragment() {
  COLOR.rgb = mix(COLOR.rgb, flash_color.rgb, amount);
}
`,
  },
  {
    key: "outline",
    label: "Outline",
    screen: false,
    code: `// Draws an outline around the sprite. Leave a 1-pixel empty border in the image for it to show.
uniform vec4 outline_color : color = vec4(1.0, 1.0, 1.0, 1.0);
uniform float width = 1.0;

void fragment() {
  if (COLOR.a < 0.5) {
    vec2 p = TEXTURE_PIXEL_SIZE * width;
    float around = texture2D(TEXTURE, UV + vec2(p.x, 0.0)).a + texture2D(TEXTURE, UV - vec2(p.x, 0.0)).a
                 + texture2D(TEXTURE, UV + vec2(0.0, p.y)).a + texture2D(TEXTURE, UV - vec2(0.0, p.y)).a;
    if (around > 0.0) COLOR = outline_color;
  }
}
`,
  },
  {
    key: "dissolve",
    label: "Dissolve",
    screen: false,
    code: `// Breaks the sprite up into pixels. Tween "amount" from 0 to 1 to make it vanish.
uniform float amount = 0.0;
uniform vec4 edge_color : color = vec4(1.0, 0.6, 0.1, 1.0);

float noise(vec2 p) {
  return fract(sin(dot(floor(p), vec2(12.9898, 78.233))) * 43758.5453);
}

void fragment() {
  float n = noise(UV / TEXTURE_PIXEL_SIZE);
  if (n < amount) COLOR.a = 0.0;
  else if (n < amount + 0.08 && amount > 0.0) COLOR.rgb = edge_color.rgb;
}
`,
  },
  {
    key: "wave",
    label: "Wave (flag, water, heat)",
    screen: false,
    code: `// Ripples the sprite sideways over time. size is in pixels.
uniform float speed = 3.0;
uniform float size = 1.5;
uniform float waves = 6.0;

void fragment() {
  vec2 uv = UV;
  float across = (uv.y - FRAME_RECT.y) / (FRAME_RECT.w - FRAME_RECT.y); // 0 at the bottom of this frame, 1 at the top
  uv.x += sin(across * waves + TIME * speed) * size * TEXTURE_PIXEL_SIZE.x;
  // Stay inside this frame of the sprite sheet.
  if (uv.x < FRAME_RECT.x || uv.x > FRAME_RECT.z) COLOR.a = 0.0;
  else COLOR = texture2D(TEXTURE, uv) * MODULATE;
}
`,
  },
  {
    key: "grayscale",
    label: "Grayscale",
    screen: false,
    code: `// Drains the colour. amount 1 = black and white.
uniform float amount = 1.0;

void fragment() {
  float g = dot(COLOR.rgb, vec3(0.299, 0.587, 0.114));
  COLOR.rgb = mix(COLOR.rgb, vec3(g), amount);
}
`,
  },
  {
    key: "vignette",
    label: "Vignette (dark corners)",
    screen: true,
    code: `// Darkens the edges of the screen. Put it on a ScreenShader node.
uniform float strength = 0.6;
uniform float softness = 0.45;

void fragment() {
  float d = length(UV - 0.5) * 1.414; // 0 in the middle, 1 in the corners
  COLOR.rgb *= 1.0 - smoothstep(1.0 - softness, 1.0, d) * strength;
}
`,
  },
  {
    key: "crt",
    label: "CRT (old TV)",
    screen: true,
    code: `// Scanlines, a slight curve and colour fringes, like an old TV. Put it on a ScreenShader node.
uniform float scanlines = 0.25;
uniform float curve = 0.08;
uniform float fringe = 1.0;

void fragment() {
  vec2 p = UV - 0.5;
  p *= 1.0 + curve * dot(p, p);
  vec2 uv = p + 0.5;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    COLOR = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }
  vec2 shift = vec2(TEXTURE_PIXEL_SIZE.x * fringe, 0.0);
  COLOR = vec4(texture2D(TEXTURE, uv + shift).r, texture2D(TEXTURE, uv).g, texture2D(TEXTURE, uv - shift).b, 1.0);
  COLOR.rgb *= 1.0 - scanlines * (0.5 + 0.5 * sin(uv.y / TEXTURE_PIXEL_SIZE.y * 3.14159));
}
`,
  },
  {
    key: "screen-grayscale",
    label: "Grayscale (whole screen, e.g. when paused)",
    screen: true,
    code: `// Drains the colour from the whole screen. Put it on a ScreenShader node; turn it on with enabled.
uniform float amount = 1.0;

void fragment() {
  float g = dot(COLOR.rgb, vec3(0.299, 0.587, 0.114));
  COLOR.rgb = mix(COLOR.rgb, vec3(g), amount);
}
`,
  },
];

export function shaderTemplate(key: string): ShaderTemplate {
  return SHADER_TEMPLATES.find((t) => t.key === key) ?? SHADER_TEMPLATES[0];
}
