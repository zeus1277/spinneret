import { levelTemplate } from "./scripting/silk";
import { editorFor, loadEditorPlugins } from "./plugins/editorApi";
import { addPlugin, loadEnabledPlugins, pluginIdFor, pluginTemplate, withPluginEnabled, type PluginList } from "./plugins/plugins";
import {
  deserializeScene,
  loadSceneBundle,
  serializeScene,
  setResourceUrlResolver,
  reloadTexture,
  ModelInstance3D,
  type Node,
  type SceneJSON,
  type ScriptModule,
  type InputMap,
  type Autoload,
  DEFAULT_INPUT_MAP,
  AudioPlayer,
  Sprite2D,
  AnimatedSprite2D,
  TileMapLayer,
  engineTooOld,
} from "@engine/runtime";
import type { EditorStore } from "./state/editorStore";
import type { Tabs } from "./state/tabs";
import { saveAllScripts } from "./scripting/buffers";
import { scriptTemplate, toClassName } from "./scripting/templates";
import { shaderTemplate } from "./scripting/shaderTemplates";
import { silkTemplate, isScriptFile } from "./scripting/silk";
import { rewriteRefs } from "./files/refs";
import { createDoc, importRGBA, serialize as serializePixels } from "./pixel/model";
import { pngToRGBA } from "./pixel/io";
import { newTileSet as makeTileSet } from "./tiles/tilesetEdit";
import type { ProjectActions } from "./App";
import { createDefaultScene } from "./defaultScene";

type ProjectJson = { name: string; mainScene: string; input?: InputMap; autoload?: Autoload[]; [key: string]: unknown };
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
  /** Runs serialization with editor-only previews (the Animation panel's pose) taken off. */
  unpreviewed: <T>(fn: () => T) => T = (fn) => fn(),
): Promise<void> {
  useDevServerResources();
  const info = await getJSON<Info>("/__project/info");
  const name = info.project?.name ?? "Untitled project";
  let projectJson: ProjectJson = { name, mainScene: info.project?.mainScene ?? "scenes/main.scene.json", ...info.project };
  if (!projectJson.input) projectJson.input = { ...DEFAULT_INPUT_MAP };
  let scenePath = info.project?.mainScene ?? "scenes/main.scene.json";
  let files: string[] = [];
  let dirs: string[] = [];
  const reloadTree = async () => {
    const t = await getJSON<{ files: string[]; dirs: string[] }>("/__project/tree");
    files = t.files;
    dirs = t.dirs;
  };
  await reloadTree();

  const refresh = () => onChange(actions());
  let plugins: PluginList | null = null;
  const reloadPlugins = async () => {
    const tooOld = engineTooOld((info as { project?: { engine?: unknown } }).project?.engine);
    if (tooOld) console.error(tooOld);
    const r = await loadEnabledPlugins(scriptLoader(info.root));
    plugins = r.list;
    // Plugins can also add tools to the editor (games never load these).
    const ed = await loadEditorPlugins(r.list?.installed ?? [], scriptLoader(info.root));
    for (const f of ed.failed) console.error(`Plugin "${f.id}" couldn't add its editor tools: ${f.error}`);
  };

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

  /** Every prefab a scene uses, loaded fresh from disk. */
  const prefabsFor = async (scene: SceneJSON) => {
    const out: Record<string, SceneJSON> = {};
    const { collectInstancePaths } = await import("@engine/runtime");
    const visit = async (s: SceneJSON) => {
      for (const p of collectInstancePaths(s)) {
        if (out[p]) continue;
        const j = await fetchSceneJSON(p);
        if (j) {
          out[p] = j;
          await visit(j);
        }
      }
    };
    await visit(scene);
    return out;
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
    const body = JSON.stringify(unpreviewed(() => serializeScene(store.getState().root)), null, 2);
    const r = await fetch(fileUrl(scenePath), { method: "PUT", body });
    if (!r.ok) throw new Error(`Save failed: ${await r.text()}`);
    store.markSaved();
    await reloadTree();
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
      await reloadTree();
      refresh();
    }
  };

  const actions = (): ProjectActions => ({
    name,
    scenePath,
    files,
    save,
    /** Run the game from its main scene (F5). */
    async play() {
      // Play shows what's on screen, so save unsaved scene and script changes first.
      await saveAllScripts(writeText);
      if (store.getState().dirty) await save();
      window.open(`/play.html?scene=${encodeURIComponent(projectJson.mainScene || scenePath)}`, "engine-play");
    },
    /** Run just the scene being edited (F6). */
    async playScene() {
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
      const json = unpreviewed(() => store.branchToScene(node));
      const r = await fetch(fileUrl(path), { method: "PUT", body: JSON.stringify(json, null, 2) });
      if (!r.ok) throw new Error(`Couldn't save ${path}: ${await r.text()}`);
      await reloadTree();
      store.replaceWithInstance(node, path, await prefabBundle(path));
      refresh();
    },
    async dropFile(path: string, parent?: Node): Promise<Node | undefined> {
      const base = path.split("/").pop()!.replace(/\.[^.]+$/, "");
      if (path.endsWith(".scene.json")) return this.instanceScene(path, parent);
      if (path.endsWith(".tileset.json")) {
        const map = new TileMapLayer();
        map.name = "TileMapLayer";
        map.tileSet = path;
        return store.insertNode(map, parent);
      }
      if (path.endsWith(".sprite.json")) {
        const anim = new AnimatedSprite2D();
        anim.name = base.replace(/\.sprite$/, "");
        anim.spriteFrames = path;
        anim.autoplay = true;
        return store.insertNode(anim, parent);
      }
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
    async uploadFiles(list: File[], folder = "assets"): Promise<string[]> {
      const saved: string[] = [];
      for (const f of list) {
        const r = await fetch(`/__project/upload?dir=${encodeURIComponent(folder || "assets")}&name=${encodeURIComponent(f.name)}`, {
          method: "POST",
          body: f,
        });
        if (!r.ok) throw new Error(`Couldn't add ${f.name}: ${await r.text()}`);
        saved.push(((await r.json()) as { path: string }).path);
      }
      await reloadTree();
      refresh();
      return saved;
    },
    readText,
    writeText,
    dirs,
    async writeBytes(path: string, data: Blob) {
      const r = await fetch(fileUrl(path), { method: "PUT", body: data });
      if (!r.ok) throw new Error(`Couldn't save ${path}: ${await r.text()}`);
      if (!files.includes(path)) {
        await reloadTree();
        refresh();
      }
    },
    async afterImageSaved(pngPath: string) {
      await reloadTexture(pngPath);
      // Animated sprites re-read their frames/animations too.
      const sheet = pngPath.replace(/\.png$/, ".sprite.json");
      const visit = async (n: Node) => {
        if (n instanceof AnimatedSprite2D && n.spriteFrames === sheet) await n.reload();
        for (const c of n.children) await visit(c);
      };
      await visit(store.getState().root);
      store.touched();
    },
    async newTileSet(imagePath: string, tileW: number, tileH: number) {
      const base = imagePath.replace(/\.[^.]+$/, "").split("/").pop()!;
      const folder = imagePath.includes("/") ? imagePath.slice(0, imagePath.lastIndexOf("/")) : "";
      const path = uniquePath(folder || "assets", base, ".tileset.json", files);
      await writeText(path, JSON.stringify(makeTileSet(imagePath, tileW, tileH), null, 2) + "\n");
      tabs.open(path);
      return path;
    },
    async afterTileSetSaved(path: string) {
      const visit = (n: Node) => {
        if (n instanceof TileMapLayer && n.tileSet === path) n.reload();
        n.children.forEach(visit);
      };
      visit(store.getState().root);
      store.touched();
    },
    async newSprite(folder: string, name: string, width: number, height: number) {
      const clean = name.replace(/[^A-Za-z0-9 _-]/g, "").trim() || "sprite";
      const path = uniquePath(folder || "assets", clean, ".pixel", files);
      await writeText(path, serializePixels(createDoc(width, height)));
      tabs.open(path);
      return path;
    },
    async mkdir(path: string) {
      const r = await fetch("/__project/mkdir", { method: "POST", body: JSON.stringify({ path }) });
      if (!r.ok) throw new Error(await r.text());
      await reloadTree();
      refresh();
    },
    async move(from: string, to: string) {
      if (from === to) return;
      // Scripts with unsaved edits would lose them if their tab moved underneath.
      const openDirty = [...tabs.getState().dirty].filter((p) => p === from || p.startsWith(from + "/"));
      if (openDirty.length) throw new Error(`Save ${openDirty.join(", ")} first.`);
      const r = await fetch("/__project/move", { method: "POST", body: JSON.stringify({ from, to }) });
      if (!r.ok) throw new Error(await r.text());
      const moved = (p: string) => (p === from ? to : p.startsWith(from + "/") ? to + p.slice(from.length) : p);
      // The open scene's own paths (textures, scripts, prefabs) change too: rewrite it in memory.
      const { dirty } = store.getState();
      const json = rewriteRefs(JSON.stringify(unpreviewed(() => serializeScene(store.getState().root))), from, to);
      const { scene, scenes } = { scene: JSON.parse(json), scenes: await prefabsFor(JSON.parse(json)) };
      scenePath = moved(scenePath);
      store.setRoot(deserializeScene(scene, { scenes }));
      if (dirty) store.touched();
      if (projectJson.mainScene) projectJson = { ...projectJson, mainScene: moved(projectJson.mainScene) };
      for (const t of tabs.getState().tabs) {
        if (moved(t) !== t) {
          tabs.close(t);
          tabs.open(moved(t));
        }
      }
      await reloadTree();
      refresh();
    },
    input: projectJson.input!,
    autoload: projectJson.autoload ?? [],
    mainScene: projectJson.mainScene,
    theme: typeof projectJson.theme === "string" ? projectJson.theme : "",
    styles: Array.isArray(projectJson.styles) ? (projectJson.styles as string[]) : [],
    type: projectJson.type === "2d" ? "2d" : "3d",
    display: projectJson.display as ProjectActions["display"],
    async setInput(input: InputMap) {
      projectJson = { ...projectJson, input };
      await writeText("project.json", JSON.stringify(projectJson, null, 2) + "\n");
      refresh();
    },
    async setAutoload(autoload: Autoload[]) {
      projectJson = { ...projectJson, autoload };
      await writeText("project.json", JSON.stringify(projectJson, null, 2) + "\n");
      refresh();
    },
    plugins,
    async setPluginEnabled(id: string, on: boolean) {
      projectJson = withPluginEnabled(projectJson, id, on);
      await writeText("project.json", JSON.stringify(projectJson, null, 2) + "\n");
      await reloadPlugins();
      refresh();
    },
    async addPlugin(id: string) {
      await addPlugin(id);
      await reloadTree();
      await reloadPlugins();
      refresh();
    },
    async newPlugin(name: string, author = "") {
      const taken = new Set((plugins?.installed ?? []).map((p) => p.id));
      let id = pluginIdFor(name);
      for (let n = 2; taken.has(id); n++) id = `${pluginIdFor(name)}-${n}`;
      for (const [path, text] of Object.entries(pluginTemplate(id, name, author))) await writeText(path, text);
      projectJson = withPluginEnabled(projectJson, id, true);
      await writeText("project.json", JSON.stringify(projectJson, null, 2) + "\n");
      await reloadTree();
      await reloadPlugins();
      tabs.open(`plugins/${id}/node.silk`);
      refresh();
      return id;
    },
    /** The project's look: its theme file and its own CSS files (both used when the game plays). */
    async setLook(theme: string, styles: string[]) {
      projectJson = { ...projectJson, theme: theme || undefined, styles: styles.length ? styles : undefined };
      await writeText("project.json", JSON.stringify(projectJson, null, 2) + "\n");
      refresh();
    },
    async setMainScene(mainScene: string) {
      projectJson = { ...projectJson, mainScene };
      await writeText("project.json", JSON.stringify(projectJson, null, 2) + "\n");
      refresh();
    },
    openScript(path: string) {
      tabs.open(path);
    },
    /** Write a new .shader file from a template and open it. */
    async newShader(folder: string, name: string, template: string) {
      const t = shaderTemplate(template);
      const path = uniquePath(folder || "shaders", name || t.key, ".shader", files);
      await writeText(path, t.code);
      refresh();
      tabs.open(path);
      return path;
    },
    async createScriptFor(node: Node, language: "silk" | "ts" = "silk", kind?: "level") {
      const silk = language === "silk";
      const base = kind === "level" ? `${toClassName(node.name)}Level` : toClassName(node.name);
      const path = uniquePath("scripts", base, silk ? ".silk" : ".ts", files);
      await writeText(path, silk ? (kind === "level" ? levelTemplate(node.typeName) : silkTemplate(node.typeName)) : scriptTemplate(base, node.typeName));
      store.setScript(node, path);
      tabs.open(path);
    },
    async openFile(path: string) {
      if (isScriptFile(path) || path.endsWith(".shader") || path.endsWith(".pixel") || path.endsWith(".tileset.json") || editorFor(path)) {
        tabs.open(path);
        return;
      }
      if (isImageFile(path)) {
        // Edit an image in the pixel editor: reuse its .pixel source, or make one from the image.
        const source = path.replace(/\.[^.]+$/, ".pixel");
        if (!files.includes(source)) {
          if (!confirm(`Edit ${path} in the pixel editor? This creates ${source} next to it; saving updates the image.`)) return;
          const { rgba, width, height } = await pngToRGBA(rawUrl(path) + "&v=" + Date.now());
          await writeText(source, serializePixels(importRGBA(rgba, width, height)));
        }
        tabs.open(source);
        return;
      }
      if (!path.endsWith(".scene.json")) return;
      if (store.getState().dirty && !confirm("Discard unsaved changes to this scene?")) return;
      await load(path);
      tabs.activate(projectJson.type === "2d" ? "2d" : "3d");
      refresh();
    },
  });

  // Plugins first: a scene may use their node types.
  await reloadPlugins();
  await load(scenePath);
  // 2D projects open on the 2D view.
  tabs.activate(projectJson.type === "2d" ? "2d" : "3d");
  refresh();
}
