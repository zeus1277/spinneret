import { describe, it, expect } from "vitest";
import * as THREE from "three";
import { Node2D, Sprite2D, CollisionShape2D, setTextureLoader } from "@engine/runtime";
import { screenToWorld, worldToScreen, zoomAt, pickTopmost, snapAngle, type View2D } from "../src/view2d/math";
import { createEditorStore } from "../src/state/editorStore";

const view: View2D = { centerX: 100, centerY: 50, zoom: 2 };

describe("2D view math", () => {
  it("screen ↔ world round-trips", () => {
    const w = screenToWorld(view, 800, 600, 400, 300);
    expect(w).toEqual({ x: 100, y: 50 });
    expect(screenToWorld(view, 800, 600, 420, 310)).toEqual({ x: 110, y: 55 });
    expect(worldToScreen(view, 800, 600, 110, 55)).toEqual({ x: 420, y: 310 });
  });

  it("zoomAt keeps the point under the cursor still", () => {
    const before = screenToWorld(view, 800, 600, 100, 100);
    const v2 = zoomAt(view, 800, 600, 100, 100, 2);
    expect(v2.zoom).toBe(4);
    const after = screenToWorld(v2, 800, 600, 100, 100);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it("zoom is clamped", () => {
    expect(zoomAt(view, 800, 600, 0, 0, 1000).zoom).toBe(64);
    expect(zoomAt(view, 800, 600, 0, 0, 0.00001).zoom).toBe(0.05);
  });

  it("snapAngle rounds to steps", () => {
    expect(snapAngle(22, 15)).toBe(15);
    expect(snapAngle(23, 15)).toBe(30);
    expect(snapAngle(-8, 15)).toBe(-15);
  });

  it("pickTopmost finds the sprite drawn on top, then plain nodes by their marker", async () => {
    const tex = new THREE.Texture();
    (tex as unknown as { image: unknown }).image = { width: 20, height: 20 };
    setTextureLoader(async () => tex);
    const root = new Node2D();
    const back = new Sprite2D();
    back.name = "Back";
    back.texture = "a.png";
    const front = new Sprite2D();
    front.name = "Front";
    front.texture = "a.png";
    front.position.set(5, 0);
    const marker = new Node2D();
    marker.name = "Spawn";
    marker.position.set(200, 200);
    root.addChild(back);
    root.addChild(front);
    root.addChild(marker);
    await back.loaded;
    await front.loaded;
    expect(pickTopmost(root, 6, 0, 1)?.name).toBe("Front");
    expect(pickTopmost(root, -9, 0, 1)?.name).toBe("Back");
    expect(pickTopmost(root, 203, 198, 1)?.name).toBe("Spawn");
    expect(pickTopmost(root, 500, 500, 1)).toBeNull();
    setTextureLoader(null);
  });

  it("collision shapes can be picked by their outline area", () => {
    const root = new Node2D();
    const s = new CollisionShape2D();
    s.name = "Ground";
    s.shape = { kind: "rect", size: [100, 10] };
    s.position.set(50, 100);
    root.addChild(s);
    expect(pickTopmost(root, 90, 103, 1)?.name).toBe("Ground");
  });
});

describe("2D edits are undoable", () => {
  it("beginEdit/endEdit records a 2D move as one step", () => {
    const root = new Node2D();
    const store = createEditorStore(root);
    const n = store.addNode("Sprite2D") as Sprite2D;
    store.beginEdit(n);
    n.position.set(30, 40);
    n.rotationDegrees = 45;
    store.endEdit(n);
    store.undo();
    expect(n.position.toArray()).toEqual([0, 0]);
    expect(n.rotationDegrees).toBeCloseTo(0);
    store.redo();
    expect(n.position.toArray()).toEqual([30, 40]);
  });
});

describe("picking tilemaps", () => {
  it("clicking a painted cell picks the TileMapLayer; empty cells don't", async () => {
    const { TileMapLayer, Node2D } = await import("@engine/runtime");
    const { pickTopmost } = await import("../src/view2d/math");
    const root = new Node2D();
    const map = new TileMapLayer();
    root.addChild(map);
    map.setCell(1, 0, 3); // 16px tiles → covers x 16..32, y 0..16
    root.object3d.updateMatrixWorld(true);
    expect(pickTopmost(root, 20, 8, 1)).toBe(map);
    expect(pickTopmost(root, 40, 8, 1)).toBeNull();
  });
});
