import type { Signal } from "../Signal";

/** Anything an AnimationTree can drive: AnimationPlayer, AnimatedSprite2D, ModelInstance3D. */
export interface Playable {
  play(name?: string): void;
  stop(): void;
  animationNames(): string[];
  isPlaying(): boolean;
  readonly animationFinished: Signal<[string]>;
}

export function isPlayable(n: unknown): n is Playable {
  if (!n || typeof n !== "object") return false;
  const p = n as Record<string, unknown>;
  return typeof p.play === "function" && typeof p.animationNames === "function" && typeof p.isPlaying === "function" && !!p.animationFinished;
}
