import { ENGINE_VERSION } from "./version";
/**
 * Plugins: folders in a project (`plugins/<id>/`) that add node types, scripts and Help pages. Each has a
 * plugin.json manifest. The game loads the plugins that are turned on before its first scene, so their node
 * types can be used in scenes like built-in ones.
 */
import type { Node } from "./Node";
import { getNodeType, registerNodeType } from "./registry";

type NodeClass = (new () => Node) & { typeName: string; props: unknown[] };

export type PluginManifest = {
  id: string;
  name: string;
  version: string;
  author?: string;
  description?: string;
  /** A TypeScript/JavaScript module (inside the plugin's folder) exporting `nodes` and optionally `start`. */
  main?: string;
  /** Node types written as scripts: { Slime: { file: "slime.silk" } }. */
  nodes?: Record<string, { file: string; extends?: string }>;
  /** Markdown files shown in Help under Plugins. */
  help?: string[];
  /** Icons for its node types in the Scene tree: { "BlockWorld": "🧱" }. */
  icons?: Record<string, string>;
  /** An editor module (only the editor loads it, never a game): file editors and menu items. See @engine/editor. */
  editor?: string;
};

/** What a plugin's main module exports. */
export type PluginModule = { nodes?: NodeClass[]; start?: () => void | Promise<void> };

/** Write a plugin's main module with this (it only helps the code editor check it). */
export function definePlugin(p: PluginModule): PluginModule {
  return p;
}

/** Which plugin registered each node type, to explain clashes. */
const owners = new Map<string, string>();

function register(cls: NodeClass, plugin: PluginManifest) {
  const prev = owners.get(cls.typeName);
  if (prev && prev !== plugin.name && getNodeType(cls.typeName))
    console.warn(`Node type "${cls.typeName}" comes from two plugins, "${prev}" and "${plugin.name}". Using "${plugin.name}"'s.`);
  owners.set(cls.typeName, plugin.name);
  registerNodeType(cls as never);
}

/**
 * Load plugins in order. `load(path)` imports a file (paths are project-relative, like
 * "plugins/widgets/main.ts"). A plugin that fails is reported by name and skipped; the rest still load.
 */
export async function loadPlugins(
  plugins: PluginManifest[],
  load: (path: string) => Promise<unknown>,
): Promise<{ loaded: string[]; failed: { id: string; error: unknown }[] }> {
  const loaded: string[] = [];
  const failed: { id: string; error: unknown }[] = [];
  for (const p of plugins) {
    try {
      const dir = `plugins/${p.id}/`;
      if (p.main) {
        const mod = (await load(dir + p.main)) as PluginModule & { default?: PluginModule };
        const m = mod?.nodes || mod?.start ? mod : (mod?.default ?? {});
        for (const cls of m.nodes ?? []) register(cls, p);
        await m.start?.();
      }
      for (const [typeName, def] of Object.entries(p.nodes ?? {})) {
        const mod = (await load(dir + def.file)) as { default?: NodeClass } | null;
        const base = mod?.default;
        if (typeof base !== "function") throw new Error(`${def.file} doesn't make a node type (no default class)`);
        // The script's class, under the plugin's type name.
        const named = { [typeName]: class extends (base as unknown as new () => Node) {} }[typeName] as unknown as NodeClass;
        Object.defineProperty(named, "typeName", { value: typeName });
        register(named, p);
      }
      loaded.push(p.id);
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error);
      // A plugin made for a newer Spinneret asks for things this one doesn't have yet: say so plainly.
      const newer = /does not provide an export named|is not exported by|has no exported member/i.test(why);
      console.error(
        newer
          ? `Plugin "${p.name}" needs a newer Spinneret than this one (${ENGINE_VERSION}). Update Spinneret (close it and open it again: it offers the update), then press Play. (${why})`
          : `Plugin "${p.name}" couldn't load: ${why}`,
        error,
      );
      failed.push({ id: p.id, error });
    }
  }
  return { loaded, failed };
}
