import * as THREE from "three";
import { Node, type PropDef } from "./Node";
import { createNode, getNodeType } from "./registry";

export type NodeJSON = {
  type: string;
  name: string;
  props: Record<string, unknown>;
  script?: string;
  /** Prefab path: this node is an instance of another scene. */
  instance?: string;
  children: NodeJSON[];
};

export type DeserializeOptions = {
  /** Preloaded prefab scenes by path (see loadSceneBundle). */
  scenes?: Record<string, SceneJSON>;
};

type Ctx = { warned: Set<string>; scenes: Record<string, SceneJSON>; stack: string[] };

export type SceneJSON = { version: 1; root: NodeJSON };

const RAD2DEG = 180 / Math.PI;

/** Keeps data for node types this engine doesn't know, so re-saving doesn't lose it. */
const unknownData = new WeakMap<Node, { type: string; props: Record<string, unknown> }>();

/** Every node has this one, whatever its type (kept out of each class's list so subclasses needn't repeat it). */
export const PROCESS_MODE_PROP: PropDef = { name: "processMode", kind: "enum", options: ["inherit", "pausable", "always", "whenPaused"] };

export const GROUPS_PROP: PropDef = { name: "groups", kind: "string" };

/** Raises a 2D node's picture (isometric height). Only 2D nodes have it; saved when not 0. */
export const ELEVATION_PROP: PropDef = { name: "elevation", kind: "number" };

/** The properties a node shows in the Inspector and saves: its class's list, then processMode and groups. */
export function propsOf(node: Node): PropDef[] {
  const own = (node.constructor as typeof Node).props;
  const is2D = typeof (node as { elevation?: unknown }).elevation === "number" && own.some((d) => d.name === "ySort");
  const extra = is2D && !own.some((d) => d.name === "elevation") ? [ELEVATION_PROP] : [];
  return own.some((d) => d.name === "processMode") ? [...own, ...extra] : [...own, ...extra, PROCESS_MODE_PROP, GROUPS_PROP];
}

/** Read a property in its saved/edited form (vectors as [x,y,z], rotation in degrees). */
export function getPropValue(node: Node, def: PropDef): unknown {
  const v = (node as unknown as Record<string, unknown>)[def.name];
  if (def.kind === "vector3") {
    if (v instanceof THREE.Euler) return [v.x * RAD2DEG, v.y * RAD2DEG, v.z * RAD2DEG];
    if (v instanceof THREE.Vector3) return v.toArray();
  }
  if (def.kind === "vector2" && v && typeof (v as { toArray?: unknown }).toArray === "function") {
    return (v as { toArray(): number[] }).toArray();
  }
  if (def.kind === "mesh" && v && typeof v === "object") return { ...(v as object) };
  return v;
}

/** Write a property from its saved/edited form. */
export function setPropValue(node: Node, def: PropDef, value: unknown): void {
  const target = node as unknown as Record<string, unknown>;
  if (def.kind === "vector3") {
    const [x, y, z] = value as number[];
    const cur = target[def.name];
    if (cur instanceof THREE.Euler) cur.set(x / RAD2DEG, y / RAD2DEG, z / RAD2DEG);
    else if (cur instanceof THREE.Vector3) cur.set(x, y, z);
    return;
  }
  if (def.kind === "vector2") {
    const cur = target[def.name] as { set?: (x: number, y: number) => unknown } | undefined;
    const [x, y] = value as number[];
    if (cur && !Array.isArray(cur) && typeof cur.set === "function") cur.set(x, y);
    else target[def.name] = [x, y];
    return;
  }
  target[def.name] = value;
}

function nodeToJSON(node: Node): NodeJSON {
  const unknown = unknownData.get(node);
  const props: Record<string, unknown> = unknown ? { ...unknown.props } : {};
  if (!unknown)
    for (const def of propsOf(node)) {
      const v = getPropValue(node, def);
      // Only save processMode when it's not the default, to keep scene files tidy.
      if (def === PROCESS_MODE_PROP && v === "inherit") continue;
      if (def === GROUPS_PROP && !v) continue;
      if (def === ELEVATION_PROP && !v) continue;
      props[def.name] = v;
    }
  const out: NodeJSON = { type: unknown?.type ?? node.typeName, name: node.name, props, children: [] };
  if (node.script) out.script = node.script;
  if (node.instance) out.instance = node.instance;
  // Nodes that came from a prefab are rebuilt from the prefab file, so they're not saved here.
  out.children = node.children.filter((c) => !c.owner).map(nodeToJSON);
  return out;
}

export function serializeScene(root: Node): SceneJSON {
  return { version: 1, root: nodeToJSON(root) };
}

function applyProps(node: Node, json: NodeJSON) {
  for (const def of propsOf(node)) {
    if (def.name in json.props) setPropValue(node, def, json.props[def.name]);
  }
}

function warnOnce(ctx: Ctx, key: string, message: string) {
  if (ctx.warned.has(key)) return;
  ctx.warned.add(key);
  console.warn(message);
}

function markOwned(root: Node, owner: Node) {
  for (const c of root.children) {
    c.owner = owner;
    markOwned(c, owner);
  }
}

function instanceFromJSON(json: NodeJSON, ctx: Ctx): Node {
  const path = json.instance!;
  if (ctx.stack.includes(path)) throw new Error(`Scene "${path}" instances itself`);
  const prefab = ctx.scenes[path];
  let node: Node;
  if (!prefab) {
    node = new Node();
    unknownData.set(node, { type: json.type, props: { ...json.props } });
    warnOnce(ctx, `missing:${path}`, `Prefab "${path}" not found — "${json.name}" loaded as an empty Node.`);
  } else {
    node = nodeFromJSON(prefab.root, { ...ctx, stack: [...ctx.stack, path] });
    markOwned(node, node);
    applyProps(node, json);
  }
  node.instance = path;
  node.name = json.name;
  if (json.script) node.script = json.script;
  for (const c of json.children ?? []) node.addChild(nodeFromJSON(c, ctx));
  return node;
}

function nodeFromJSON(json: NodeJSON, ctx: Ctx): Node {
  if (json.instance) return instanceFromJSON(json, ctx);
  const known = getNodeType(json.type) !== undefined;
  const node = createNode(json.type);
  node.name = json.name;
  if (json.script) node.script = json.script;
  if (known) {
    applyProps(node, json);
  } else {
    unknownData.set(node, { type: json.type, props: { ...json.props } });
    warnOnce(ctx, `type:${json.type}`, `Unknown node type "${json.type}" — loaded as a plain Node; its data is kept.`);
  }
  for (const c of json.children ?? []) node.addChild(nodeFromJSON(c, ctx));
  return node;
}

export function deserializeScene(json: SceneJSON, opts: DeserializeOptions = {}): Node {
  if (!json || json.version !== 1) throw new Error(`Unsupported scene version: ${json?.version}`);
  return nodeFromJSON(json.root, { warned: new Set(), scenes: opts.scenes ?? {}, stack: [] });
}
