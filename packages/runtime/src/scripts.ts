import { Node } from "./Node";
import { getPropValue, setPropValue } from "./scene";

/** A script file's default export is a class that extends a node type. */
export type ScriptModule = { default: new () => Node };

export type ScriptLoader = (path: string) => Promise<ScriptModule>;

async function swapIn(node: Node, load: ScriptLoader): Promise<Node> {
  const mod = await load(node.script!);
  const instance = new mod.default();
  instance.script = node.script;
  for (const def of (node.constructor as typeof Node).props) {
    setPropValue(instance, def, getPropValue(node, def));
  }
  for (const child of [...node.children]) instance.addChild(child);
  const parent = node.parent;
  if (parent) {
    const index = parent.children.indexOf(node);
    parent.removeChild(node);
    instance.name = node.name;
    parent.addChild(instance, index);
  } else {
    instance.name = node.name;
  }
  return instance;
}

/**
 * Replace every node that has a `script` with an instance of that script's class,
 * keeping its name, properties, children and place in the tree. Returns the (possibly new) root.
 */
export async function attachScripts(root: Node, load: ScriptLoader): Promise<Node> {
  const current = root.script ? await swapIn(root, load) : root;
  for (const child of [...current.children]) await attachScripts(child, load);
  return current;
}
