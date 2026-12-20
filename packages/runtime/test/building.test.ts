import { describe, it, expect, afterEach } from "vitest";
import * as THREE from "three";
import {
  TileMapLayer, Node2D, Sprite2D, BuildGhost, SceneTree, SpriteBatcher, Input,
  setTextureLoader, setJSONLoader, serializeScene, deserializeScene,
} from "../src/index";

afterEach(() => {
  setTextureLoader(null);
  setJSONLoader(null);
  Input.setPointerMapper(null);
});

function stub() {
  setTextureLoader(async () => {
    const t = new THREE.Texture();
    (t as unknown as { image: unknown }).image = { width: 64, height: 32 };
    return t;
  });
  setJSONLoader(async () => ({ texture: "t.png", tileSize: [32, 32], tiles: { "1": { solid: true } }, terrains: [] }));
}

async function ground(shape: "square" | "isometric") {
  stub();
  const m = new TileMapLayer();
  m.name = "Ground";
  m.tileSet = "t.tileset.json";
  m.shape = shape;
  m.cellSize = shape === "isometric" ? [32, 16] : [16, 16];
  await m.loaded;
  for (let x = 0; x < 4; x++) for (let y = 0; y < 4; y++) m.setCell(x, y, 0);
  return m;
}

/** Put the mouse at a world point (the player does this through the camera). */
function mouseAt(p: { x: number; y: number }) {
  Input.setPointerMapper(() => p);
}

describe("TileMapLayer occupancy", () => {
  it("remembers what stands on a cell, and forgets it when that thing is freed", async () => {
    const m = await ground("square");
    const root = new Node2D();
    root.addChild(m);
    const chest = new Node2D();
    root.addChild(chest);
    expect(m.isCellFree(1, 1)).toBe(true);
    m.occupy(1, 1, chest);
    expect(m.occupant(1, 1)).toBe(chest);
    expect(m.isCellFree(1, 1)).toBe(false);
    root.removeChild(chest);
    expect(m.occupant(1, 1)).toBeNull();
    expect(m.isCellFree(1, 1)).toBe(true);
    m.occupy(2, 2, root);
    m.vacate(2, 2);
    expect(m.isCellFree(2, 2)).toBe(true);
  });

  it("solid tiles and unpainted cells aren't free", async () => {
    const m = await ground("square");
    m.setCell(3, 3, 1);
    expect(m.isCellFree(3, 3)).toBe(false);
    expect(m.isCellFree(9, 9)).toBe(false);
    expect(m.isCellFree(9, 9, { needsGround: false })).toBe(true);
  });
});

describe("Sprite2D opacity and offset", () => {
  it("are saved and used when drawing", async () => {
    stub();
    const s = new Sprite2D();
    s.texture = "x.png";
    await s.loaded;
    s.opacity = 0.5;
    s.offset = [0, -16];
    const copy = deserializeScene(serializeScene(s)) as Sprite2D;
    expect(copy.opacity).toBe(0.5);
    expect(copy.offset).toEqual([0, -16]);
    const root = new Node2D();
    root.addChild(s);
    const b = new SpriteBatcher();
    b.update(root);
    const g = (b.group.children.find((c) => (c as THREE.Mesh).visible) as THREE.Mesh).geometry;
    expect(g.getAttribute("tint").getW(0)).toBeCloseTo(0.5);
    const ys = [0, 1, 2, 3].map((i) => g.getAttribute("position").getY(i));
    expect(Math.max(...ys)).toBeCloseTo(0); // a 32-tall image centred, moved up 16: from -32 to 0
  });
});

async function ghostScene(shape: "square" | "isometric") {
  const root = new Node2D();
  const m = await ground(shape);
  root.addChild(m);
  const g = new BuildGhost();
  g.texture = "wall.png";
  g.map = "../Ground";
  root.addChild(g);
  await g.loaded;
  const tree = new SceneTree(root, { mode: "play" });
  tree.start();
  return { root, m, g, tree };
}

describe("BuildGhost", () => {
  it("snaps to the cell under the mouse (square), see-through and green when it can go there", async () => {
    const { m, g, tree } = await ghostScene("square");
    mouseAt({ x: 21, y: 37 }); // cell (1, 2)
    tree.tick(1 / 60);
    expect(g.cell).toEqual({ x: 1, y: 2 });
    expect(g.valid).toBe(true);
    expect(g.globalPosition).toEqual(m.mapToGlobal({ x: 1, y: 2 }));
    expect(g.modulate).toBe(g.validColor);
    expect(g.opacity).toBeLessThan(1);
  });

  it("works on iso maps and turns red on a solid, taken or unpainted cell", async () => {
    const { m, g, tree } = await ghostScene("isometric");
    mouseAt(m.mapToGlobal({ x: 2, y: 1 }));
    tree.tick(1 / 60);
    expect(g.cell).toEqual({ x: 2, y: 1 });
    expect(g.valid).toBe(true);
    m.setCell(2, 1, 1);
    tree.tick(1 / 60);
    expect(g.valid).toBe(false);
    expect(g.modulate).toBe(g.blockedColor);
    m.setCell(2, 1, 0);
    m.occupy(2, 1, g);
    tree.tick(1 / 60);
    expect(g.valid).toBe(false);
    mouseAt(m.mapToGlobal({ x: 8, y: 8 }));
    tree.tick(1 / 60);
    expect(g.valid).toBe(false);
    expect(g.visible).toBe(false); // off the map: hidden, not a stray red block
    mouseAt(m.mapToGlobal({ x: 1, y: 1 }));
    tree.tick(1 / 60);
    expect(g.visible).toBe(true);
  });

  it("canPlace adds your own rules; with no map it hides", async () => {
    const { m, g, tree } = await ghostScene("square");
    g.canPlace = (c) => c.x !== 0;
    mouseAt(m.mapToGlobal({ x: 0, y: 0 }));
    tree.tick(1 / 60);
    expect(g.valid).toBe(false);
    g.map = "../Nothing";
    tree.tick(1 / 60);
    expect(g.cell).toBeNull();
    expect(g.visible).toBe(false);
  });
});
