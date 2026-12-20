import { describe, it, expect } from "vitest";
import { withPluginEnabled, pluginTemplate, pluginIdFor } from "../src/plugins/plugins";
import { compile } from "@engine/silk";

describe("plugins in the editor", () => {
  it("turning a plugin on or off edits project.json's list (order kept, no repeats)", () => {
    const pj = { name: "x", mainScene: "s", plugins: ["a"] };
    expect(withPluginEnabled(pj, "b", true).plugins).toEqual(["a", "b"]);
    expect(withPluginEnabled(pj, "a", true).plugins).toEqual(["a"]);
    expect(withPluginEnabled(pj, "a", false).plugins).toEqual([]);
    expect(withPluginEnabled({ name: "y", mainScene: "s" }, "c", true).plugins).toEqual(["c"]);
  });

  it("a plugin id comes from its name", () => {
    expect(pluginIdFor("My Cool Weather!")).toBe("my-cool-weather");
    expect(pluginIdFor("  ")).toBe("my-plugin");
  });

  it("New plugin makes a working template: manifest, a Silk node type, and a Help page", () => {
    const files = pluginTemplate("weather", "Weather", "Zeus");
    const manifest = JSON.parse(files["plugins/weather/plugin.json"]);
    expect(manifest).toMatchObject({ id: "weather", name: "Weather", version: "0.1.0", author: "Zeus" });
    const nodeFile = Object.values(manifest.nodes as Record<string, { file: string }>)[0].file;
    const silk = files[`plugins/weather/${nodeFile}`];
    expect(compile(silk, { file: nodeFile }).errors).toEqual([]);
    expect(files[`plugins/weather/${manifest.help[0]}`]).toMatch(/^# /);
  });
});
