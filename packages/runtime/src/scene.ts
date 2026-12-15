import * as THREE from "three";
import { Node, type PropDef } from "./Node";
import { createNode, getNodeType } from "./registry";

export type NodeJSON = {
  type: string;
  name: string;
  props: Record<string, unknown>;
  script?: string;
  children: NodeJSON[];
};

export type SceneJSON = { version: 1; root: NodeJSON };

const RAD2DEG = 180 / Math.PI;

/** Keeps data for node types this engine doesn't know, so re-saving doesn't lose it. */
const unknownData = new WeakMap<Node, { type: string; props: Record<string, unknown> }>();

function propsOf(node: Node): PropDef[] {
  return (node.constructor as typeof Node).props;
}

/** Read a property in its saved/edited form (vectors as [x,y,z], rotation in degrees). */
export function getPropValue(node: Node, def: PropDef): unknown {
  const v = (node as unknown as Record<string, unknown>)[def.name];
  if (def.kind === "vector3") {
    if (v instanceof THREE.Euler) return [v.x * RAD2DEG, v.y * RAD2DEG, v.z * RAD2DEG];
    if (v instanceof THREE.Vector3) return v.toArray();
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
  target[def.name] = value;
}

function nodeToJSON(node: Node): NodeJSON {
  const unknown = unknownData.get(node);
  const props: Record<string, unknown> = unknown ? { ...unknown.props } : {};
  if (!unknown) for (const def of propsOf(node)) props[def.name] = getPropValue(node, def);
  const out: NodeJSON = { type: unknown?.type ?? node.typeName, name: node.name, props, children: [] };
  if (node.script) out.script = node.script;
  out.children = node.children.map(nodeToJSON);
  return out;
}

export function serializeScene(root: Node): SceneJSON {
  return { version: 1, root: nodeToJSON(root) };
}

function nodeFromJSON(json: NodeJSON, warned: Set<string>): Node {
  const known = getNodeType(json.type) !== undefined;
  const node = createNode(json.type);
  node.name = json.name;
  if (json.script) node.script = json.script;
  if (known) {
    for (const def of propsOf(node)) {
      if (def.name in json.props) setPropValue(node, def, json.props[def.name]);
    }
  } else {
    unknownData.set(node, { type: json.type, props: { ...json.props } });
    if (!warned.has(json.type)) {
      warned.add(json.type);
      console.warn(`Unknown node type "${json.type}" — loaded as a plain Node; its data is kept.`);
    }
  }
  for (const c of json.children ?? []) node.addChild(nodeFromJSON(c, warned));
  return node;
}

export function deserializeScene(json: SceneJSON): Node {
  if (!json || json.version !== 1) throw new Error(`Unsupported scene version: ${json?.version}`);
  return nodeFromJSON(json.root, new Set());
}
