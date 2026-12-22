import { Tween } from "./tween";
/** Describes one editable property, the equivalent of Godot's @export. */
/** What a node does while the game is paused (Game.paused). "inherit" follows the parent; the top counts as "pausable". */
export type ProcessMode = "inherit" | "pausable" | "always" | "whenPaused";

export type PropDef = {
  name: string;
  kind: "number" | "string" | "color" | "vector3" | "boolean" | "enum" | "mesh" | "file" | "shape" | "vector2" | "shape2d" | "animation" | "cells" | "animations" | "statemachine" | "layers" | "shaderParams" | "style";
  /** For enum/mesh: the choices. For file: allowed extensions, e.g. [".glb"]. */
  options?: string[];
};

/**
 * Base class for everything in a scene, like Godot's Node.
 * Nodes form a tree; scripts extend a node type and override the lifecycle hooks.
 */
export class Node {
  static readonly typeName: string = "Node";

  name = "Node";
  parent: Node | null = null;
  /** Project-relative path to the script attached to this node, e.g. "scripts/Spin.ts". */
  script?: string;
  /** On the root of a prefab instance: the prefab's scene path. */
  instance?: string;
  /** On nodes that came from a prefab: the instance root they belong to. */
  owner?: Node;

  private _children: Node[] = [];

  get children(): readonly Node[] {
    return this._children;
  }

  /** The type name of this node's class (or the nearest registered ancestor class). */
  get typeName(): string {
    return (this.constructor as typeof Node).typeName;
  }

  /** Engine-internal start-up for built-in nodes (e.g. autoplay), runs before _ready in play mode. */
  _engineStart?(): void;
  /** Engine-internal per-frame update for built-in nodes (e.g. camera smoothing), play mode only. */
  _engineProcess?(delta: number): void;
  _ready?(): void;
  _process?(delta: number): void;
  _physicsProcess?(delta: number): void;

  /** Add a child at the end, or at `index` if given. */
  addChild(child: Node, index?: number): void {
    if (child === this) throw new Error("A node cannot be its own child");
    for (let p: Node | null = this; p; p = p.parent) {
      if (p === child) throw new Error("A node cannot be added under its own descendant");
    }
    if (child.parent) child.parent.removeChild(child);
    child.name = this.uniqueChildName(child.name);
    child.parent = this;
    if (index === undefined || index >= this._children.length) this._children.push(child);
    else this._children.splice(Math.max(0, index), 0, child);
    child.attachTree();
  }

  removeChild(child: Node): void {
    const i = this._children.indexOf(child);
    if (i === -1) return;
    child.detachTree();
    this._children.splice(i, 1);
    child.parent = null;
  }

  /** Find a node by path from this one: "Child", "Child/Grandchild", "../Sibling". */
  getNode<T extends Node = Node>(path: string): T | null {
    let current: Node | null = this;
    if (path.startsWith("/")) {
      // Absolute: "/root/Global" starts at the top of the tree, whose name comes first.
      let top: Node = this;
      while (top.parent) top = top.parent;
      const [first, ...rest] = path.split("/").filter(Boolean);
      if (first !== top.name) return null;
      current = top;
      path = rest.join("/");
    }
    for (const part of path.split("/").filter(Boolean)) {
      if (part === ".") continue;
      current = part === ".." ? current.parent : current.children.find((c) => c.name === part) ?? null;
      if (!current) return null;
    }
    return current as T;
  }

  getPath(): string {
    return this.parent ? `${this.parent.getPath()}/${this.name}` : `/${this.name}`;
  }

  /** Nodes waiting to be removed at the end of the frame (see queueFree). */
  static readonly freeQueue: Node[] = [];

  /** Remove this node (and its children) at the end of the current frame, like Godot's queue_free. */
  queueFree(): void {
    if (!Node.freeQueue.includes(this)) Node.freeQueue.push(this);
  }

  /** True if `ancestor` is this node or one of its parents. */
  isInside(ancestor: Node): boolean {
    for (let p: Node | null = this; p; p = p.parent) if (p === ancestor) return true;
    return false;
  }

  /** Properties shown in the Inspector and saved in scene files. */
  static props: PropDef[] = [];

  private _groups = new Set<string>();

  /** Groups this node is in, as a comma-separated list ("enemies, flying"). Find them with Game.getNodesInGroup. */
  get groups(): string {
    return [...this._groups].join(", ");
  }
  set groups(list: string) {
    this._groups = new Set(
      String(list ?? "")
        .split(",")
        .map((g) => g.trim())
        .filter(Boolean),
    );
  }
  addToGroup(group: string): void {
    this._groups.add(group.trim());
  }
  removeFromGroup(group: string): void {
    this._groups.delete(group.trim());
  }
  isInGroup(group: string): boolean {
    return this._groups.has(group.trim());
  }

  /** Animate this node's values from code: `this.tween().to(this.position, { y: 0 }, 0.3, "outBack")`. */
  tween(): Tween {
    return new Tween(this);
  }

  /** The first node below this one with that name (searching all the way down unless recursive is false). */
  findChild<T extends Node = Node>(name: string, recursive = true): T | null {
    for (const c of this.children) if (c.name === name) return c as T;
    if (recursive)
      for (const c of this.children) {
        const found = c.findChild<T>(name, true);
        if (found) return found;
      }
    return null;
  }

  /** Pausable (default) nodes stop while the game is paused; "always" keeps going; "whenPaused" runs only while paused. */
  processMode: ProcessMode = "inherit";

  /** Whether this node should run right now, given whether the game is paused. */
  canProcess(paused: boolean): boolean {
    let mode: ProcessMode = "inherit";
    for (let n: Node | null = this; n && mode === "inherit"; n = n.parent) mode = n.processMode;
    if (mode === "inherit") mode = "pausable";
    return mode === "always" || (mode === "pausable" ? !paused : paused);
  }

  /**
   * Called after this node gets a parent. Plain nodes pass it down so that
   * Node3D descendants can hook their three.js objects into the right place.
   */
  attachTree(): void {
    for (const c of this._children) c.attachTree();
  }

  /** Called before this node loses its parent. */
  detachTree(): void {
    for (const c of this._children) c.detachTree();
  }

  private uniqueChildName(name: string): string {
    const taken = new Set(this._children.map((c) => c.name));
    if (!taken.has(name)) return name;
    const base = name.replace(/\d+$/, "");
    let n = 2;
    while (taken.has(`${base}${n}`)) n++;
    return `${base}${n}`;
  }
}
