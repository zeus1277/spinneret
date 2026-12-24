import { describe, expect, it } from "vitest";
import { DirectionalLight3D, Node3D, WorldEnvironment } from "@engine/runtime";
import { Sky, skyLook, sunDirection } from "./sky";

describe("Sky", () => {
  it("the sun rises at 6, is highest at noon, sets at 18 and is down at midnight", () => {
    expect(sunDirection(6).y).toBeCloseTo(0, 5);
    expect(sunDirection(12).y).toBeGreaterThan(0.9);
    expect(sunDirection(18).y).toBeCloseTo(0, 5);
    expect(sunDirection(0).y).toBeLessThan(-0.9);
    // light is strong at noon, weak at night; sunsets are orange near the horizon
    expect(skyLook(sunDirection(12).y).lightPower).toBeGreaterThan(skyLook(sunDirection(0).y).lightPower * 3);
    const sunset = skyLook(sunDirection(18.1).y).horizon;
    expect(sunset.r).toBeGreaterThan(sunset.b * 1.5);
  });

  it("passes time, starts new days, drives the sun and the environment, and saves", () => {
    const root = new Node3D();
    const env = new WorldEnvironment();
    env.name = "WorldEnvironment";
    const sun = new DirectionalLight3D();
    sun.name = "Sun";
    const sky = new Sky();
    root.addChild(env);
    root.addChild(sun);
    root.addChild(sky);
    sky.dayMinutes = 1; // a whole day in a minute
    sky.setTime(23.9);
    const days: number[] = [];
    sky.newDay.connect((d) => days.push(d));
    (sky as unknown as { _engineStart(): void })._engineStart();
    (sky as unknown as { _engineProcess(d: number): void })._engineProcess(1); // 1 s = 0.4 h
    expect(days).toEqual([1]);
    expect(sky.time).toBeCloseTo(0.3, 3);
    expect(sky.isNight).toBe(true);
    const nightAmbient = env.ambientEnergy;
    const nightLight = sun.light.intensity;
    sky.setTime(12);
    (sky as unknown as { _engineProcess(d: number): void })._engineProcess(0);
    expect(sky.isNight).toBe(false);
    expect(env.ambientEnergy).toBeGreaterThan(nightAmbient);
    expect(sun.light.intensity).toBeGreaterThan(nightLight);
    expect(sun.light.castShadow).toBe(true);
    // the light shines down from above at noon: from the light toward its target
    sun.object3d.updateMatrixWorld(true);
    const from = sun.light.getWorldPosition(sun.object3d.position.clone());
    const to = sun.light.target.getWorldPosition(sun.object3d.position.clone());
    expect(from.y).toBeGreaterThan(100); // high up
    expect(to.y - from.y).toBeLessThan(0); // shining downward
    const saved = sky.save();
    const other = new Sky();
    other.load(saved);
    expect(other.time).toBeCloseTo(12, 5);
    expect(other.day).toBe(1);
  });
});
