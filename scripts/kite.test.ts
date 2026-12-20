/** The real engine running real .kite scripts (compiled by the same plugin the editor uses). */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { createGameRuntime, Input, PhysicsWorld2D, sceneHas2DPhysics, CharacterBody2D, type Node, type ScriptModule } from "@engine/runtime";

const PROJECT = path.resolve(__dirname, "fixtures/kite-game");
const read = (p: string) => JSON.parse(fs.readFileSync(path.join(PROJECT, p), "utf8"));

describe("Kite in the game", () => {
  it("a Kite script runs its hooks, moves with input, and reacts to signals", async () => {
    Input.reset();
    Input.setActions(read("project.json").input);
    let physics: PhysicsWorld2D | undefined;
    const rt = await createGameRuntime({
      fetchJSON: async (p) => read(p),
      loadScript: async (p) => (await import(path.join(PROJECT, p))) as ScriptModule,
      ensurePhysics: async (nodes: Node) => {
        if (!physics && sceneHas2DPhysics(nodes)) {
          physics = await PhysicsWorld2D.create();
          rt.tree.physics2d = physics;
          physics.addTree(rt.root);
        }
      },
    });
    await rt.changeScene("scenes/main.scene.json");
    rt.tree.start();
    const hero = rt.currentScene!.getNode<CharacterBody2D & { started: boolean; seconds: number; log: string[] }>("Hero")!;
    for (let i = 0; i < 5; i++) rt.tree.tick(1 / 60);
    expect(hero.started).toBe(true);
    expect(hero.log[0]).toBe("hello from Hero");
    Input.pressAction("move_right");
    for (let i = 0; i < 120; i++) rt.tree.tick(1 / 60);
    Input.releaseAction("move_right");
    expect(hero.globalPosition.x).toBeGreaterThan(50);
    expect(hero.seconds).toBe(2);
    expect(hero.log).toContain("touched Rock");
    expect(rt.tree.errors).toEqual([]);
  });

  it("a Kite mistake is reported with the file and line", async () => {
    await expect(import(path.join(PROJECT, "scripts/broken.kite"))).rejects.toThrow(/scripts\/broken\.kite line 4: I don't know what "positon" is\. Did you mean "position"\?/);
  });
});
