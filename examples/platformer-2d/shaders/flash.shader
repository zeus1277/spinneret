// Turns the sprite a solid colour. Set "amount" from code when hit, then tween it back to 0.
uniform float amount = 0.0;
uniform vec4 flash_color : color = vec4(1.0, 1.0, 1.0, 1.0);

void fragment() {
  COLOR.rgb = mix(COLOR.rgb, flash_color.rgb, amount);
}
