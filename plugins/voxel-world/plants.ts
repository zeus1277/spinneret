/**
 * How the little plants on grassy blocks look: blades of grass and flowers drawn in the shader (pixel by pixel, like
 * block art) on two crossed planes, swaying at their tips in the wind. Their corners carry where on the plant they
 * are (across, up) in the normal, so plants are lit as if facing the sky.
 */
import * as THREE from "three";
import { PLANT } from "./mesher";

export function plantShader(material: THREE.MeshStandardMaterial, time: { value: number }, wind: { value: number }): void {
  material.onBeforeCompile = (s) => {
    s.uniforms.plantTime = time;
    s.uniforms.plantWind = wind;
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float voxMat;\nuniform float plantTime;\nuniform float plantWind;\nvarying vec2 vPlantUV;\nflat varying float vPlantKind;\nvarying vec3 vPlantPos;")
      .replace(
        "#include <beginnormal_vertex>",
        `vPlantUV = normal.xy;
        vPlantKind = voxMat;
        vec3 objectNormal = vec3(0.0, 1.0, 0.0);
        #ifdef USE_TANGENT
          vec3 objectTangent = vec3(1.0, 0.0, 0.0);
        #endif`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vPlantPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        // the tips sway; the roots stay put
        float tip = vPlantUV.y * vPlantUV.y;
        float gust = 0.6 + 0.4 * sin(plantTime * 0.35 + vPlantPos.x * 0.05 + vPlantPos.z * 0.04);
        transformed.x += sin(vPlantPos.x * 2.1 + vPlantPos.z * 0.7 + plantTime * 2.4) * 0.09 * tip * plantWind * gust;
        transformed.z += cos(vPlantPos.z * 1.8 + vPlantPos.x * 0.5 + plantTime * 2.0) * 0.07 * tip * plantWind * gust;`,
      );
    s.fragmentShader = s.fragmentShader
      // lit as if facing the sky from either side (three.js would flip the back of a two-sided plane: black plants)
      .replace("#include <normal_fragment_begin>", "float faceDirection = 1.0;\nvec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;")
      .replace(
        "#include <common>",
        `#include <common>
        varying vec2 vPlantUV;
        flat varying float vPlantKind;
        varying vec3 vPlantPos;
        float pHash(float n) { return fract(sin(n * 91.345) * 47453.5453); }`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        // 16 × 16 pixels per plant, like the blocks
        vec2 px = (floor(vPlantUV * vec2(16.0, 16.0)) + 0.5) / 16.0;
        float seed = floor(vPlantPos.x * 4.0) * 13.0 + floor(vPlantPos.z * 4.0) * 7.0;
        bool keep = false;
        vec3 col = diffuseColor.rgb;
        if (vPlantKind < ${PLANT.grass}.5 || abs(vPlantKind - ${PLANT.tall}.0) < 0.5) {
          // blades: a few tapering spikes of different heights, leaning a little
          for (int k = 0; k < 5; k++) {
            float fk = float(k);
            float c = 0.12 + fk * 0.19 + (pHash(seed + fk) - 0.5) * 0.08;
            float h = 0.55 + pHash(seed + fk * 3.1) * 0.45;
            float lean = (pHash(seed + fk * 5.7) - 0.5) * 0.25 * px.y;
            float w = 0.085 * (1.0 - px.y / h);
            if (px.y < h && abs(px.x - c - lean) < w) keep = true;
          }
          col *= 0.62 + 0.5 * px.y; // darker at the roots
          col *= 0.92 + pHash(seed + floor(px.y * 16.0)) * 0.16;
        } else if (abs(vPlantKind - ${PLANT.fern}.0) < 0.5) {
          // a fern: fronds arching out from the middle, each with little leaflets along it
          for (int k = 0; k < 5; k++) {
            float fk = float(k) - 2.0;
            float reach = 0.55 + pHash(seed + fk * 2.3) * 0.4;
            float x = 0.5 + fk * 0.16 * px.y / reach * 1.4 - fk * 0.05 * px.y * px.y;
            float leaflet = 0.025 + 0.06 * (1.0 - px.y / reach) * step(0.5, fract(px.y * 9.0 + fk * 0.3));
            if (px.y < reach && abs(px.x - x) < leaflet + 0.025) keep = true;
          }
          col *= 0.7 + 0.4 * px.y;
          col *= 0.92 + pHash(seed + floor(px.x * 16.0)) * 0.14;
        } else if (vPlantKind > ${PLANT.redMushroom}.0 - 0.5) {
          // a mushroom: a pale stem under a round cap (red ones have white spots)
          vec3 stem = vec3(0.86, 0.8, 0.68);
          if (abs(px.x - 0.5) < 0.09 && px.y < 0.55) { keep = true; col = stem * (0.85 + 0.15 * px.y); }
          vec2 cap = (px - vec2(0.5, 0.5)) / vec2(0.42, 0.3);
          if (px.y > 0.42 && dot(cap, cap) < 1.0) {
            keep = true;
            col = diffuseColor.rgb * (0.8 + 0.3 * px.y);
            if (vPlantKind < ${PLANT.redMushroom}.5 && pHash(floor(px.x * 16.0) * 17.0 + floor(px.y * 16.0) + seed) > 0.78) col = vec3(0.95, 0.93, 0.88);
          }
        } else {
          // a flower: a stem with two leaves and a head of petals
          vec3 stem = vec3(0.09, 0.32, 0.05);
          if (abs(px.x - 0.5) < 0.05 && px.y < 0.7) { keep = true; col = stem; }
          if (px.y > 0.22 && px.y < 0.36 && abs(px.x - 0.5) < 0.22 && abs(px.x - 0.5) > 0.03 && abs((px.x - 0.5) * 0.6) > (px.y - 0.22) * 0.5 - 0.05) { keep = true; col = stem * 1.2; }
          vec2 head = px - vec2(0.5, 0.8);
          float r = length(head * vec2(1.0, 1.15));
          if (r < 0.17) { keep = true; col = diffuseColor.rgb * (0.85 + 0.3 * step(0.07, r)); }
          if (r < 0.05) col = vec3(0.95, 0.8, 0.2); // the middle
        }
        if (!keep) discard;
        diffuseColor.rgb = col;`,
      );
  };
  material.customProgramCacheKey = () => "voxel-plants";
}
