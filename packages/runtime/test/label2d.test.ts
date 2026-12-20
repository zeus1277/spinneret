import { describe, it, expect, afterEach } from "vitest";
import { Label2D, Node2D, SceneTree, serializeScene, deserializeScene, setTextRasterizer } from "../src/index";

afterEach(() => setTextRasterizer(null));

describe("Label2D (text in the world)", () => {
  it("has sensible defaults and saves its text and look", () => {
    const l = new Label2D();
    expect(l.text).toBe("Text");
    expect(l.fontSize).toBe(16);
    l.text = "+1";
    l.color = "#ffdd00";
    l.outlineSize = 2;
    const copy = deserializeScene(serializeScene(l)) as Label2D;
    expect(copy.text).toBe("+1");
    expect(copy.color).toBe("#ffdd00");
    expect(copy.outlineSize).toBe(2);
  });

  it("redraws its picture only when what it shows changes", () => {
    const drawn: string[] = [];
    setTextRasterizer((o) => {
      drawn.push(o.text);
      return { image: null, width: o.text.length * 10, height: 20 };
    });
    const root = new Node2D();
    const l = new Label2D();
    l.text = "Hi";
    root.addChild(l);
    new SceneTree(root, { mode: "play" }).start();
    l.prepareDraw();
    l.prepareDraw();
    expect(drawn).toEqual(["Hi"]);
    l.text = "Hello";
    l.prepareDraw();
    expect(drawn).toEqual(["Hi", "Hello"]);
    expect(l.size).toEqual({ width: 50, height: 20 });
  });

  it("align moves the text so its centre, left or right edge sits on the node", () => {
    setTextRasterizer((o) => ({ image: null, width: 40, height: 20 }));
    const l = new Label2D();
    l.prepareDraw();
    expect(l.textOffset()).toEqual({ x: 0, y: 0 }); // centre
    l.align = "left";
    l.prepareDraw();
    expect(l.textOffset()).toEqual({ x: 20, y: 0 });
    l.align = "right";
    l.prepareDraw();
    expect(l.textOffset()).toEqual({ x: -20, y: 0 });
  });
});

describe("Label2D opacity", () => {
  it("fades the text (handy with a tween)", () => {
    const l = new Label2D();
    expect(l.opacity).toBe(1);
    l.opacity = 0.25;
    l.prepareDraw();
    expect((l.object3d.children[0] as unknown as { material: { opacity: number } }).material.opacity).toBe(0.25);
  });
});

describe("Label2D drawing", () => {
  it("draws both faces, because the y-flip turns the mesh's front face away (found in the browser)", async () => {
    const THREE = await import("three");
    const l = new Label2D();
    const mesh = l.object3d.children[0] as unknown as { material: { side: number } };
    expect(mesh.material.side).toBe(THREE.DoubleSide);
  });
});
