import { Node, type PropDef } from "../Node";
import { Signal } from "../Signal";
import { isPlayable, type Playable } from "./Playable";

export type SMState = { name: string; animation: string; x: number; y: number };
/**
 * `from: "*"` means from any state. `condition` is parameter names joined with "&&", each optionally "!"-negated
 * ("onFloor && !moving"). `atEnd` waits for the state's animation to finish. Both may be combined.
 */
export type SMTransition = { from: string; to: string; condition?: string; atEnd?: boolean };
export type StateMachine = { start: string; states: SMState[]; transitions: SMTransition[] };

/**
 * A state machine that picks which animation plays, like Godot's AnimationTree.
 * It drives a target that can play animations: AnimationPlayer, AnimatedSprite2D or ModelInstance3D.
 * Scripts flip parameters with `tree.set("moving", true)` and the machine follows its transitions.
 */
export class AnimationTree extends Node {
  static override readonly typeName: string = "AnimationTree";
  static override props: PropDef[] = [
    { name: "target", kind: "string" },
    { name: "machine", kind: "statemachine" },
    { name: "active", kind: "boolean" },
  ];

  /** Path (from this node) to what plays the animations. */
  target = "../AnimationPlayer";
  machine: StateMachine = { start: "", states: [], transitions: [] };
  active = true;
  /** (from, to) whenever the state changes. */
  readonly stateChanged = new Signal<[string, string]>();

  private params = new Map<string, boolean>();
  private _current = "";
  private finished = false;
  private bound: Playable | null = null;
  private unbind: (() => void) | null = null;
  private warned = false;

  get currentState(): string {
    return this._current;
  }

  set(param: string, value: boolean): void {
    this.params.set(param, !!value);
  }

  get(param: string): boolean {
    return this.params.get(param) ?? false;
  }

  parameterNames(): string[] {
    const names = new Set<string>();
    for (const t of this.machine.transitions)
      for (const term of (t.condition ?? "").split("&&")) {
        const n = term.trim().replace(/^!/, "").trim();
        if (n) names.add(n);
      }
    return [...names];
  }

  /** Jump straight to a state. */
  travel(state: string): void {
    const s = this.machine.states.find((x) => x.name === state);
    if (!s) return;
    const from = this._current;
    this._current = s.name;
    this.finished = false;
    this.playable()?.play(s.animation);
    if (from !== s.name) this.stateChanged.emit(from, s.name);
  }

  override _engineStart(): void {
    if (this.active && this.machine.start) this.travel(this.machine.start);
  }

  override _engineProcess(): void {
    if (!this.active) return;
    if (!this._current && this.machine.start) return this.travel(this.machine.start);
    if (!this.playable()) return;
    const candidates = [
      ...this.machine.transitions.filter((t) => t.from === this._current),
      ...this.machine.transitions.filter((t) => t.from === "*" && t.to !== this._current),
    ];
    for (const t of candidates) {
      const cond = t.condition?.trim();
      if (!cond && !t.atEnd) continue;
      if (cond && !this.holds(cond)) continue;
      if (t.atEnd && !this.finished) continue;
      this.travel(t.to);
      return;
    }
  }

  private holds(condition: string): boolean {
    return condition.split("&&").every((term) => {
      const s = term.trim();
      return s.startsWith("!") ? !this.get(s.slice(1).trim()) : this.get(s);
    });
  }

  private playable(): Playable | null {
    const node = this.getNode(this.target);
    if (node === this.bound && node) return this.bound;
    this.unbind?.();
    this.unbind = null;
    this.bound = null;
    if (!isPlayable(node)) {
      if (!this.warned) {
        this.warned = true;
        console.warn(
          `AnimationTree "${this.name}": target "${this.target}" ${node ? "can't play animations" : "wasn't found"}. ` +
            `Point it at an AnimationPlayer, AnimatedSprite2D or ModelInstance3D.`,
        );
      }
      return null;
    }
    this.bound = node;
    this.unbind = node.animationFinished.connect((name) => {
      const s = this.machine.states.find((x) => x.name === this._current);
      if (s && s.animation === name) this.finished = true;
    });
    return node;
  }
}
