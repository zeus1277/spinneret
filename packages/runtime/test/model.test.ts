import { describe, it, expect, vi, afterEach } from "vitest";
import * as THREE from "three";
import {
  ModelInstance3D,
  setModelLoader,
  setResourceUrlResolver,
  resolveResourceUrl,
  serializeScene,
  deserializeScene,
} from "../src/index";

afterEach(() => {
  setResourceUrlResolver((p) => p);
  setModelLoader(null);
});

function objectNamed(name: string) {
  const o = new THREE.Object3D();
  o.name = name;
  return o;
}

describe("ModelInstance3D", () => {
  it("setting model loads via loader and adds the object", async () => {
    setResourceUrlResolver((p) => `/raw/${p}`);
    const urls: string[] = [];
    setModelLoader(async (url) => {
      urls.push(url);
      return objectNamed("tree-mesh");
    });
    const m = new ModelInstance3D();
    m.model = "assets/tree.glb";
    await m.loaded;
    expect(urls).toEqual(["/raw/assets/tree.glb"]);
    expect(m.object3d.children.map((c) => c.name)).toEqual(["tree-mesh"]);
    expect(resolveResourceUrl("x")).toBe("/raw/x");
  });

  it("newer model wins race", async () => {
    let releaseSlow!: () => void;
    setModelLoader((url) =>
      url.includes("slow")
        ? new Promise((r) => (releaseSlow = () => r(objectNamed("slow"))))
        : Promise.resolve(objectNamed("fast")),
    );
    const m = new ModelInstance3D();
    m.model = "assets/slow.glb";
    m.model = "assets/fast.glb";
    await m.loaded;
    releaseSlow();
    await new Promise((r) => setTimeout(r, 0));
    expect(m.object3d.children.map((c) => c.name)).toEqual(["fast"]);
  });

  it("failed load logs and leaves node empty", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    setModelLoader(async () => {
      throw new Error("bad file");
    });
    const m = new ModelInstance3D();
    m.model = "assets/broken.glb";
    await m.loaded;
    expect(m.object3d.children).toEqual([]);
    expect(String(err.mock.calls[0][0])).toContain('Failed to load model "assets/broken.glb"');
    err.mockRestore();
  });

  it("clearing model removes the object", async () => {
    setModelLoader(async () => objectNamed("x"));
    const m = new ModelInstance3D();
    m.model = "assets/a.glb";
    await m.loaded;
    m.model = "";
    await m.loaded;
    expect(m.object3d.children).toEqual([]);
  });

  it("model serializes as a string prop", async () => {
    setModelLoader(async () => objectNamed("x"));
    const m = new ModelInstance3D();
    m.model = "assets/a.glb";
    const json = serializeScene(m);
    expect(json.root.type).toBe("ModelInstance3D");
    expect(json.root.props.model).toBe("assets/a.glb");
    const back = deserializeScene(json) as ModelInstance3D;
    expect(back.model).toBe("assets/a.glb");
  });
});
