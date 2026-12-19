import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  AudioPlayer,
  AudioPlayer3D,
  Input,
  Node,
  SceneTree,
  setAudioBackend,
  serializeScene,
  deserializeScene,
  Audio,
  type AudioBackend,
} from "../src/index";

function fakeBackend(running = true) {
  const log: string[] = [];
  let resolveLoad: (() => void) | null = null;
  const state = { running, deferLoads: false };
  const backend: AudioBackend = {
    load: (url) =>
      state.deferLoads
        ? new Promise((r) => (resolveLoad = () => r(`buf:${url}`)))
        : Promise.resolve(`buf:${url}`),
    createVoice: (opts) => {
      let playing = false;
      log.push(`voice:${opts.positional ? "3d" : "2d"}`);
      return {
        setBuffer: (b) => log.push(`buffer:${b}`),
        play: () => {
          playing = true;
          log.push("play");
        },
        stop: () => {
          playing = false;
          log.push("stop");
        },
        setVolume: (v) => log.push(`volume:${v}`),
        setLoop: (l) => log.push(`loop:${l}`),
        setPlaybackRate: (r) => log.push(`rate:${r.toFixed(2)}`),
        isPlaying: () => playing,
        dispose: () => log.push("dispose"),
      };
    },
    resume: async () => {
      state.running = true;
      log.push("resume");
    },
    isRunning: () => state.running,
  };
  return { backend, log, state, finishLoad: () => resolveLoad?.() };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => Input.reset());
afterEach(() => setAudioBackend(null));

describe("audio", () => {
  it("autoplay starts in play mode only", async () => {
    const { backend, log } = fakeBackend();
    setAudioBackend(backend);
    const a = new AudioPlayer();
    a.stream = "assets/music.ogg";
    a.autoplay = true;
    new SceneTree(a, { mode: "edit" }).start();
    await flush();
    expect(log).toEqual([]);
    new SceneTree(a, { mode: "play" }).start();
    await flush();
    expect(log).toContain("play");
    expect(a.playing).toBe(true);
  });

  it("play before load starts once loaded", async () => {
    const f = fakeBackend();
    f.state.deferLoads = true;
    setAudioBackend(f.backend);
    const a = new AudioPlayer();
    a.stream = "assets/jump.wav";
    a.play();
    await flush();
    expect(f.log).not.toContain("play");
    f.finishLoad();
    await flush();
    expect(f.log).toContain("buffer:buf:assets/jump.wav");
    expect(f.log).toContain("play");
  });

  it("volume/loop forwarded", async () => {
    const { backend, log } = fakeBackend();
    setAudioBackend(backend);
    const a = new AudioPlayer();
    a.stream = "assets/a.wav";
    a.volume = 0.3;
    a.loop = true;
    a.play();
    await flush();
    expect(log).toContain("volume:0.3");
    expect(log).toContain("loop:true");
    a.volume = 0.8;
    expect(log).toContain("volume:0.8");
  });

  it("stop stops", async () => {
    const { backend, log } = fakeBackend();
    setAudioBackend(backend);
    const a = new AudioPlayer();
    a.stream = "assets/a.wav";
    a.play();
    await flush();
    a.stop();
    expect(log[log.length - 1]).toBe("stop");
    expect(a.playing).toBe(false);
  });

  it("stop before the sound loaded means it never starts", async () => {
    const f = fakeBackend();
    f.state.deferLoads = true;
    setAudioBackend(f.backend);
    const a = new AudioPlayer();
    a.stream = "assets/a.wav";
    a.play();
    a.stop();
    f.finishLoad();
    await flush();
    expect(f.log).not.toContain("play");
  });

  it("play waits for audio unlock then starts", async () => {
    const f = fakeBackend(false);
    setAudioBackend(f.backend);
    const target = new EventTarget();
    const detach = Input.attach(target);
    const a = new AudioPlayer();
    a.stream = "assets/a.wav";
    a.play();
    await flush();
    expect(f.log).not.toContain("play");
    target.dispatchEvent(Object.assign(new Event("keydown"), { code: "Space" }));
    await flush();
    await flush();
    expect(f.log).toContain("resume");
    expect(f.log).toContain("play");
    detach();
  });

  it("AudioPlayer3D uses a positional voice", async () => {
    const { backend, log } = fakeBackend();
    setAudioBackend(backend);
    const a = new AudioPlayer3D();
    a.stream = "assets/hum.wav";
    a.play();
    await flush();
    expect(log[0]).toBe("voice:3d");
  });

  it("stream serializes", () => {
    const root = new Node();
    const a = new AudioPlayer();
    a.stream = "assets/a.wav";
    a.volume = 0.5;
    a.autoplay = true;
    root.addChild(a);
    const back = deserializeScene(serializeScene(root)).children[0] as AudioPlayer;
    expect(back).toBeInstanceOf(AudioPlayer);
    expect(back.stream).toBe("assets/a.wav");
    expect(back.volume).toBe(0.5);
    expect(back.autoplay).toBe(true);
  });
});

describe("audio without a browser", () => {
  it("is silent instead of crashing when there's no Web Audio", async () => {
    const { setAudioBackend, getAudioBackend } = await import("../src/audio/audio");
    setAudioBackend(null);
    const b = getAudioBackend();
    const v = b.createVoice({ positional: false });
    expect(() => {
      v.play();
      v.stop();
    }).not.toThrow();
    expect(b.isRunning()).toBe(false);
    setAudioBackend(null);
  });
});

describe("audio buses and pitch", () => {
  afterEach(() => Audio.resetBuses());

  it("a player's volume is scaled by its bus and by master, live", async () => {
    const { backend, log } = fakeBackend();
    setAudioBackend(backend);
    const music = new AudioPlayer();
    music.stream = "assets/music.ogg";
    music.bus = "music";
    music.volume = 0.8;
    music.play();
    await flush();
    expect(log).toContain("volume:0.8");
    Audio.setBusVolume("music", 0.5);
    expect(log.at(-1)).toBe("volume:0.4");
    Audio.setBusVolume("master", 0.5);
    expect(log.at(-1)).toBe("volume:0.2");
    expect(Audio.getBusVolume("music")).toBe(0.5);
    // Other buses aren't touched by the music slider.
    const jump = new AudioPlayer();
    jump.stream = "assets/jump.wav";
    jump.play();
    await flush();
    expect(jump.bus).toBe("sfx");
    expect(log.at(-2)).toBe("volume:0.5"); // 1 × sfx 1 × master 0.5, then play
  });

  it("bus is saved with the scene and unknown names are kept as their own bus", () => {
    const a = new AudioPlayer();
    a.bus = "voice";
    Audio.setBusVolume("voice", 0.3);
    expect(Audio.getBusVolume("voice")).toBe(0.3);
    const copy = deserializeScene(serializeScene(a)) as AudioPlayer;
    expect(copy.bus).toBe("voice");
  });

  it("pitch sets the playback speed; pitchRandom varies it a little each play", async () => {
    const { backend, log } = fakeBackend();
    setAudioBackend(backend);
    const a = new AudioPlayer();
    a.stream = "assets/coin.wav";
    a.pitch = 1.5;
    a.play();
    await flush();
    expect(log).toContain("rate:1.50");
    a.pitch = 1;
    a.pitchRandom = 0.2;
    const rates = new Set<string>();
    for (let i = 0; i < 20; i++) {
      a.play();
      await flush();
      const r = Number(log.filter((l) => l.startsWith("rate:")).at(-1)!.slice(5));
      expect(r).toBeGreaterThanOrEqual(0.8);
      expect(r).toBeLessThanOrEqual(1.2);
      rates.add(r.toFixed(2));
    }
    expect(rates.size).toBeGreaterThan(1);
  });
});
