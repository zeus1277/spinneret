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

describe("ModelInstance3D animation clips", () => {
  function animatedModel() {
    const root = objectNamed("rig");
    root.add(objectNamed("arm"));
    const track = new THREE.NumberKeyframeTrack("arm.position[x]", [0, 1], [0, 1]);
    root.animations = [new THREE.AnimationClip("Wave", 1, [track])];
    return root;
  }

  async function make(props: Partial<{ animation: string; autoplay: boolean; loop: boolean }>) {
    const { SceneTree, Node3D } = await import("../src/index");
    setModelLoader(async () => animatedModel());
    const root = new Node3D();
    const m = new ModelInstance3D();
    Object.assign(m, props);
    m.model = "assets/rig.glb";
    root.addChild(m);
    await m.loaded;
    const tree = new SceneTree(root, { mode: "play" });
    const arm = () => m.object3d.getObjectByName("arm")!;
    return { m, tree, arm };
  }

  it("lists the clips from the file", async () => {
    const { m } = await make({});
    expect(m.animationNames()).toEqual(["Wave"]);
  });

  it("autoplays the chosen clip and moves the model", async () => {
    const { m, tree, arm } = await make({ animation: "Wave", autoplay: true });
    tree.start();
    tree.tick(0.5);
    expect(arm().position.x).toBeCloseTo(0.5, 1);
    expect(m.isPlaying()).toBe(true);
  });

  it("non-looping clips finish once", async () => {
    const { m, tree } = await make({ loop: false });
    const done = vi.fn();
    m.animationFinished.connect(done);
    tree.start();
    m.play("Wave", 0);
    tree.tick(0.6);
    tree.tick(0.6);
    tree.tick(0.6);
    expect(done).toHaveBeenCalledTimes(1);
    expect(done).toHaveBeenCalledWith("Wave");
    expect(m.isPlaying()).toBe(false);
  });

  it("keeps its clip settings when saved", async () => {
    const { m } = await make({ animation: "Wave", autoplay: true, loop: false });
    const copy = deserializeScene(serializeScene(m)) as ModelInstance3D;
    expect([copy.animation, copy.autoplay, copy.loop]).toEqual(["Wave", true, false]);
  });
});

describe("isPlayable", () => {
  it("knows what an AnimationTree can drive", async () => {
    const { isPlayable, AnimationPlayer, AnimatedSprite2D, Node2D } = await import("../src/index");
    expect(isPlayable(new AnimationPlayer())).toBe(true);
    expect(isPlayable(new AnimatedSprite2D())).toBe(true);
    expect(isPlayable(new ModelInstance3D())).toBe(true);
    expect(isPlayable(new Node2D())).toBe(false);
    expect(isPlayable(null)).toBe(false);
  });
});
