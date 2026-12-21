/**
 * Editor plugins: plugins that add tools to the Spinneret editor itself (games never load these).
 *
 * A plugin names its editor module in plugin.json ("editor": "editor.tsx"). That module default-exports
 * defineEditorPlugin({...}), importing it from "@engine/editor":
 *
 *   import { defineEditorPlugin } from "@engine/editor";
 *   export default defineEditorPlugin({
 *     fileEditors: [{ extension: ".loom", name: "Loom model", icon: "🧶", component: LoomEditor }],
 *     menuItems: [{ label: "Loom → New model…", run: (ed) => ed.newFile("models/model.loom", "{}") }],
 *   });
 *
 * A file editor is a React component. It opens the plugin's files in a tab and gets the props below. React,
 * three.js and @engine/runtime are the editor's own copies, so a plugin shares them.
 */
import type { ComponentType } from "react";
import type { PluginManifest } from "@engine/runtime";

/** What a plugin's file editor gets. */
export type FileEditorProps = {
  /** The file it's editing, e.g. "models/rock.loom". */
  path: string;
  /** True while its tab is the one showing (it stays mounted while hidden, so nothing unsaved is lost). */
  active: boolean;
  readText(path: string): Promise<string>;
  writeText(path: string, text: string): Promise<void>;
  writeBytes(path: string, bytes: Uint8Array): Promise<void>;
  /** Show (or clear) the unsaved-changes dot on its tab. */
  setDirty(dirty: boolean): void;
  openFile(path: string): Promise<void>;
};

export type FileEditor = {
  /** Files ending in this open with it (".loom"). */
  extension: string;
  name: string;
  /** An emoji for its files in tabs and the file list. */
  icon?: string;
  component: ComponentType<FileEditorProps>;
};

/** What a plugin's menu item gets: the project's files and ways to make and open them. */
export type EditorTools = {
  files: string[];
  readText(path: string): Promise<string>;
  writeText(path: string, text: string): Promise<void>;
  openFile(path: string): Promise<void>;
  /** A new file that doesn't clash with one that's there ("models/model.loom" → "models/model 2.loom"), opened. Returns its path. */
  newFile(path: string, text: string): Promise<string>;
};

export type MenuItem = { label: string; run(tools: EditorTools): void | Promise<void> };
export type EditorPlugin = { fileEditors: FileEditor[]; menuItems: MenuItem[]; __editorPlugin: true };

export function defineEditorPlugin(def: { fileEditors?: FileEditor[]; menuItems?: MenuItem[] }): EditorPlugin {
  for (const f of def.fileEditors ?? []) {
    if (!f.extension?.startsWith(".")) throw new Error(`A file editor's extension must start with a dot, like ".loom" (got "${f.extension}").`);
    if (typeof f.component !== "function" && typeof f.component !== "object") throw new Error(`The file editor for ${f.extension} needs a component (a React component).`);
  }
  return { fileEditors: def.fileEditors ?? [], menuItems: def.menuItems ?? [], __editorPlugin: true };
}

type Registered = FileEditor & { plugin: string };
let editors: Registered[] = [];
let items: (MenuItem & { plugin: string })[] = [];
const listeners = new Set<() => void>();
let version = 0;

export function registerEditorPlugin(id: string, p: EditorPlugin): void {
  editors = editors.filter((e) => e.plugin !== id).concat(p.fileEditors.map((e) => ({ ...e, plugin: id })));
  items = items.filter((i) => i.plugin !== id).concat(p.menuItems.map((i) => ({ ...i, plugin: id })));
  changed();
}
export function clearEditorPlugins(): void {
  editors = [];
  items = [];
  changed();
}
function changed() {
  version++;
  for (const l of listeners) l();
}
/** For React: re-render when plugins change. */
export const subscribeEditorPlugins = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const editorPluginsVersion = () => version;

/** The plugin editor that opens this file, or null. */
export function editorFor(path: string): Registered | null {
  const p = path.toLowerCase();
  return editors.find((e) => p.endsWith(e.extension.toLowerCase())) ?? null;
}
export const editorIconFor = (path: string) => editorFor(path)?.icon;
export const pluginMenuItems = () => items;

export type EditorPluginInfo = PluginManifest & { editor?: string; enabled: boolean };

/** Load the editor modules of the plugins that are on (replacing whatever was loaded before). */
export async function loadEditorPlugins(list: EditorPluginInfo[], load: (path: string) => Promise<unknown>): Promise<{ loaded: string[]; failed: { id: string; error: string }[] }> {
  const next: { id: string; plugin: EditorPlugin }[] = [];
  const failed: { id: string; error: string }[] = [];
  for (const p of list) {
    if (!p.enabled || !p.editor) continue;
    try {
      const mod = (await load(`plugins/${p.id}/${p.editor}`)) as { default?: EditorPlugin };
      if (!mod?.default?.__editorPlugin) throw new Error(`plugins/${p.id}/${p.editor} must export default defineEditorPlugin({...}) from "@engine/editor".`);
      next.push({ id: p.id, plugin: mod.default });
    } catch (e) {
      failed.push({ id: p.id, error: (e as Error).message });
    }
  }
  editors = [];
  items = [];
  for (const n of next) {
    editors.push(...n.plugin.fileEditors.map((e) => ({ ...e, plugin: n.id })));
    items.push(...n.plugin.menuItems.map((i) => ({ ...i, plugin: n.id })));
  }
  changed();
  return { loaded: next.map((n) => n.id), failed };
}
