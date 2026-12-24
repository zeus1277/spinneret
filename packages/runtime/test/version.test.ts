import { describe, expect, it } from "vitest";
import { ENGINE_VERSION, engineTooOld, isOlderVersion } from "../src/index";

describe("engine version", () => {
  it("compares versions number by number and asks for an update only when needed", () => {
    expect(isOlderVersion("0.7.0", "0.8.0")).toBe(true);
    expect(isOlderVersion("0.9.0", "0.10.0")).toBe(true);
    expect(isOlderVersion("0.8.0", "0.8.0")).toBe(false);
    expect(isOlderVersion("1.0.0", "0.9.9")).toBe(false);
    expect(engineTooOld(ENGINE_VERSION)).toBeNull();
    expect(engineTooOld("0.1.0")).toBeNull();
    expect(engineTooOld(undefined)).toBeNull();
    expect(engineTooOld("99.0.0")).toMatch(/needs Spinneret 99\.0\.0 or newer.*Update Spinneret/);
  });
});
