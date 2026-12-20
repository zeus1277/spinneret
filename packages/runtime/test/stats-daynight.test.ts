import { describe, it, expect } from "vitest";
import { Stat, DayNightCycle, Node, SceneTree, CanvasModulate } from "../src/index";

function play(...nodes: Node[]) {
  const root = new Node();
  for (const n of nodes) root.addChild(n);
  const tree = new SceneTree(root, { mode: "play" });
  tree.start();
  return tree;
}

describe("Stat", () => {
  it("stays between 0 and max, and says when it empties or fills (once per crossing)", () => {
    const hp = new Stat();
    hp.max = 10;
    hp.value = 10;
    const log: string[] = [];
    hp.changed.connect((v) => log.push(`=${v}`));
    hp.emptied.connect(() => log.push("empty"));
    hp.filled.connect(() => log.push("full"));
    hp.value -= 4;
    hp.value -= 100;
    hp.value -= 1;
    hp.value += 50;
    expect(hp.value).toBe(10);
    expect(log).toEqual(["=6", "=0", "empty", "=10", "full"]);
    expect(hp.fraction).toBe(1);
  });

  it("regen fills it over time; a negative regen drains it (hunger)", () => {
    const hunger = new Stat();
    hunger.max = 100;
    hunger.value = 100;
    hunger.regen = -10;
    let emptied = 0;
    hunger.emptied.connect(() => emptied++);
    const tree = play(hunger);
    tree.tick(2);
    expect(hunger.value).toBeCloseTo(80);
    for (let i = 0; i < 20; i++) tree.tick(1);
    expect(hunger.value).toBe(0);
    expect(emptied).toBe(1);
  });
});

describe("DayNightCycle", () => {
  it("is a world tint that follows the time of day", () => {
    const sky = new DayNightCycle();
    expect(sky).toBeInstanceOf(CanvasModulate);
    sky.time = 0.5; // noon
    expect(sky.color.toLowerCase()).toBe(sky.dayColor.toLowerCase());
    expect(sky.hour).toBe(12);
    expect(sky.isNight).toBe(false);
    sky.time = 0; // midnight
    expect(sky.color.toLowerCase()).toBe(sky.nightColor.toLowerCase());
    expect(sky.isNight).toBe(true);
  });

  it("time passes, with sunrise, sunset and new-day signals", () => {
    const sky = new DayNightCycle();
    sky.dayLength = 24; // one game hour per second
    sky.time = 5 / 24;
    const log: string[] = [];
    sky.sunrise.connect(() => log.push("sunrise"));
    sky.sunset.connect(() => log.push("sunset"));
    sky.newDay.connect((d) => log.push(`day ${d}`));
    const tree = play(sky);
    for (let i = 0; i < 24; i++) tree.tick(1);
    expect(log).toEqual(["sunrise", "sunset", "day 2"]);
    expect(sky.day).toBe(2);
    expect(sky.hour).toBeCloseTo(5);
  });

  it("a zero or negative day length just stops time", () => {
    const sky = new DayNightCycle();
    sky.dayLength = 0;
    sky.time = 0.3;
    const tree = play(sky);
    tree.tick(1);
    expect(sky.time).toBeCloseTo(0.3);
    expect(Number.isNaN(sky.hour)).toBe(false);
  });
});
