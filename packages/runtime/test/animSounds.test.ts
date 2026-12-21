import { describe, it, expect, afterEach } from "vitest";
import { AnimationPlayer, AnimatedSprite2D, Node, Node2D, SceneTree, setAudioBackend, playSound, type AudioBackend } from "../src/index";

function fake() {
  const played: string[] = [];
  const backend: AudioBackend = {
    load: async (url) => url,
    createVoice: () => {
      let buf = "";
      return {
        setBuffer: (b) => void (buf = String(b)),
        play: () => void played.push(buf),
        stop: () => {},
        setVolume: () => {},
        setLoop: () => {},
        setPlaybackRate: () => {},
        isPlaying: () => false,
        dispose: () => {},
      };
    },
    resume: async () => {},
    isRunning: () => true,
  };
  setAudioBackend(backend);
  return played;
}
const flush = () => new Promise((r) => setTimeout(r, 0));
afterEach(() => setAudioBackend(null));

describe("playSound", () => {
  it("plays a sound file once, without a node", async () => {
    const played = fake();
    playSound("assets/coin.wav");
    playSound("");
    await flush();
    expect(played).toEqual([expect.stringContaining("assets/coin.wav")]);
  });
});

describe("sounds on an AnimationPlayer timeline", () => {
  function setup() {
    const root = new Node2D();
    const player = new AnimationPlayer();
    player.animations = {
      walk: { length: 1, loop: true, tracks: [{ path: ".", prop: "@sound", keys: [{ t: 0, v: "step0.wav" }, { t: 0.5, v: "step1.wav" }] }] },
    };
    root.addChild(player);
    const tree = new SceneTree(root, { mode: "play" });
    tree.start();
    return { tree, player };
  }

  it("each sound plays when the playhead passes its key, once per loop", async () => {
    const played = fake();
    const { tree, player } = setup();
    player.play("walk");
    await flush();
    expect(played.map((p) => p.split("/").pop())).toEqual(["step0.wav"]); // the key at 0 plays on start
    tree.tick(0.4);
    await flush();
    expect(played).toHaveLength(1);
    tree.tick(0.2); // passes 0.5
    tree.tick(0.5); // wraps: passes 0 (the loop point) again
    await flush();
    expect(played.map((p) => p.split("/").pop())).toEqual(["step0.wav", "step1.wav", "step0.wav"]);
    tree.tick(1); // a whole loop: each key once
    await flush();
    expect(played).toHaveLength(5);
  });

  it("seeking doesn't play the sounds it jumps over, and sound tracks don't set properties", async () => {
    const played = fake();
    const { player } = setup();
    player.play("walk");
    await flush();
    player.seek(0.9, true);
    await flush();
    expect(played).toHaveLength(1);
  });
});

describe("sounds on AnimatedSprite2D frames", () => {
  it("a frame's sound plays each time that frame is shown", async () => {
    const played = fake();
    const root = new Node();
    const s = new AnimatedSprite2D();
    s.data = { texture: "a.png", hframes: 4, vframes: 1, animations: { run: { frames: [0, 1, 2, 3], fps: 10, loop: true, sounds: { 1: "step.wav", 3: "step.wav" } } } };
    root.addChild(s);
    const tree = new SceneTree(root, { mode: "play" });
    tree.start();
    s.play("run");
    for (let i = 0; i < 8; i++) tree.tick(0.1); // two full loops
    await flush();
    expect(played.map((p) => p.split("/").pop())).toEqual(["step.wav", "step.wav", "step.wav", "step.wav"]);
  });
});
