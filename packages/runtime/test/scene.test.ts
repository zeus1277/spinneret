import { describe, it, expect, vi } from "vitest";
import {
  Node,
  Node3D,
  MeshInstance3D,
  Camera3D,
  serializeScene,
  deserializeScene,
  type SceneJSON,
} from "../src/index";

function sample() {
  const root = new Node3D();
  root.name = "Main";
  const cube = new MeshInstance3D();
  cube.name = "Cube";
  cube.position.set(1, 2, 3);
  cube.color = "#ff8800";
  cube.mesh = { kind: "sphere", size: 2 };
  const cam = new Camera3D();
  cam.name = "Cam";
  cam.current = true;
  cam.fov = 60;
  root.addChild(cube);
  root.addChild(cam);
  return root;
}

describe("scene JSON", () => {
  it("round-trip preserves names, types, props and hierarchy", () => {
    const json = serializeScene(sample());
    const back = deserializeScene(JSON.parse(JSON.stringify(json)));
    expect(back).toBeInstanceOf(Node3D);
    expect(back.name).toBe("Main");
    const cube = back.getNode("Cube") as MeshInstance3D;
    expect(cube).toBeInstanceOf(MeshInstance3D);
    expect(cube.position.toArray()).toEqual([1, 2, 3]);
    expect(cube.color).toBe("#ff8800");
    expect(cube.mesh).toEqual({ kind: "sphere", size: 2 });
    const cam = back.getNode("Cam") as Camera3D;
    expect(cam.current).toBe(true);
    expect(cam.fov).toBe(60);
    expect(serializeScene(back)).toEqual(json);
  });

  it("rotation stored in degrees ([0, 90, 0])", () => {
    const n = new Node3D();
    n.rotation.y = Math.PI / 2;
    const json = serializeScene(n);
    const rot = json.root.props.rotation as number[];
    expect(rot.map((v) => Math.round(v))).toEqual([0, 90, 0]);
    const back = deserializeScene(json) as Node3D;
    expect(back.rotation.y).toBeCloseTo(Math.PI / 2);
  });

  it("script path survives round-trip", () => {
    const n = new MeshInstance3D();
    n.script = "scripts/Spin.ts";
    const json = serializeScene(n);
    expect(json.root.script).toBe("scripts/Spin.ts");
    expect(deserializeScene(json).script).toBe("scripts/Spin.ts");
  });

  it("unknown type loads as Node, keeps its props in the JSON on re-save, warns once", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const json: SceneJSON = {
      version: 1,
      root: {
        type: "Node",
        name: "root",
        props: {},
        children: [
          { type: "FancyThing", name: "A", props: { glow: 3 }, children: [] },
          { type: "FancyThing", name: "B", props: { glow: 4 }, children: [] },
        ],
      },
    };
    const root = deserializeScene(json);
    const a = root.getNode("A")!;
    expect(a.constructor).toBe(Node);
    expect(serializeScene(root)).toEqual(json);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('version other than 1 throws "Unsupported scene version"', () => {
    expect(() => deserializeScene({ version: 2 } as unknown as SceneJSON)).toThrow("Unsupported scene version");
  });
});
