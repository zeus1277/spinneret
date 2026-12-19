import type { PropDef } from "../Node";
import { Node } from "../Node";

/**
 * How the 3D world looks: background or sky, ambient light, fog, tone mapping and bloom (glow).
 * Put one anywhere in a scene; without it you get a plain grey background and a soft default light.
 */
export class WorldEnvironment extends Node {
  static override readonly typeName: string = "WorldEnvironment";
  static override props: PropDef[] = [
    { name: "background", kind: "enum", options: ["sky", "color"] },
    { name: "color", kind: "color" },
    { name: "skyTop", kind: "color" },
    { name: "skyHorizon", kind: "color" },
    { name: "skyBottom", kind: "color" },
    { name: "ambientColor", kind: "color" },
    { name: "ambientEnergy", kind: "number" },
    { name: "fog", kind: "boolean" },
    { name: "fogColor", kind: "color" },
    { name: "fogNear", kind: "number" },
    { name: "fogFar", kind: "number" },
    { name: "toneMapping", kind: "enum", options: ["none", "aces", "agx"] },
    { name: "exposure", kind: "number" },
    { name: "bloom", kind: "boolean" },
    { name: "bloomStrength", kind: "number" },
    { name: "bloomThreshold", kind: "number" },
    { name: "bloomRadius", kind: "number" },
  ];

  background: "sky" | "color" = "sky";
  color = "#4d5566";
  skyTop = "#3f7fd6";
  skyHorizon = "#cfe3f5";
  skyBottom = "#5b5f66";
  ambientColor = "#dfe8ff";
  ambientEnergy = 0.6;
  fog = false;
  fogColor = "#cfe3f5";
  fogNear = 20;
  fogFar = 120;
  toneMapping: "none" | "aces" | "agx" = "none";
  exposure = 1;
  bloom = false;
  /** How bright the glow is. */
  bloomStrength = 0.6;
  /** Only things brighter than this glow (0–1). */
  bloomThreshold = 0.8;
  bloomRadius = 0.4;
}

export function findEnvironment(root: Node): WorldEnvironment | null {
  if (root instanceof WorldEnvironment) return root;
  for (const c of root.children) {
    const e = findEnvironment(c);
    if (e) return e;
  }
  return null;
}
