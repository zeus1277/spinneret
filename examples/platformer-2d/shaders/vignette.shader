// Darkens the edges of the screen. Put it on a ScreenShader node.
uniform float strength = 0.6;
uniform float softness = 0.45;

void fragment() {
  float d = length(UV - 0.5) * 1.414; // 0 in the middle, 1 in the corners
  COLOR.rgb *= 1.0 - smoothstep(1.0 - softness, 1.0, d) * strength;
}
