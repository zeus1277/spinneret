import type { Node } from "./Node";
import { Signal } from "./Signal";
import { lerpValue } from "./animation/Animation";

export type EaseName =
  | "linear"
  | "inQuad"
  | "outQuad"
  | "inOutQuad"
  | "inCubic"
  | "outCubic"
  | "inOutCubic"
  | "inBack"
  | "outBack"
  | "outElastic"
  | "outBounce";

/** How far along (0..1, may overshoot) an ease is at time t (0..1). */
export function ease(name: EaseName, t: number): number {
  const c1 = 1.70158;
  switch (name) {
    case "linear":
      return t;
    case "inQuad":
      return t * t;
    case "outQuad":
      return 1 - (1 - t) * (1 - t);
    case "inOutQuad":
      return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
    case "inCubic":
      return t ** 3;
    case "outCubic":
      return 1 - (1 - t) ** 3;
    case "inOutCubic":
      return t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
    case "inBack":
      return (c1 + 1) * t ** 3 - c1 * t * t;
    case "outBack":
      return 1 + (c1 + 1) * (t - 1) ** 3 + c1 * (t - 1) ** 2;
    case "outElastic":
      return t <= 0 ? 0 : t >= 1 ? 1 : 2 ** (-10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;
    case "outBounce": {
      const n = 7.5625, d = 2.75;
      if (t < 1 / d) return n * t * t;
      if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
      if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
      return n * (t -= 2.625 / d) * t + 0.984375;
    }
  }
}

type Track = { target: Record<string, unknown>; key: string; to: unknown; from?: unknown };
type Step =
  | { kind: "to"; tracks: Track[]; seconds: number; ease: EaseName }
  | { kind: "delay"; seconds: number }
  | { kind: "call"; fn: () => void; done?: boolean };

const active = new Set<Tween>();

/**
 * Animate values over time from code, like Godot's create_tween():
 * `this.tween().to(this.position, { y: -20 }, 0.3, "outQuad").to(this.position, { y: 0 }, 0.3)`.
 * Steps run one after another; `.parallel()` makes the next step run together with the previous one.
 * A tween belongs to a node: it pauses with it and stops if the node is removed.
 */
export class Tween {
  /** Every step ran to the end. */
  readonly finished = new Signal<[]>();
  /** Resolves when the tween finishes or is killed: `await node.tween()....done`. */
  readonly done: Promise<void>;
  private resolveDone!: () => void;
  private groups: Step[][] = [];
  private join = false;
  private group = 0;
  private time = 0;
  private loopsLeft = 1;
  private started = false;
  private alive = true;
  private groupStarted = false;

  constructor(readonly owner: Node) {
    this.done = new Promise((r) => (this.resolveDone = r));
    active.add(this);
  }

  private add(step: Step): this {
    if (this.join && this.groups.length) this.groups[this.groups.length - 1].push(step);
    else this.groups.push([step]);
    this.join = false;
    return this;
  }

  /** Change properties of `target` to these values over `seconds`. Numbers, "#rrggbb" colours and number lists animate. */
  to<T extends object>(target: T, props: Partial<Record<keyof T, unknown>>, seconds: number, easing: EaseName = "linear"): this {
    const tracks = Object.entries(props).map(([key, to]) => ({ target: target as Record<string, unknown>, key, to }));
    return this.add({ kind: "to", tracks, seconds: Math.max(0, seconds), ease: easing });
  }

  /** Wait before the next step. */
  delay(seconds: number): this {
    return this.add({ kind: "delay", seconds: Math.max(0, seconds) });
  }

  /** Run a function at this point. */
  call(fn: () => void): this {
    return this.add({ kind: "call", fn });
  }

  /** The next step runs at the same time as the previous one. */
  parallel(): this {
    this.join = true;
    return this;
  }

  /** Play it `times` times in total (no number = forever). */
  loop(times = Infinity): this {
    this.loopsLeft = times;
    return this;
  }

  isRunning(): boolean {
    return this.alive;
  }

  /** Stop where it is. */
  kill(): void {
    if (!this.alive) return;
    this.alive = false;
    active.delete(this);
    this.resolveDone();
  }

  /** @internal Advance by dt seconds. */
  step(dt: number): void {
    this.started = true;
    let budget = dt;
    let guard = 0;
    while (this.alive && guard++ < 1000) {
      const g = this.groups[this.group];
      if (!g) return this.finish();
      if (!this.groupStarted) {
        // Values start from wherever they are when the step begins.
        for (const s of g) if (s.kind === "to") for (const tr of s.tracks) tr.from = structuredClone(tr.target[tr.key]);
        for (const s of g) if (s.kind === "call") s.done = false;
        this.groupStarted = true;
      }
      const length = Math.max(0, ...g.map((s) => (s.kind === "call" ? 0 : s.seconds)));
      const before = this.time;
      this.time = Math.min(length, before + budget);
      budget -= this.time - before;
      // Within a hair of the end counts as the end (frame times don't add up exactly).
      const ended = this.time >= length - 1e-6;
      for (const s of g) {
        if (s.kind === "to") {
          const t = ended || s.seconds <= 0 || this.time >= s.seconds - 1e-6 ? 1 : this.time / s.seconds;
          const e = ease(s.ease, t);
          for (const tr of s.tracks) tr.target[tr.key] = t >= 1 ? structuredClone(tr.to) : lerpValue(tr.from, tr.to, e);
        } else if (s.kind === "call" && !s.done) {
          s.done = true;
          s.fn();
        }
      }
      if (!ended) return;
      this.time = 0;
      this.group++;
      this.groupStarted = false;
      if (this.group >= this.groups.length) {
        if (--this.loopsLeft > 0) this.group = 0;
        else return this.finish();
      }
      if (budget <= 1e-9) return;
    }
  }

  private finish() {
    if (!this.alive) return;
    this.alive = false;
    active.delete(this);
    this.finished.emit();
    this.resolveDone();
  }

  /** @internal Was it ever running in a game? */
  get hasStarted(): boolean {
    return this.started;
  }
}

/** Called by the SceneTree once a frame. */
export function stepTweens(root: Node, paused: boolean, dt: number): void {
  for (const t of [...active]) {
    if (!t.owner.isInside(root)) {
      // Its node was removed: stop quietly. (Not added yet: wait.)
      if (t.hasStarted) t.kill();
      continue;
    }
    if (t.owner.canProcess(paused)) t.step(dt);
  }
}
