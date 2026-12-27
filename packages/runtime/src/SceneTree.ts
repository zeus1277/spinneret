import { silkLocation } from "./silkLines";
import { Node } from "./Node";
import type { PhysicsWorld } from "./physics/PhysicsWorld";
import type { PhysicsWorld2D } from "./physics2d/PhysicsWorld2D";
import { Input } from "./input/Input";
import { stepTweens } from "./tween";

export const PHYSICS_STEP = 1 / 60;
const MAX_PHYSICS_STEPS = 5;

export type SceneTreeOptions = { mode: "edit" | "play"; physics?: PhysicsWorld; physics2d?: PhysicsWorld2D };

/** Runs a node tree: calls _ready once, then _process / _physicsProcess every frame (play mode only). */
export class SceneTree {
  readonly root: Node;
  readonly mode: "edit" | "play";
  /** Set (or replaced) by the player when a scene needs physics. */
  physics?: PhysicsWorld;
  physics2d?: PhysicsWorld2D;
  /** Nodes that have had _ready. Nodes added later are readied at the start of the next tick. */
  private started = new WeakSet<Node>();
  readonly errors: { path: string; error: unknown }[] = [];
  private broken = new WeakSet<Node>();
  private accumulator = 0;
  private fraction = 0;
  /** While true, "pausable" nodes and physics stop (see Node.processMode). */
  paused = false;

  constructor(root: Node, opts: SceneTreeOptions) {
    this.root = root;
    this.mode = opts.mode;
    this.physics = opts.physics;
    this.physics2d = opts.physics2d;
  }

  /** How far this frame is between the last physics step and the next one, 0 to 1. Holds still while paused. */
  get physicsFraction(): number {
    return this.fraction;
  }

  start(): void {
    if (this.mode !== "play") return;
    this.ready(this.root);
  }

  /** _engineStart + _ready for every node under `top` that hasn't had them, children first. */
  private ready(top: Node): void {
    const visit = (n: Node) => {
      for (const c of [...n.children]) visit(c);
      if (this.started.has(n) || !n.isInside(this.root)) return;
      this.started.add(n);
      this.call(n, () => n._engineStart?.());
      this.call(n, () => n._ready?.());
    };
    visit(top);
  }

  tick(delta: number): void {
    if (this.mode !== "play") return;
    Input.poll();
    // Nodes added since the last frame (spawned, or a new scene) get readied first.
    let nodes = this.collect();
    if (nodes.some((n) => !this.started.has(n))) {
      this.ready(this.root);
      nodes = this.collect();
    }
    const run = nodes.filter((n) => n.canProcess(this.paused));
    if (this.paused) this.accumulator = 0;
    else this.accumulator += delta;
    let steps = 0;
    while (!this.paused && this.accumulator + 1e-9 >= PHYSICS_STEP && steps < MAX_PHYSICS_STEPS) {
      this.physics?.step(PHYSICS_STEP);
      this.physics2d?.step(PHYSICS_STEP);
      Input.beginPhysics();
      for (const n of run) if (n._physicsProcess) this.call(n, () => n._physicsProcess!(PHYSICS_STEP));
      Input.endPhysics();
      this.accumulator -= PHYSICS_STEP;
      steps++;
    }
    if (steps === MAX_PHYSICS_STEPS) this.accumulator = 0;
    if (!this.paused) this.fraction = Math.min(1, Math.max(0, this.accumulator / PHYSICS_STEP));
    for (const n of run) if (n._process) this.call(n, () => n._process!(delta));
    for (const n of run) if (n._engineProcess) this.call(n, () => n._engineProcess!(delta));
    try {
      stepTweens(this.root, this.paused, delta);
    } catch (error) {
      this.errors.push({ path: "tween", error });
      console.error("Error in a tween", error);
    }
    Input.endFrame();
    this.flushFreed();
  }

  /** Remove nodes that called queueFree() this frame. */
  private flushFreed(): void {
    const q = Node.freeQueue;
    for (const n of q.splice(0)) if (n.isInside(this.root) && n !== this.root) n.parent?.removeChild(n);
  }

  private collect(): Node[] {
    const out: Node[] = [];
    const visit = (n: Node) => {
      out.push(n);
      for (const c of n.children) visit(c);
    };
    visit(this.root);
    return out;
  }

  /** Run a hook; if it throws, record it and stop running that node's hooks. */
  private call(node: Node, fn: () => void): void {
    if (this.broken.has(node)) return;
    try {
      fn();
    } catch (error) {
      this.broken.add(node);
      const path = node.getPath();
      this.errors.push({ path, error });
      const at = node.script ? silkLocation(error, node.script) : null;
      const where = at ? ` (${at.file} line ${at.line})` : "";
      console.error(`Script error in ${path}${where} — this node's script has been stopped.`, error);
    }
  }
}
