import { describe, it, expect, afterEach } from "vitest";
import * as THREE from "three";
import {
  WorldEnvironment,
  EnvironmentParts,
  DirectionalLight3D,
  OmniLight3D,
  MeshInstance3D,
  ModelInstance3D,
  Node3D,
  Viewport,
  setModelLoader,
  findEnvironment,
  serializeScene,
  deserializeScene,
} from "../src/index";

afterEach(() => setModelLoader(null));

describe("WorldEnvironment", () => {
  it("without one, the default look stays", () => {
    const scene = new THREE.Scene();
    const parts = new EnvironmentParts(scene);
    parts.apply(null);
    expect((scene.background as THREE.Color).getHexString()).toBe("4d5566");
    expect(scene.fog).toBeNull();
    expect(parts.ambient.intensity).toBeCloseTo(0.6);
    expect(parts.sky.visible).toBe(false);
  });

  it("applies sky, fog and ambient light — and removing it restores the default", () => {
    const scene = new THREE.Scene();
    const parts = new EnvironmentParts(scene);
    const env = new WorldEnvironment();
    env.background = "sky";
    env.skyTop = "#102040";
    env.fog = true;
    env.fogColor = "#aabbcc";
    env.fogNear = 5;
    env.fogFar = 50;
    env.ambientColor = "#ff0000";
    env.ambientEnergy = 0.3;
    parts.apply(env);
    expect(scene.background).toBeNull();
    expect(parts.sky.visible).toBe(true);
    expect((parts.skyMaterial.uniforms.top.value as THREE.Color).getHexString()).toBe("102040");
    expect(scene.fog).toBeInstanceOf(THREE.Fog);
    expect((scene.fog as THREE.Fog).far).toBe(50);
    expect(parts.ambient.color.getHexString()).toBe("ff0000");
    expect(parts.ambient.intensity).toBeCloseTo(0.3);
    env.background = "color";
    env.color = "#123456";
    parts.apply(env);
    expect((scene.background as THREE.Color).getHexString()).toBe("123456");
    expect(parts.sky.visible).toBe(false);
    parts.apply(null);
    expect(scene.fog).toBeNull();
    expect((scene.background as THREE.Color).getHexString()).toBe("4d5566");
  });

  it("is found anywhere in the scene, and saved", () => {
    const root = new Node3D();
    const env = new WorldEnvironment();
    env.bloom = true;
    root.addChild(new Node3D());
    root.children[0].addChild(env);
    expect(findEnvironment(root)).toBe(env);
    const copy = deserializeScene(serializeScene(env)) as WorldEnvironment;
    expect(copy.bloom).toBe(true);
  });

  it("the viewport uses it (no WebGL needed)", () => {
    const root = new Node3D();
    const env = new WorldEnvironment();
    env.background = "sky";
    root.addChild(env);
    const vp = new Viewport({} as HTMLCanvasElement, root, { createRenderer: () => ({ render() {}, setSize() {}, dispose() {} }) });
    vp.render();
    expect(vp.scene.background).toBeNull();
  });
});

describe("shadows", () => {
  it("lights cast shadows when asked", () => {
    const sun = new DirectionalLight3D();
    expect(sun.light.castShadow).toBe(false);
    sun.shadows = true;
    expect(sun.light.castShadow).toBe(true);
    const lamp = new OmniLight3D();
    lamp.shadows = true;
    expect(lamp.light.castShadow).toBe(true);
  });

  it("meshes cast and receive shadows, including a loaded model's parts", async () => {
    const m = new MeshInstance3D();
    expect(m.meshObject.castShadow).toBe(true);
    m.castShadow = false;
    m.receiveShadow = false;
    expect([m.meshObject.castShadow, m.meshObject.receiveShadow]).toEqual([false, false]);

    const part = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    const rig = new THREE.Group();
    rig.add(part);
    setModelLoader(async () => rig);
    const model = new ModelInstance3D();
    model.receiveShadow = false;
    model.model = "assets/x.glb";
    await model.loaded;
    expect([part.castShadow, part.receiveShadow]).toEqual([true, false]);
  });
});
