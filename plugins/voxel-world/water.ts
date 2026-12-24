/**
 * How water looks: the surface ripples and drifts (drawn, never moved, so tiles never crack apart), catching the light like little waves, and the sides of falling
 * water stream downward. All in the shader (from the time and the position), so it costs nothing to keep moving.
 */
import * as THREE from "three";

/** The sky's colour near the horizon (the Sky node sets it through the day): water reflects it. */
export const WATER_SKY = { value: new THREE.Color("#cfe6f7") };

export function waterShader(material: THREE.MeshStandardMaterial, time: { value: number }): void {
  material.onBeforeCompile = (s) => {
    s.uniforms.waterTime = time;
    s.uniforms.waterSky = WATER_SKY;
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWN;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vWN = normal;
        // The surface sits a touch below the block's top. Every corner moves by the same amount: moving corners by
        // different amounts opens cracks where small water faces meet the edge of a big one (the waves are drawn instead).
        if (normal.y > 0.5) transformed.y -= 0.03;`,
      )
      .replace("#include <common>\nvarying vec3 vWPos;", "#include <common>\nuniform float waterTime;\nvarying vec3 vWPos;");
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float waterTime;
        uniform vec3 waterSky;
        varying vec3 vWPos;
        varying vec3 vWN;
        float wHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float wNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(wHash(i), wHash(i + vec2(1, 0)), f.x), mix(wHash(i + vec2(0, 1)), wHash(i + vec2(1, 1)), f.x), f.y);
        }
        // ripples: two layers of noise drifting different ways
        float ripples(vec2 p) {
          return wNoise(p * 1.6 + vec2(waterTime * 0.35, waterTime * 0.2)) * 0.6 + wNoise(p * 3.7 - vec2(waterTime * 0.25, -waterTime * 0.4)) * 0.4;
        }`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float wk = 0.0;
        if (vWN.y > 0.5) {
          // pixel-sized ripples on top, like block-game water
          vec2 p = floor(vWPos.xz * 16.0) / 16.0;
          float r = ripples(p);
          wk = (r - 0.5) * 0.5;
          diffuseColor.rgb *= 0.92 + wk;
          diffuseColor.rgb += vec3(0.08, 0.1, 0.12) * smoothstep(0.72, 0.9, r); // glints of light
          // looking across the water (not down into it) it mirrors the sky, more the flatter you look
          vec3 toEye = normalize(cameraPosition - vWPos);
          float fres = pow(1.0 - clamp(toEye.y, 0.0, 1.0), 4.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, waterSky * (0.85 + wk * 0.4), clamp(fres * 0.75, 0.0, 0.75));
          diffuseColor.a = mix(diffuseColor.a, 1.0, fres * 0.6);
        } else if (vWN.y < -0.5) {
          diffuseColor.rgb *= 0.8;
        } else {
          // falling water streams down the sides
          float along = abs(vWN.x) > 0.5 ? vWPos.z : vWPos.x;
          vec2 p = vec2(floor(along * 16.0) / 16.0, floor(vWPos.y * 16.0) / 16.0 + waterTime * 1.4);
          float st = wNoise(vec2(p.x * 6.0, p.y * 1.5));
          diffuseColor.rgb *= 0.85 + (st - 0.5) * 0.45;
          diffuseColor.rgb += vec3(0.06) * step(0.82, st);
        }`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        if (vWN.y > 0.5) {
          // tilt the surface normal with the ripples, so the light sparkles as they move
          vec2 p = vWPos.xz * 2.0;
          float e = 0.15;
          float dx = ripples(p + vec2(e, 0.0)) - ripples(p - vec2(e, 0.0));
          float dz = ripples(p + vec2(0.0, e)) - ripples(p - vec2(0.0, e));
          normal = normalize(normal + (viewMatrix * vec4(-dx * 1.2, 0.0, -dz * 1.2, 0.0)).xyz);
        }`,
      );
  };
  material.customProgramCacheKey = () => "voxel-water";
}
