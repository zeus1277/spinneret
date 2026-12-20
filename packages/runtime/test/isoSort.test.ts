import { describe, it, expect, afterEach } from "vitest";
import * as THREE from "three";
import {
  TileMapLayer, Node2D, Sprite2D, SpriteBatcher, collectDrawables, setTextureLoader, setJSONLoader,
  serializeScene, deserializeScene, propsOf, PhysicsWorld2D,
} from "../src/index";

afterEach(() => {
  setTextureLoader(null);
  setJSONLoader(null);
});

function stubLoaders() {
  setTextureLoader(async () => {
    const t = new THREE.Texture();
    (t as unknown as { image: unknown }).image = { width: 64, height: 32 };
    return t;
  });
  setJSONLoader(async () => ({ texture: "t.png", tileSize: [32, 32], tiles: { "0": { solid: true } }, terrains: [] }));
}

async function isoMap() {
  stubLoaders();
  const map = new TileMapLayer();
  map.name = "Walls";
  map.tileSet = "iso.tileset.json";
  map.shape = "isometric";
  map.cellSize = [32, 16];
  await map.loaded;
  return map;
}

async function sprite(name: string, x: number, y: number) {
  stubLoaders();
  const s = new Sprite2D();
  s.name = name;
  s.texture = "hero.png";
  s.position.set(x, y);
  await s.loaded;
  return s;
}

describe("elevation", () => {
  it("is a Node2D property, saved only when not 0", () => {
    const n = new Node2D();
    expect(n.elevation).toBe(0);
    expect(propsOf(n).some((d) => d.name === "elevation")).toBe(true);
    expect(serializeScene(n).root.props.elevation).toBeUndefined();
    n.elevation = 16;
    const copy = deserializeScene(serializeScene(n)) as Node2D;
    expect(copy.elevation).toBe(16);
  });

  it("raises a sprite's picture without moving it (physics position stays)", async () => {
    const root = new Node2D();
    const s = await sprite("Hero", 0, 100);
    s.elevation = 16;
    root.addChild(s);
    const b = new SpriteBatcher();
    b.update(root);
    const mesh = b.group.children.find((c) => (c as THREE.Mesh).visible) as THREE.Mesh;
    const ys = [0, 1, 2, 3].map((i) => mesh.geometry.getAttribute("position").getY(i));
    expect(Math.max(...ys)).toBeCloseTo(100 + 16 - 16); // a 32-tall image centred on y 100, raised 16
    expect(s.position.y).toBe(100);
  });

  it("raises a tilemap layer's tiles", async () => {
    const m = await isoMap();
    m.elevation = 16;
    m.setCell(0, 0, 0);
    m.prepareDraw();
    const mesh = m.chunkGroup.children[0] as THREE.Mesh;
    mesh.updateWorldMatrix(true, false);
    const v = new THREE.Vector3().fromBufferAttribute(mesh.geometry.getAttribute("position") as THREE.BufferAttribute, 2).applyMatrix4(mesh.matrixWorld);
    expect(v.y).toBeCloseTo(8 - 16); // the diamond's bottom point, raised
  });
});

describe("Y Sort with isometric tilemaps", () => {
  it("splits the map into rows that interleave with the sprites by y", async () => {
    const world = new Node2D();
    world.ySort = true;
    const walls = await isoMap();
    walls.setCell(0, 0, 0); // row y 0
    walls.setCell(2, 0, 0); // row y 16
    walls.setCell(1, 1, 0); // row y 16 too (same anti-diagonal)
    walls.setCell(2, 2, 0); // row y 32
    world.addChild(walls);
    world.addChild(await sprite("Hero", 0, 20)); // between rows 16 and 32
    const order = collectDrawables(world).map((d) => (d instanceof Sprite2D ? d.name : `row ${(d as unknown as { rowY: number }).rowY}`));
    expect(order).toEqual(["row 0", "row 16", "Hero", "row 32"]);
  });

  it("on the same y, the tile row draws first; a higher elevation draws later", async () => {
    const world = new Node2D();
    world.ySort = true;
    const ground = await isoMap();
    ground.setCell(1, 1, 0); // row y 16
    const bridge = await isoMap();
    bridge.name = "Bridge";
    bridge.elevation = 16;
    bridge.setCell(1, 1, 0);
    world.addChild(bridge);
    world.addChild(ground);
    const hero = await sprite("Hero", 0, 16);
    world.addChild(hero);
    const names = () => collectDrawables(world).map((d) => (d instanceof Sprite2D ? d.name : `${(d as unknown as { layer: TileMapLayer }).layer.name}`));
    expect(names()).toEqual(["Walls", "Hero", "Bridge"]); // the bridge passes over the hero
    hero.elevation = 32; // the hero climbs above the bridge
    expect(names()).toEqual(["Walls", "Bridge", "Hero"]);
  });

  it("rows draw in order and a square map under Y Sort keeps working", async () => {
    const world = new Node2D();
    world.ySort = true;
    const walls = await isoMap();
    walls.setCell(0, 0, 0);
    walls.setCell(3, 3, 0);
    world.addChild(walls);
    const b = new SpriteBatcher();
    b.update(world);
    const rows = walls.rowGroup.children as THREE.Mesh[];
    expect(rows).toHaveLength(2);
    expect(walls.chunkGroup.visible).toBe(false);
    expect(rows[0].renderOrder).not.toBe(rows[1].renderOrder);
    world.ySort = false;
    b.update(world);
    expect(walls.chunkGroup.visible).toBe(true);
    expect(walls.rowGroup.visible).toBe(false);
  });
});

describe("height collision", () => {
  it("blockBelow makes every painted cell solid; edgeLayer walls in the painted area", async () => {
    stubLoaders();
    const plateau = new TileMapLayer();
    plateau.tileSet = "iso.tileset.json";
    plateau.shape = "isometric";
    plateau.cellSize = [32, 16];
    await plateau.loaded;
    plateau.setCell(0, 0, 1); // tile 1 isn't solid in the tileset
    plateau.setCell(1, 0, 1);
    plateau.blockBelow = true;
    plateau.collisionLayer = 1;
    plateau.edgeLayer = 2;
    const root = new Node2D();
    root.addChild(plateau);
    const world = await PhysicsWorld2D.create();
    world.addTree(root);
    world.step(1 / 60);
    // From below (layer 1): the plateau's cells are solid.
    expect(world.pointQuery({ x: 0, y: 0 }, { mask: 1 }).length).toBe(1);
    // On top (layer 2): the middle is open, the outside rim is a wall.
    expect(world.pointQuery({ x: 0, y: 0 }, { mask: 2 }).length).toBe(0);
    expect(world.pointQuery({ x: -16, y: 0 }, { mask: 2 }).length).toBe(1); // left point of cell (0,0): the edge
  });
});
