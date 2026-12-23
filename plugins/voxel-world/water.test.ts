import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { waterShader } from "./water";

describe("water shader", () => {
  it("moves every corner of the surface by the same amount, so water tiles never crack apart", () => {
    const m = new THREE.MeshStandardMaterial();
    waterShader(m, { value: 0 });
    const shader = { uniforms: {} as Record<string, unknown>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
    m.onBeforeCompile(shader as never, null as never);
    const line = shader.vertexShader.split("\n").find((l) => l.includes("transformed.y"))!;
    expect(line).toBeTruthy();
    // no position- or time-based movement of the surface
    expect(line).not.toMatch(/vWPos|waterTime|sin\(/);
  });
});
