import { describe, it, expect } from "vitest";
import * as THREE from "three";
import { Node, Node3D, Camera3D, MeshInstance3D, Viewport, type RendererLike } from "../src/index";

function fakeRenderer() {
  const calls: { scene: THREE.Scene; camera: THREE.Camera }[] = [];
  const r: RendererLike = {
    render: (scene, camera) => calls.push({ scene, camera }),
    setSize: () => {},
    dispose: () => {},
  };
  return { r, calls };
}

const canvas = {} as HTMLCanvasElement;

describe("Viewport", () => {
  it("activeCamera picks the current Camera3D", () => {
    const root = new Node3D();
    const a = new Camera3D();
    const b = new Camera3D();
    b.current = true;
    root.addChild(a);
    root.addChild(b);
    const { r, calls } = fakeRenderer();
    const vp = new Viewport(canvas, root, { createRenderer: () => r });
    expect(vp.activeCamera()).toBe(b.camera);
    vp.render();
    expect(calls[0].camera).toBe(b.camera);
  });

  it("falls back to default camera when none", () => {
    const { r } = fakeRenderer();
    const vp = new Viewport(canvas, new Node3D(), { createRenderer: () => r });
    const cam = vp.activeCamera();
    expect(cam).toBeInstanceOf(THREE.PerspectiveCamera);
    expect(cam.position.toArray()).toEqual([0, 2, 5]);
  });

  it("top-level Node3D objects are added to scene", () => {
    const root = new Node();
    const cube = new MeshInstance3D();
    root.addChild(cube);
    const { r } = fakeRenderer();
    const vp = new Viewport(canvas, root, { createRenderer: () => r });
    vp.render();
    expect(cube.object3d.parent).toBe(vp.scene);
    const late = new MeshInstance3D();
    root.addChild(late);
    vp.render();
    expect(late.object3d.parent).toBe(vp.scene);
    root.removeChild(late);
    vp.render();
    expect(late.object3d.parent).toBeNull();
  });

  it("2D nodes go to the 2D scene, even under a 3D node", async () => {
    const { Node2D } = await import("../src/index");
    const root = new Node3D();
    const a = new Node2D();
    const b = new Node2D();
    root.addChild(a);
    a.addChild(b);
    const { r } = fakeRenderer();
    const vp = new Viewport(canvas, root, { createRenderer: () => r });
    vp.render();
    expect(a.object3d.parent).toBe(vp.scene2d);
    expect(b.object3d.parent).toBe(a.object3d);
  });
});
