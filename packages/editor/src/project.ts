import { deserializeScene, serializeScene, type ScriptModule } from "@engine/runtime";
import type { EditorStore } from "./state/editorStore";
import type { ProjectActions } from "./App";
import { createDefaultScene } from "./defaultScene";

type Info = { root: string; project: { name: string; mainScene: string } | null };

async function getJSON<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status} ${await r.text()}`);
  return r.json() as Promise<T>;
}

export const fileUrl = (path: string) => `/__project/file?path=${encodeURIComponent(path)}`;

/** Load a script file from the project through Vite (compiles TypeScript on the fly). */
export function scriptLoader(root: string) {
  return (path: string) => import(/* @vite-ignore */ `/@fs${root.startsWith("/") ? "" : "/"}${root}/${path}`) as Promise<ScriptModule>;
}

/** Connect the editor to the project folder served by the dev server. */
export async function openProject(store: EditorStore, onChange: (p: ProjectActions) => void): Promise<void> {
  const info = await getJSON<Info>("/__project/info");
  const name = info.project?.name ?? "Untitled project";
  let scenePath = info.project?.mainScene ?? "scenes/main.scene.json";
  let files = await getJSON<string[]>("/__project/files");

  const refresh = () => onChange(actions());

  const load = async (path: string) => {
    const r = await fetch(fileUrl(path));
    store.setRoot(r.ok ? deserializeScene(await r.json()) : createDefaultScene());
    scenePath = path;
  };

  const save = async () => {
    const body = JSON.stringify(serializeScene(store.getState().root), null, 2);
    const r = await fetch(fileUrl(scenePath), { method: "PUT", body });
    if (!r.ok) throw new Error(`Save failed: ${await r.text()}`);
    store.markSaved();
    files = await getJSON<string[]>("/__project/files");
    refresh();
  };

  const actions = (): ProjectActions => ({
    name,
    scenePath,
    files,
    save,
    async play() {
      // Play shows what's on screen, so save unsaved changes first.
      if (store.getState().dirty) await save();
      window.open(`/play.html?scene=${encodeURIComponent(scenePath)}`, "engine-play");
    },
    async openFile(path: string) {
      if (!path.endsWith(".scene.json")) return;
      if (store.getState().dirty && !confirm("Discard unsaved changes to this scene?")) return;
      await load(path);
      refresh();
    },
  });

  await load(scenePath);
  refresh();
}
