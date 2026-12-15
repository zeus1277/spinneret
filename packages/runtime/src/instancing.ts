import type { NodeJSON, SceneJSON } from "./scene";

/** Every prefab path a scene references directly. */
export function collectInstancePaths(scene: SceneJSON): string[] {
  const found = new Set<string>();
  const visit = (n: NodeJSON) => {
    if (n.instance) found.add(n.instance);
    for (const c of n.children ?? []) visit(c);
  };
  visit(scene.root);
  return [...found];
}

export type FetchSceneJSON = (path: string) => Promise<SceneJSON | null | undefined>;

/**
 * Load a scene plus every prefab it uses (and the prefabs those use).
 * Missing prefabs are left out (they load as empty nodes); cycles throw.
 */
export async function loadSceneBundle(
  path: string,
  fetchJSON: FetchSceneJSON,
): Promise<{ scene: SceneJSON; scenes: Record<string, SceneJSON> }> {
  const scene = await fetchJSON(path);
  if (!scene) throw new Error(`Scene not found: ${path}`);
  const scenes: Record<string, SceneJSON> = {};
  const visit = async (json: SceneJSON, stack: string[]) => {
    for (const p of collectInstancePaths(json)) {
      if (stack.includes(p)) throw new Error(`Scene "${p}" instances itself`);
      if (!(p in scenes)) {
        const child = await fetchJSON(p);
        if (!child) continue;
        scenes[p] = child;
      }
      await visit(scenes[p], [...stack, p]);
    }
  };
  await visit(scene, [path]);
  return { scene, scenes };
}
