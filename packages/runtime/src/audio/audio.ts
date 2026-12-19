import * as THREE from "three";
import { Input } from "../input/Input";

/** One playing sound. */
export type Voice = {
  setBuffer(buffer: unknown): void;
  play(): void;
  stop(): void;
  setVolume(v: number): void;
  setLoop(loop: boolean): void;
  isPlaying(): boolean;
  dispose(): void;
};

/** How sounds are loaded and played. The default uses three.js + the browser's Web Audio. */
export type AudioBackend = {
  load(url: string): Promise<unknown>;
  createVoice(opts: { positional: boolean; object?: THREE.Object3D }): Voice;
  /** Browsers keep audio paused until the player clicks or presses a key. */
  resume(): Promise<void>;
  isRunning(): boolean;
};

let listener: THREE.AudioListener | null = null;

function threeBackend(): AudioBackend {
  listener ??= new THREE.AudioListener();
  const l = listener;
  const loader = new THREE.AudioLoader();
  return {
    load: (url) => loader.loadAsync(url),
    createVoice({ positional, object }) {
      const audio = positional ? new THREE.PositionalAudio(l) : new THREE.Audio(l);
      object?.add(audio);
      return {
        setBuffer: (b) => audio.setBuffer(b as AudioBuffer),
        play: () => {
          if (audio.isPlaying) audio.stop();
          audio.play();
        },
        stop: () => audio.isPlaying && audio.stop(),
        setVolume: (v) => audio.setVolume(v),
        setLoop: (loop) => audio.setLoop(loop),
        isPlaying: () => audio.isPlaying,
        dispose: () => {
          if (audio.isPlaying) audio.stop();
          audio.removeFromParent();
          audio.disconnect();
        },
      };
    },
    resume: () => l.context.resume(),
    isRunning: () => l.context.state === "running",
  };
}

/** Used where there's no Web Audio (tests, servers): everything works, nothing is heard. */
function silentBackend(): AudioBackend {
  return {
    load: async () => null,
    createVoice: () => {
      let playing = false;
      return {
        setBuffer() {},
        play: () => void (playing = false),
        stop: () => void (playing = false),
        setVolume() {},
        setLoop() {},
        isPlaying: () => playing,
        dispose() {},
      };
    },
    resume: async () => {},
    isRunning: () => false,
  };
}

const hasWebAudio = () =>
  typeof window !== "undefined" && typeof (window.AudioContext ?? (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext) !== "undefined";

let backend: AudioBackend | null = null;

/** Swap the audio backend (tests, custom engines). Pass null to use the default. */
export function setAudioBackend(b: AudioBackend | null): void {
  backend = b;
}

export function getAudioBackend(): AudioBackend {
  backend ??= hasWebAudio() ? threeBackend() : silentBackend();
  return backend;
}

/** The "ears" of the scene for 3D sound — the viewport keeps it on the active camera. */
export function getAudioListener(): THREE.AudioListener | null {
  return listener;
}

/** Resolves once audio is allowed to play (after the player's first click / key press). */
export function whenAudioReady(): Promise<void> {
  const b = getAudioBackend();
  if (b.isRunning()) return Promise.resolve();
  return new Promise((resolve) => {
    Input.onFirstInteraction(() => {
      b.resume().then(resolve, resolve);
    });
  });
}
