/**
 * Plays the Pixel Hop example from its real scenes and scripts: title → level → collect every coin →
 * best time saved → back to the title. Textures and sounds are stubbed; physics is real.
 */
import { describe, it, expect, afterAll } from "vitest";
import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import {
  createGameRuntime,
  Game,
  SaveData,
  PhysicsWorld2D,
  sceneHas2DPhysics,
  setTextureLoader,
  setJSONLoader,
  setTextLoader,
  Area2D,
  Button,
  Label,
  Label2D,
  StaticBody2D,
  PointLight2D,
  TouchButton,
  VirtualJoystick,
  AnimatedSprite2D,
  collectLighting,
  TileMapLayer,
  type Node,
  type ScriptModule,
} from "@engine/runtime";

const PROJECT = path.resolve(__dirname, "../examples/platformer-2d");
const read = (p: string) => JSON.parse(fs.readFileSync(path.join(PROJECT, p), "utf8"));

// Shader files load straight from the example project.
setTextLoader(async (p) => fs.readFileSync(path.join(PROJECT, p), "utf8"));

afterAll(() => {
  setTextLoader(null);
  setTextureLoader(null);
  setJSONLoader(null);
  SaveData.setStorage(null);
});

/** Keep the game running (in real time) until `ok()` is true. */
async function until(rt: { tree: { tick(d: number): void } }, ok: () => boolean, ms = 8000) {
  const end = Date.now() + ms;
  while (!ok() && Date.now() < end) {
    rt.tree.tick(1 / 60);
    await new Promise((r) => setTimeout(r, 5));
  }
}

async function tick(rt: { tree: { tick(d: number): void } }, seconds: number) {
  for (let t = 0; t < seconds; t += 1 / 60) {
    rt.tree.tick(1 / 60);
    await Promise.resolve(); // let scene changes and spawns finish between frames
  }
  await new Promise((r) => setTimeout(r, 0));
}

describe("Pixel Hop, start to finish", () => {
  it("title → level → all coins → best time saved → back to the title", async () => {
    setTextureLoader(async () => {
      const t = new THREE.Texture();
      (t as unknown as { image: unknown }).image = { width: 64, height: 16 };
      return t;
    });
    setJSONLoader(async (p) => read(p));
    const memory = new Map<string, string>();
    SaveData.setStorage({
      getItem: (k) => memory.get(k) ?? null,
      setItem: (k, v) => void memory.set(k, v),
      removeItem: (k) => void memory.delete(k),
      key: (i) => [...memory.keys()][i] ?? null,
      get length() {
        return memory.size;
      },
    });
    const project = read("project.json");
    SaveData.setNamespace(project.name);

    let physics2d: PhysicsWorld2D | undefined;
    const rt = await createGameRuntime({
      fetchJSON: async (p) => (fs.existsSync(path.join(PROJECT, p)) ? read(p) : null),
      loadScript: async (p) => (await import(path.join(PROJECT, p))) as ScriptModule,
      autoload: project.autoload,
      ensurePhysics: async (nodes: Node) => {
        if (!physics2d && sceneHas2DPhysics(nodes)) {
          physics2d = await PhysicsWorld2D.create();
          rt.tree.physics2d = physics2d;
          physics2d.addTree(rt.root);
        }
      },
    });
    await rt.changeScene(project.mainScene);
    rt.tree.start();
    await tick(rt, 0.2);
    expect(rt.currentScene?.name).toBe("Title");
    expect(rt.currentScene?.getNode<Label>("Best")?.text).toMatch(/as fast as you can/);

    expect(rt.currentScene?.getNode<Button>("Night")).toBeTruthy();

    // Press Play.
    rt.currentScene!.getNode<Button>("Play")!.pressed.emit();
    await until(rt, () => rt.currentScene?.name === "Main");
    await tick(rt, 0.1);
    expect(rt.currentScene?.name).toBe("Main");
    const player = rt.currentScene!.getNode("Player")!;
    expect(Game.autoload("Global")).toBeTruthy();

    // M11: touch controls (hidden off touch screens), the player's flash shader.
    expect(rt.currentScene!.getNode<VirtualJoystick>("Stick")?.leftAction).toBe("move_left");
    expect(rt.currentScene!.getNode<TouchButton>("JumpButton")?.action).toBe("jump");
    const heroSprite = rt.currentScene!.getNode<AnimatedSprite2D>("Player/Sprite")!;
    expect(heroSprite.shader).toBe("shaders/flash.shader");

    // M10 extras: one-way planks, a lift you can ride, coins in a group.
    const level = rt.currentScene!.getNode<TileMapLayer>("Level")!;
    expect(level.getUsedCells().some(([x, y]) => level.isOneWay(x, y))).toBe(true);
    const lift = rt.currentScene!.getNode<StaticBody2D>("Lift")!;
    const liftY = lift.position.y;
    expect(Game.getNodesInGroup("coins")).toHaveLength(6);

    // Touch every coin.
    const coins = rt.currentScene!.getNode("Coins")!.children.filter((c): c is Area2D => c instanceof Area2D);
    expect(coins).toHaveLength(6);
    await tick(rt, 1);
    expect(lift.position.y).not.toBeCloseTo(liftY, 0); // it's going up and down
    coins[0].bodyEntered.emit(player as never);
    await tick(rt, 0.1);
    const popups = () => rt.currentScene!.children.filter((c) => c instanceof Label2D) as Label2D[];
    expect(popups().map((l) => l.text)).toEqual(["+1"]);
    expect(Number(heroSprite.getShaderParam("amount"))).toBeGreaterThan(0); // flashes on pickup
    for (const c of coins.slice(1)) c.bodyEntered.emit(player as never);
    await tick(rt, 1);
    expect(popups()).toHaveLength(0); // they float away and are freed
    expect(rt.currentScene!.getNode("Coins")!.children).toHaveLength(0);
    expect(rt.currentScene!.getNode<Label>("HUD/Score")?.text).toMatch(/All coins in [\d.]+s — new best/);

    // After a moment it's back to the title, which shows the saved best time.
    await tick(rt, 3);
    await until(rt, () => rt.currentScene?.name === "Title");
    await tick(rt, 0.1);
    expect(rt.currentScene?.name).toBe("Title");
    const best = SaveData.get("best", 0);
    expect(best).toBeGreaterThan(1);
    expect(rt.currentScene?.getNode<Label>("Best")?.text).toBe(`Best time: ${best.toFixed(1)}s`);
    expect(rt.tree.errors).toEqual([]);
  }, 20000);

  it("the night level: dark, torches that flicker, tilemap shadows, a vignette", async () => {
    const rt = await createGameRuntime({
      fetchJSON: async (p) => (fs.existsSync(path.join(PROJECT, p)) ? read(p) : null),
      loadScript: async (p) => (await import(path.join(PROJECT, p))) as ScriptModule,
      autoload: read("project.json").autoload,
      ensurePhysics: async (nodes: Node) => {
        if (sceneHas2DPhysics(nodes) && !rt.tree.physics2d) {
          const w = await PhysicsWorld2D.create();
          rt.tree.physics2d = w;
          w.addTree(rt.root);
        }
      },
    });
    await rt.changeScene("scenes/night.scene.json");
    rt.tree.start();
    await tick(rt, 0.2);
    const scene = rt.currentScene!;
    const lit = collectLighting(scene)!;
    expect(lit).not.toBeNull();
    expect(lit.ambient[0]).toBeLessThan(0.3);
    expect(lit.tileLayers).toHaveLength(1);
    const torches = scene.children.filter((c): c is PointLight2D => c instanceof PointLight2D);
    expect(torches.length).toBeGreaterThanOrEqual(2);
    const e1 = torches[0].energy;
    await tick(rt, 0.2);
    expect(torches[0].energy).not.toBe(e1); // flickering
    expect(scene.getNode("Player/Lamp")).toBeInstanceOf(PointLight2D);
    expect(scene.getNode("Vignette")).toBeTruthy();
    expect(Game.getNodesInGroup("coins").length).toBeGreaterThan(0);
    expect(rt.tree.errors).toEqual([]);
  }, 20000);
});
