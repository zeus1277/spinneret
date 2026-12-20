import { Node } from "./Node";
import { getPropValue, propsOf, setPropValue } from "./scene";
import { registerKiteLines } from "./kiteLines";

/** A script file's default export is a class that extends a node type. Kite scripts also bring their line map. */
export type ScriptModule = { default: new () => Node; __kiteLines?: number[] };

export type ScriptLoader = (path: string) => Promise<ScriptModule>;

async function swapIn(node: Node, load: ScriptLoader): Promise<Node> {
  const mod = await load(node.script!);
  if (mod.__kiteLines) registerKiteLines(node.script!, mod.__kiteLines);
  const instance = new mod.default();
  instance.script = node.script;
  if (!(instance instanceof (node.constructor as typeof Node))) {
    console.warn(
      `Script "${node.script}" extends ${(instance as Node).typeName} but node "${node.name}" is a ${node.typeName} — some of its settings won't carry over.`,
    );
  }
  const targetProps = new Set(propsOf(instance).map((d) => d.name));
  for (const def of propsOf(node)) {
    if (targetProps.has(def.name)) setPropValue(instance, def, getPropValue(node, def));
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
