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

  private _children: Node[] = [];

  get children(): readonly Node[] {
    return this._children;
  }

  /** The type name of this node's class (or the nearest registered ancestor class). */
  get typeName(): string {
    return (this.constructor as typeof Node).typeName;
  }

  _ready?(): void;
  _process?(delta: number): void;
  _physicsProcess?(delta: number): void;

  addChild(child: Node): void {
    if (child === this) throw new Error("A node cannot be its own child");
    if (child.parent) child.parent.removeChild(child);
    child.name = this.uniqueChildName(child.name);
    child.parent = this;
    this._children.push(child);
    this.onChildAdded(child);
  }

  removeChild(child: Node): void {
    const i = this._children.indexOf(child);
    if (i === -1) return;
    this._children.splice(i, 1);
    child.parent = null;
    this.onChildRemoved(child);
  }

  getNode(path: string): Node | null {
    let current: Node | null = this;
    for (const part of path.split("/").filter(Boolean)) {
      current = current.children.find((c) => c.name === part) ?? null;
      if (!current) return null;
    }
    return current;
  }

  getPath(): string {
    return this.parent ? `${this.parent.getPath()}/${this.name}` : `/${this.name}`;
  }

  /** Hooks for subclasses (Node3D uses these to keep three.js objects in sync). */
  protected onChildAdded(_child: Node): void {}
  protected onChildRemoved(_child: Node): void {}

  private uniqueChildName(name: string): string {
    const taken = new Set(this._children.map((c) => c.name));
    if (!taken.has(name)) return name;
    const base = name.replace(/\d+$/, "");
    let n = 2;
    while (taken.has(`${base}${n}`)) n++;
    return `${base}${n}`;
  }
}
