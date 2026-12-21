/** The Machines node in a Voxel World: placing parts, power, drills, mills, belts, chests, survival, saving. */
import { describe, it, expect, beforeEach } from "vitest";
import { Node3D, Camera3D, CharacterBody3D, CollisionShape3D, Inventory, Items, Recipes, PhysicsWorld, SceneTree } from "@engine/runtime";
import { VoxelWorld } from "../voxel-world/main";
import { ItemDrops } from "../workbench/main";
import { Machines } from "./main";

beforeEach(() => {
  Recipes.clear();
  Items.clear();
  Recipes.add({ id: "gravel", inputs: { cobble: 1 }, outputs: { gravel: 1 }, station: "mill" });
  Recipes.add({ id: "sheet", inputs: { iron_ingot: 1 }, outputs: { iron_sheet: 1 }, station: "press" });
});

// Flat world: ground top at voxel 39, so block row y = 9 is the top metre of ground and y = 10 is air.
async function setup(opts: { survival?: boolean; drops?: boolean } = {}) {
  const root = new Node3D();
  const world = new VoxelWorld();
  world.name = "World";
  world.viewDistance = 2;
  world.heightChunks = 3;
  world.standardWorld = false;
  world.livingWorld = false;
  root.addChild(world);
  const machines = new Machines();
  machines.name = "Machines";
  if (opts.drops) machines.drops = "../Drops";
  root.addChild(machines);
  const drops = new ItemDrops();
  drops.name = "Drops";
  root.addChild(drops);
  const player = new CharacterBody3D();
  player.name = "Player";
  const ps = new CollisionShape3D();
  ps.shape = { kind: "capsule", size: [0.6, 1.8, 0.6] };
  player.addChild(ps);
  const cam = new Camera3D();
  cam.name = "Camera3D";
  cam.position.y = 0.7;
  player.addChild(cam);
  const bag = new Inventory();
  bag.name = "Inventory";
  bag.size = 10;
  player.addChild(bag);
  player.position.set(-3.5, 11, 0.5);
  root.addChild(player);
  if (opts.survival) machines.inventory = "../Player/Inventory";
  const physics = await PhysicsWorld.create();
  physics.addTree(root);
  const tree = new SceneTree(root, { mode: "play", physics });
  tree.start();
  const run = (s: number, each?: () => void) => {
    for (let t = 0; t < s; t += 1 / 60) {
      each?.();
      tree.tick(1 / 60);
    }
  };
  run(0.2);
  return { world, machines, drops, player, cam, bag, run };
}
const c = (x: number, y: number, z: number) => ({ x, y, z });

describe("Machines", () => {
  it("parts go in empty block cells only, one per cell", async () => {
    const { machines } = await setup();
    expect(machines.place("shaft", c(0, 9, 0), "x+")).toBe(false); // that metre is ground
    expect(machines.place("shaft", c(0, 10, 0), "x+")).toBe(true);
    expect(machines.place("cog", c(0, 10, 0), "x+")).toBe(false);
    expect(() => machines.place("teleporter", c(1, 10, 0), "x+")).toThrow(/no machine part "teleporter"/);
    expect(machines.partAt(c(0, 10, 0))).toEqual({ kind: "shaft", facing: "x+" });
    expect(machines.remove(c(0, 10, 0))).toBe("shaft");
    expect(machines.partAt(c(0, 10, 0))).toBeNull();
  });

  it("a hand crank turns a drill that digs the metre in front of it into a chest beside it", async () => {
    const { machines, world, run } = await setup();
    world.removeShape("box", c(0, 36, 0), c(11, 39, 3)); // a trench for the crank, shaft and drill (block x 0–2)
    expect(machines.place("crank", c(0, 9, 0), "x+")).toBe(true);
    expect(machines.place("shaft", c(1, 9, 0), "x+")).toBe(true);
    expect(machines.place("drill", c(2, 9, 0), "x+")).toBe(true);
    world.removeShape("box", c(8, 36, 4), c(11, 39, 7)); // room for the chest beside the drill (z + 1)
    expect(machines.place("chest", c(2, 9, 1), "x+")).toBe(true);
    expect(machines.network(c(2, 9, 0))!.rpm).toBe(0); // nobody turning the crank
    run(1);
    expect(machines.chest(c(2, 9, 1))!.count("dirt")).toBe(0);
    run(4, () => machines.turn(c(0, 9, 0)));
    expect(machines.network(c(2, 9, 0))!.rpm).toBe(32);
    expect(machines.chest(c(2, 9, 1))!.count("dirt")).toBeGreaterThan(10); // grass and dirt from block (3, 9, 0)
    run(8, () => machines.turn(c(0, 9, 0)));
    let left = 0;
    for (let x = 12; x < 16; x++) for (let y = 36; y < 40; y++) for (let z = 0; z < 4; z++) if (world.get(c(x, y, z))) left++;
    expect(left).toBe(0); // the whole metre is dug out
    expect(machines.chest(c(2, 9, 1))!.count("dirt")).toBe(64);
  });

  it("overstressed: too many drills for a crank, and none of them turn", async () => {
    const { machines, world, run } = await setup();
    world.removeShape("box", c(0, 36, 0), c(15, 47, 15));
    machines.place("crank", c(0, 9, 1), "x+");
    machines.place("cog", c(1, 9, 1), "x+");
    machines.place("cog", c(1, 9, 0), "x+");
    machines.place("cog", c(1, 9, 2), "x+");
    for (const z of [0, 1, 2]) machines.place("drill", c(2, 9, z), "x+");
    run(0.5, () => machines.turn(c(0, 9, 1)));
    const n = machines.network(c(2, 9, 0))!;
    expect(n.overstressed).toBe(true);
    expect(n.rpm).toBe(0);
  });

  it("an engine burns coal to run a mill: cobble in, gravel out into the chest in front; no coal, no power", async () => {
    const { machines, bag, run } = await setup();
    machines.place("engine", c(0, 10, 0), "x+");
    machines.place("mill", c(1, 10, 0), "x+");
    machines.place("chest", c(2, 10, 0), "x+");
    expect(machines.insert(c(1, 10, 0), "cobble", 3)).toBe(3);
    run(2);
    expect(machines.network(c(1, 10, 0))!.rpm).toBe(0);
    bag.add("coal", 2);
    expect(machines.fuel(c(0, 10, 0), bag, 5)).toBe(2); // only what you have
    expect(bag.count("coal")).toBe(0);
    run(4);
    expect(machines.network(c(1, 10, 0))!.rpm).toBe(64);
    expect(machines.chest(c(2, 10, 0))!.count("gravel")).toBe(3);
    expect(machines.info(c(0, 10, 0)).fuel).toBeGreaterThan(0);
  });

  it("a belt carries items to the chest at its end", async () => {
    const { machines, run } = await setup();
    machines.place("crank", c(0, 10, -2), "z+");
    machines.place("shaft", c(0, 10, -1), "z+");
    for (const x of [0, 1, 2]) machines.place("belt", c(x, 10, 0), "x+");
    machines.place("chest", c(3, 10, 0), "x+");
    expect(machines.insert(c(0, 10, 0), "stick", 1)).toBe(1);
    run(1);
    expect(machines.chest(c(3, 10, 0))!.count("stick")).toBe(0); // not turning
    run(4, () => machines.turn(c(0, 10, -2)));
    expect(machines.chest(c(3, 10, 0))!.count("stick")).toBe(1);
  });

  it("a water wheel turns when there's water beside it", async () => {
    const { machines, world, run } = await setup();
    machines.place("water_wheel", c(0, 10, 0), "z+");
    machines.place("shaft", c(0, 10, 1), "z+");
    run(1.5);
    expect(machines.network(c(0, 10, 1))!.rpm).toBe(0);
    world.removeShape("box", c(0, 36, 0), c(3, 39, 3));
    world.shape("box", c(0, 36, 0), c(3, 39, 3), "water"); // a metre of water under it
    run(1.5);
    expect(machines.network(c(0, 10, 1))!.rpm).toBe(16);
  });

  it("output with nowhere to go waits in the machine (nothing is lost); with ItemDrops it falls on the ground", async () => {
    const { machines, bag, run } = await setup();
    machines.place("engine", c(0, 10, 0), "x+");
    machines.place("mill", c(1, 10, 0), "x+");
    bag.add("coal", 1);
    machines.fuel(c(0, 10, 0), bag, 1);
    machines.insert(c(1, 10, 0), "cobble", 2);
    run(4);
    expect(machines.info(c(1, 10, 0)).output).toEqual({ gravel: 1 }); // made one, and waits with it
    expect(machines.info(c(1, 10, 0)).input).toEqual({ item: "cobble", count: 1 }); // the other cobble is still there
    const two = await setup({ drops: true });
    two.machines.place("engine", c(0, 10, 0), "x+");
    two.machines.place("mill", c(1, 10, 0), "x+");
    two.bag.add("coal", 1);
    two.machines.fuel(c(0, 10, 0), two.bag, 1);
    two.machines.insert(c(1, 10, 0), "cobble", 2);
    two.run(4);
    expect(two.drops.list().reduce((a, d) => a + (d.item === "gravel" ? d.count : 0), 0)).toBe(2);
  });

  it("survival: placing uses the part from the bag, removing gives it back (with what's inside)", async () => {
    const { machines, bag } = await setup({ survival: true });
    expect(machines.place("chest", c(0, 10, 0), "x+")).toBe(false);
    bag.add("chest", 1);
    expect(machines.place("chest", c(0, 10, 0), "x+")).toBe(true);
    expect(bag.count("chest")).toBe(0);
    machines.chest(c(0, 10, 0))!.add("stick", 3);
    expect(machines.remove(c(0, 10, 0))).toBe("chest");
    expect(bag.count("chest")).toBe(1);
    expect(bag.count("stick")).toBe(3);
  });

  it("aims at a part from a camera", async () => {
    const { machines, player, cam, run } = await setup();
    machines.place("chest", c(-4, 10, -3), "x+"); // 3 m in front of the player (who looks down -z)
    cam.rotation.x = -0.3;
    run(1 / 60);
    const a = machines.aim(cam, 6)!;
    expect(a.cell).toEqual(c(-4, 10, -3));
    expect(a.kind).toBe("chest");
    expect(a.normal).toEqual(c(0, 0, 1));
    expect(a.place).toEqual(c(-4, 10, -2));
    player.rotation.y = Math.PI;
    run(1 / 60);
    expect(machines.aim(cam, 6)).toBeNull();
  });

  it("saves and loads parts, facing, chest contents and fuel", async () => {
    const { machines, bag } = await setup();
    machines.place("engine", c(0, 10, 0), "z-");
    machines.place("chest", c(2, 10, 0), "x+");
    machines.chest(c(2, 10, 0))!.add("cobble", 7);
    bag.add("coal", 1);
    machines.fuel(c(0, 10, 0), bag, 1);
    const data = JSON.parse(JSON.stringify(machines.save()));
    const { machines: other } = await setup();
    other.load(data);
    expect(other.partAt(c(0, 10, 0))).toEqual({ kind: "engine", facing: "z-" });
    expect(other.chest(c(2, 10, 0))!.count("cobble")).toBe(7);
    expect(other.info(c(0, 10, 0)).fuel).toBeGreaterThan(10);
  });

  it("turning parts visibly spin", async () => {
    const { machines, run } = await setup();
    machines.place("crank", c(0, 10, 0), "x+");
    machines.place("shaft", c(1, 10, 0), "x+");
    const before = machines.rotorAngle(c(1, 10, 0));
    run(0.5, () => machines.turn(c(0, 10, 0)));
    expect(machines.rotorAngle(c(1, 10, 0))).not.toBeCloseTo(before);
  });
});
