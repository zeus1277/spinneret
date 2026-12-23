import { describe, it, expect } from "vitest";
import { checkForUpdate, type DesktopApi, type UpdateOffer } from "../src/desktop/updates";

function fakeApi(next: string | null) {
  const calls: string[] = [];
  const api: DesktopApi = {
    version: async () => "0.2.0",
    check: async () =>
      next === null
        ? null
        : {
        version: next,
        notes: "Particle editor",
        download: async (progress) => {
          calls.push("download");
          progress(50, 100);
          progress(100, 100);
        },
        install: async () => void calls.push("install"),
      },
    stopServer: async () => void calls.push("stop"),
    relaunch: async () => void calls.push("relaunch"),
  };
  return { api, calls };
}

describe("desktop updates", () => {
  it("offers a newer version with its notes", async () => {
    const { api } = fakeApi("0.3.0");
    const offer = await checkForUpdate(api);
    expect(offer).toMatchObject({ current: "0.2.0", next: "0.3.0", notes: "Particle editor" });
  });

  it("offers nothing when the app is up to date", async () => {
    expect(await checkForUpdate(fakeApi(null).api)).toBeNull();
  });

  it("offers nothing (and doesn't throw) when it can't reach GitHub", async () => {
    const { api } = fakeApi("0.3.0");
    api.check = async () => {
      throw new Error("offline");
    };
    expect(await checkForUpdate(api)).toBeNull();
  });

  it("updating downloads, stops the editor's server, installs, then restarts — in that order", async () => {
    const { api, calls } = fakeApi("0.3.0");
    const offer = (await checkForUpdate(api)) as UpdateOffer;
    const seen: number[] = [];
    await offer.update((done) => seen.push(done));
    expect(calls).toEqual(["download", "stop", "install", "relaunch"]);
    expect(seen).toEqual([0.5, 1]);
  });

  it("a failed download leaves the editor running", async () => {
    const { api, calls } = fakeApi("0.3.0");
    api.check = async () => ({
      version: "0.3.0",
      download: async () => {
        throw new Error("lost connection");
      },
      install: async () => void calls.push("install"),
    });
    const offer = (await checkForUpdate(api)) as UpdateOffer;
    await expect(offer.update(() => {})).rejects.toThrow("lost connection");
    expect(calls).toEqual([]);
  });
});
