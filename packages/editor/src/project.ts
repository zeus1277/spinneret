import {
  deserializeScene,
  loadSceneBundle,
  serializeScene,
  setResourceUrlResolver,
  ModelInstance3D,
  type Node,
  type SceneJSON,
  type ScriptModule,
  type InputMap,
  DEFAULT_INPUT_MAP,
  AudioPlayer,
  Sprite2D,
} from "@engine/runtime";
import type { EditorStore } from "./state/editorStore";
import type { Tabs } from "./state/tabs";
import { saveAllScripts } from "./scripting/buffers";
import { scriptTemplate, toClassName } from "./scripting/templates";
import type { ProjectActions } from "./App";
import { createDefaultScene } from "./defaultScene";

type ProjectJson = { name: string; mainScene: string; input?: InputMap; [key: string]: unknown };
type Info = { root: string; project: ProjectJson | null };

async function getJSON<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status} ${await r.text()}`);
  return r.json() as Promise<T>;
}

export const fileUrl = (path: string) => `/__project/file?path=${encodeURIComponent(path)}`;

export const rawUrl = (path: string) => `/__project/raw?path=${encodeURIComponent(path)}`;

/** Models and other assets load through the dev server while editing and playing. */
export function useDevServerResources() {
  setResourceUrlResolver(rawUrl);
}

export const isModelFile = (p: string) => /\.(glb|gltf)$/i.test(p);
export const isAudioFile = (p: string) => /\.(mp3|ogg|wav)$/i.test(p);
export const isImageFile = (p: string) => /\.(png|jpe?g|webp)$/i.test(p);

export async function fetchSceneJSON(path: string): Promise<SceneJSON | null> {
  const r = await fetch(fileUrl(path));
  return r.ok ? ((await r.json()) as SceneJSON) : null;
}

/** First free path like scenes/Crate.scene.json, scenes/Crate-2.scene.json, ... */
export function uniquePath(dir: string, base: string, ext: string, taken: string[]): string {
  const clean = base.replace(/[^A-Za-z0-9 _-]/g, "").trim() || "Untitled";
  let candidate = `${dir}/${clean}${ext}`;
  for (let n = 2; taken.includes(candidate); n++) candidate = `${dir}/${clean}-${n}${ext}`;
  return candidate;
}

/** Load a script file from the project through Vite (compiles TypeScript on the fly). */
export function scriptLoader(root: string) {
  return (path: string) => import(/* @vite-ignore */ `/@fs${root.startsWith("/") ? "" : "/"}${root}/${path}`) as Promise<ScriptModule>;
}

/** Connect the editor to the project folder served by the dev server. */
export async function openProject(
  store: EditorStore,
  tabs: Tabs,
  onChange: (p: ProjectActions) => void,
): Promise<void> {
  useDevServerResources();
  const info = await getJSON<Info>("/__project/info");
  const name = info.project?.name ?? "Untitled project";
  let projectJson: ProjectJson = { name, mainScene: info.project?.mainScene ?? "scenes/main.scene.json", ...info.project };
  if (!projectJson.input) projectJson.input = { ...DEFAULT_INPUT_MAP };
  let scenePath = info.project?.mainScene ?? "scenes/main.scene.json";
  let files = await getJSON<string[]>("/__project/files");

  const refresh = () => onChange(actions());

  const load = async (path: string) => {
    const exists = files.includes(path);
    if (!exists) {
      store.setRoot(createDefaultScene());
    } else {
      const { scene, scenes } = await loadSceneBundle(path, fetchSceneJSON);
      store.setRoot(deserializeScene(scene, { scenes }));
    }
    scenePath = path;
  };

  /** A prefab plus every prefab inside it, ready for store.addInstance. */
  const prefabBundle = async (path: string) => {
    const { scene, scenes } = await loadSceneBundle(path, fetchSceneJSON);
    if (path === scenePath || scenePath in scenes) {
      throw new Error(`Can't put "${path}" inside "${scenePath}" — it would contain itself.`);
    }
    return { ...scenes, [path]: scene };
  };

  const save = async () => {
    const body = JSON.stringify(serializeScene(store.getState().root), null, 2);
    const r = await fetch(fileUrl(scenePath), { method: "PUT", body });
    if (!r.ok) throw new Error(`Save failed: ${await r.text()}`);
    store.markSaved();
    files = await getJSON<string[]>("/__project/files");
    refresh();
  };

  const readText = async (path: string) => {
    const r = await fetch(fileUrl(path));
    if (!r.ok) throw new Error(`Couldn't open ${path}: ${r.status}`);
    return r.text();
  };
  const writeText = async (path: string, text: string) => {
    const r = await fetch(fileUrl(path), { method: "PUT", body: text });
    if (!r.ok) throw new Error(`Couldn't save ${path}: ${await r.text()}`);
    if (!files.includes(path)) {
      files = await getJSON<string[]>("/__project/files");
      refresh();
    }
  };

  const actions = (): ProjectActions => ({
    name,
    scenePath,
    files,
    save,
    async play() {
      // Play shows what's on screen, so save unsaved scene and script changes first.
      await saveAllScripts(writeText);
      if (store.getState().dirty) await save();
      window.open(`/play.html?scene=${encodeURIComponent(scenePath)}`, "engine-play");
    },
    async instanceScene(path: string, parent?: Node) {
      try {
        return store.addInstance(path, await prefabBundle(path), parent);
      } catch (e) {
        alert(e instanceof Error ? e.message : String(e));
        return undefined;
      }
    },
    async saveBranchAsScene(node: Node) {
      const path = uniquePath("scenes", node.name, ".scene.json", files);
      const json = store.branchToScene(node);
      const r = await fetch(fileUrl(path), { method: "PUT", body: JSON.stringify(json, null, 2) });
      if (!r.ok) throw new Error(`Couldn't save ${path}: ${await r.text()}`);
      files = await getJSON<string[]>("/__project/files");
      store.replaceWithInstance(node, path, await prefabBundle(path));
      refresh();
    },
    async dropFile(path: string, parent?: Node): Promise<Node | undefined> {
      const base = path.split("/").pop()!.replace(/\.[^.]+$/, "");
      if (path.endsWith(".scene.json")) return this.instanceScene(path, parent);
      if (isImageFile(path)) {
        const sprite = new Sprite2D();
        sprite.name = base;
        sprite.texture = path;
        return store.insertNode(sprite, parent);
      }
      if (isModelFile(path)) {
        const model = new ModelInstance3D();
        model.name = path.split("/").pop()!.replace(/\.(glb|gltf)$/i, "");
        model.model = path;
        return store.insertNode(model, parent);
      }
      if (isAudioFile(path)) {
        const sound = new AudioPlayer();
        sound.name = path.split("/").pop()!.replace(/\.(mp3|ogg|wav)$/i, "");
        sound.stream = path;
        return store.insertNode(sound, parent);
      }
      return undefined;
    },
    async uploadFiles(list: File[]): Promise<string[]> {
      const saved: string[] = [];
      for (const f of list) {
        const r = await fetch(`/__project/upload?dir=assets&name=${encodeURIComponent(f.name)}`, {
          method: "POST",
          body: f,
        });
        if (!r.ok) throw new Error(`Couldn't add ${f.name}: ${await r.text()}`);
        saved.push(((await r.json()) as { path: string }).path);
      }
      files = await getJSON<string[]>("/__project/files");
      refresh();
      return saved;
    },
    readText,
    writeText,
    input: projectJson.input!,
    type: projectJson.type === "2d" ? "2d" : "3d",
    display: projectJson.display as ProjectActions["display"],
    async setInput(input: InputMap) {
      projectJson = { ...projectJson, input };
      await writeText("project.json", JSON.stringify(projectJson, null, 2) + "\n");
      refresh();
    },
    openScript(path: string) {
      tabs.open(path);
    },
    async createScriptFor(node: Node) {
      const path = uniquePath("scripts", toClassName(node.name), ".ts", files);
      await writeText(path, scriptTemplate(toClassName(node.name), node.typeName));
      store.setScript(node, path);
      tabs.open(path);
    },
    async openFile(path: string) {
      if (path.endsWith(".ts")) {
        tabs.open(path);
        return;
      }
      if (!path.endsWith(".scene.json")) return;
      if (store.getState().dirty && !confirm("Discard unsaved changes to this scene?")) return;
      await load(path);
      tabs.activate(projectJson.type === "2d" ? "2d" : "3d");
      refresh();
    },
  });

  await load(scenePath);
  // 2D projects open on the 2D view.
  tabs.activate(projectJson.type === "2d" ? "2d" : "3d");
  refresh();
}
