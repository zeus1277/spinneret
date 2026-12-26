/** The editor's side of plugins: listing, adding, turning on and off, new-plugin templates, and loading them. */
import { loadPlugins, type PluginManifest } from "@engine/runtime";

export type PluginInfo = PluginManifest & { enabled: boolean };
export type PluginList = { installed: PluginInfo[]; library: PluginManifest[]; problems: string[] };

type ProjectJsonLike = { plugins?: string[]; [k: string]: unknown };

/** project.json with a plugin turned on or off. */
export function withPluginEnabled<T extends ProjectJsonLike>(pj: T, id: string, on: boolean): T & { plugins: string[] } {
  const list = (pj.plugins ?? []).filter((p) => p !== id);
  if (on) {
    const i = (pj.plugins ?? []).indexOf(id);
    if (i >= 0) list.splice(i, 0, id);
    else list.push(id);
  }
  return { ...pj, plugins: list };
}

/** "My Cool Weather!" → "my-cool-weather" */
export function pluginIdFor(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "my-plugin"
  );
}

/** The files of a new plugin: a manifest, one node type written in Silk, and a Help page. */
export function pluginTemplate(id: string, name: string, author = ""): Record<string, string> {
  const typeName = name.replace(/[^A-Za-z0-9]+/g, " ").trim().split(/\s+/).map((w) => w[0].toUpperCase() + w.slice(1)).join("") || "MyNode";
  const dir = `plugins/${id}`;
  const manifest = {
    id,
    name,
    version: "0.1.0",
    author,
    description: `What ${name} adds.`,
    nodes: { [typeName]: { file: "node.silk" } },
    help: ["help/guide.md"],
  };
  return {
    [`${dir}/plugin.json`]: JSON.stringify(manifest, null, 2) + "\n",
    [`${dir}/node.silk`]: `# The ${typeName} node type. Add it with + in the Scene panel once this plugin is on.
extends Node2D

speed = 90  # degrees per second

every frame:
    rotation_degrees += speed * delta
`,
    [`${dir}/help/guide.md`]: `# ${name}

<!-- keywords: ${id}, plugin -->

What ${name} does, and how to use it. Pages listed under "help" in plugin.json show in Help under Plugins.

## ${typeName}

Add a **${typeName}** with **+** in the Scene panel. It spins.
`,
  };
}

export async function fetchPlugins(): Promise<PluginList> {
  const r = await fetch("/__project/plugins");
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

export async function addPlugin(id: string): Promise<void> {
  const r = await fetch("/__project/plugins/add", { method: "POST", body: JSON.stringify({ id }) });
  if (!r.ok) throw new Error(await r.text());
}

/** Scene-tree icons that the loaded plugins give their node types. */
const icons = new Map<string, string>();
export const pluginIcon = (typeName: string): string | undefined => icons.get(typeName);

/** Load the project's plugins that are on, through the dev server (so Silk and TypeScript both work). */
export async function loadEnabledPlugins(load: (path: string) => Promise<unknown>) {
  const list = await fetchPlugins().catch(() => null);
  if (!list) return { loaded: [], failed: [], list: null };
  for (const p of list.problems) console.error(p);
  const on = list.installed.filter((p) => p.enabled);
  icons.clear();
  for (const p of on) for (const [type, icon] of Object.entries(p.icons ?? {})) icons.set(type, icon);
  const r = await loadPlugins(on, load);
  return { ...r, list };
}

/** Is version `a` newer than `b`? ("0.10.0" is newer than "0.9.1".) */
export function isNewer(a: string, b: string): boolean {
  const p = a.split(".").map((x) => parseInt(x) || 0), q = b.split(".").map((x) => parseInt(x) || 0);
  for (let i = 0; i < 3; i++) if ((p[i] ?? 0) !== (q[i] ?? 0)) return (p[i] ?? 0) > (q[i] ?? 0);
  return false;
}

/** Swap an official plugin for this Spinneret's newer version. Returns where the old copy went. */
export async function updatePlugin(id: string): Promise<string> {
  const r = await fetch("/__project/plugins/update", { method: "POST", body: JSON.stringify({ id }) });
  if (!r.ok) throw new Error(`Couldn't update the plugin: ${await r.text()}`);
  return ((await r.json()) as { backup: string }).backup;
}
