import { updatePlugin } from "./plugins/plugins";
import { EditorBoundary } from "./plugins/EditorBoundary";
import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Autoload, DisplaySettings, InputMap, Node } from "@engine/runtime";
import { deserializeScene, serializeScene } from "@engine/runtime";
import { View2DPanel } from "./view2d/View2DPanel";
import { ProjectSettings } from "./panels/ProjectSettings";
import { closeProject } from "./projects/ProjectManager";
import type { EditorStore } from "./state/editorStore";
import { useEditorState } from "./useStore";
import { SceneTreePanel } from "./panels/SceneTreePanel";
import { ViewportPanel } from "./panels/ViewportPanel";
import { InspectorPanel } from "./panels/InspectorPanel";
import { FileSystemPanel } from "./panels/FileSystemPanel";
import type { Tabs } from "./state/tabs";
import { AnimationPlayer, AnimationTree } from "@engine/runtime";
import { StateMachineDock } from "./anim/StateMachineDock";
import { HelpWindow } from "./help/HelpWindow";
import { BottomPanel, type BottomTab } from "./bottom/BottomPanel";
import { OutputPanel } from "./bottom/OutputPanel";
import { AssetsPanel } from "./bottom/AssetsPanel";
import { DebuggerPanel } from "./debug/DebuggerPanel";
import { VersionControlPanel } from "./vcs/VersionControlPanel";
import { MenuBar } from "./MenuBar";
import { buildMenus } from "./menus";
import { debugStore } from "./debug/debugStore";
import type { PluginList } from "./plugins/plugins";
import { PluginsWindow } from "./plugins/PluginsWindow";
import { editorFor, editorPluginsVersion, pluginMenuItems, subscribeEditorPlugins, type EditorTools, type MenuItem as PluginMenuItem } from "./plugins/editorApi";
import type { OutputLog } from "./bottom/output";
import type { AnimEdit } from "./anim/animEdit";
import { AnimationDock } from "./anim/AnimationDock";
import { isDesktop } from "./desktop/updates";
import { CHECK_UPDATES_EVENT } from "./desktop/UpdatePopup";

// The code editor is big; load it only when a script is first opened.
const ScriptEditor = lazy(() => import("./scripting/ScriptEditor"));
const PixelEditor = lazy(() => import("./pixel/PixelEditor"));
const TileSetEditor = lazy(() => import("./tiles/TileSetEditor"));

export type ProjectActions = {
  name: string;
  scenePath: string;
  files: string[];
  save(): Promise<void>;
  /** Run the game from its main scene. */
  play(): Promise<void>;
  /** Run the scene being edited. */
  playScene(): Promise<void>;
  openFile(path: string): Promise<void>;
  instanceScene(path: string, parent?: Node): Promise<Node | undefined>;
  saveBranchAsScene(node: Node): Promise<void>;
  /** A project file was dragged into the scene: prefabs become instances, models become ModelInstance3D. */
  dropFile(path: string, parent?: Node): Promise<Node | undefined>;
  /** Copy files dragged in from Finder into assets/; returns their project paths. */
  uploadFiles(files: File[], folder?: string): Promise<string[]>;
  /** Folders in the project (including empty ones). */
  dirs: string[];
  mkdir(path: string): Promise<void>;
  /** Move or rename a file or folder; scenes that use it are updated. */
  move(from: string, to: string): Promise<void>;
  writeBytes(path: string, data: Blob): Promise<void>;
  /** Show a re-saved image everywhere it's used. */
  afterImageSaved(pngPath: string): Promise<void>;
  /** Make a blank .pixel sprite and open it. */
  newSprite(folder: string, name: string, width: number, height: number): Promise<string>;
  newShader(folder: string, name: string, template: string): Promise<string>;
  /** Make a .tileset.json from an image and open it. */
  newTileSet(imagePath: string, tileW: number, tileH: number): Promise<string>;
  afterTileSetSaved(path: string): Promise<void>;
  readText(path: string): Promise<string>;
  writeText(path: string, text: string): Promise<void>;
  /** Make scripts/<Name>.ts from a template, attach it to the node and open it. */
  createScriptFor(node: Node, language?: "silk" | "ts", kind?: "level"): Promise<void>;
  openScript(path: string): void;
  /** The project's input actions (project.json). */
  input: InputMap;
  /** "2d" or "3d" — what the project was created as. */
  type: "2d" | "3d";
  display?: DisplaySettings;
  setInput(input: InputMap): Promise<void>;
  autoload: Autoload[];
  setAutoload(list: Autoload[]): Promise<void>;
  mainScene: string;
  setMainScene(path: string): Promise<void>;
  /** The project's theme file and its own CSS files (Project Settings → Look). */
  theme: string;
  styles: string[];
  setLook(theme: string, styles: string[]): Promise<void>;
  /** The project's plugins and the official library (see the Plugins window). */
  plugins: PluginList | null;
  setPluginEnabled(id: string, on: boolean): Promise<void>;
  addPlugin(id: string): Promise<void>;
  /** Make a plugin from the template and open its files. Returns its id. */
  newPlugin(name: string, author?: string): Promise<string>;
};

function TabBar({ tabs, onClose }: { tabs: Tabs; onClose(path: string): void }) {
  const t = useSyncExternalStore(tabs.subscribe, tabs.getState);
  return (
    <div className="tab-bar">
      <div className={"tab" + (t.active === "2d" ? " active" : "")} onClick={() => tabs.activate("2d")}>
        ▦ 2D
      </div>
      <div className={"tab" + (t.active === "3d" ? " active" : "")} onClick={() => tabs.activate("3d")}>
        ◆ 3D
      </div>
      {t.tabs.map((path) => (
        <div key={path} className={"tab" + (t.active === path ? " active" : "")} onClick={() => tabs.activate(path)} title={path}>
          {editorFor(path)?.icon ?? (path.endsWith(".pixel") ? "🎨" : path.endsWith(".tileset.json") ? "🧱" : path.endsWith(".shader") ? "✨" : path.endsWith(".silk") ? "🧵" : "📜")} {path.split("/").pop()}
          {t.dirty.has(path) ? " •" : ""}
          <span
            className="close"
            title="Close"
            onClick={(e) => {
              e.stopPropagation();
              onClose(path);
            }}
          >
            ×
          </span>
        </div>
      ))}
    </div>
  );
}

export const isSceneTab = (id: string) => id === "3d" || id === "2d";

/** What a plugin's menu item gets to work with. */
function editorTools(project: ProjectActions): EditorTools {
  return {
    files: project.files,
    readText: project.readText,
    writeText: project.writeText,
    openFile: project.openFile,
    async newFile(path, text) {
      const dot = path.lastIndexOf(".");
      const [stem, ext] = dot > path.lastIndexOf("/") ? [path.slice(0, dot), path.slice(dot)] : [path, ""];
      let out = path;
      for (let i = 2; project.files.includes(out); i++) out = `${stem} ${i}${ext}`;
      await project.writeText(out, text);
      await project.openFile(out);
      return out;
    },
  };
}

type AppProps = { store: EditorStore; tabs: Tabs; project?: ProjectActions; anim: AnimEdit; log: OutputLog };

export function App({ store, tabs, project, anim, log }: AppProps) {
  const [bottomTab, setBottomTab] = useState("output");
  const { dirty, canUndo, canRedo, selected } = useEditorState(store);
  const animState = useSyncExternalStore(anim.subscribe, anim.getState);
  // Selecting an AnimationPlayer opens (and pins) the Animation panel; an AnimationTree, the State Machine panel.
  const [smTree, setSmTree] = useState<AnimationTree | null>(null);
  useEffect(() => {
    if (selected instanceof AnimationPlayer) {
      setSmTree(null);
      anim.open(selected);
      setBottomTab("animation");
    }
    if (selected instanceof AnimationTree) {
      anim.close();
      setSmTree(selected);
      setBottomTab("statemachine");
    }
  }, [selected]);
  const { root } = useEditorState(store);
  const smOpen = smTree && smTree.isInside(root) ? smTree : null;
  const { active, tabs: openTabs } = useSyncExternalStore(tabs.subscribe, tabs.getState);
  useSyncExternalStore(subscribeEditorPlugins, editorPluginsVersion); // re-render when editor plugins load
  const pluginEditor = editorFor(active);
  const sceneActive = active === "3d" || active === "2d";
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pluginsOpen, setPluginsOpen] = useState(false);
  const duplicateRef = useRef<() => void>(() => {});
  const [settingsTab, setSettingsTab] = useState<"input" | "autoload" | "general">("input");
  /** Open Help (optionally at a page, e.g. "ref-Sprite2D"); null = closed. */
  const [help, setHelp] = useState<{ page?: string } | null>(null);

  /** Ask before leaving anything unsaved behind: the scene, or any open file (scripts, pictures, Loom models). */
  const mayLeave = () => {
    const unsaved = [...(dirty ? ["this scene"] : []), ...tabs.getState().dirty];
    return !unsaved.length || confirm(`Leave without saving ${unsaved.join(", ")}?`);
  };
  const closeTab = async (path: string) => {
    if (tabs.getState().dirty.has(path) && !confirm(`Close ${path} without saving your changes?`)) return;
    tabs.close(path);
    if (path.endsWith(".ts") || path.endsWith(".silk") || path.endsWith(".shader")) {
      const { disposeScript } = await import("./scripting/ScriptEditor");
      disposeScript(path);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA");
      const mod = e.ctrlKey || e.metaKey;
      if (mod && !typing && isSceneTab(tabs.getState().active) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) store.redo();
        else store.undo();
      }
      if (mod && !typing && isSceneTab(tabs.getState().active) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        store.redo();
      }
      // In a script tab the code editor handles its own Save.
      if (mod && e.key.toLowerCase() === "s" && isSceneTab(tabs.getState().active)) {
        e.preventDefault();
        project?.save();
      }
      if (e.key === "F5") {
        e.preventDefault();
        project?.play();
      }
      if (e.key === "F1") {
        e.preventDefault();
        setHelp({});
      }
      if (mod && !typing && isSceneTab(tabs.getState().active) && e.key.toLowerCase() === "d") {
        e.preventDefault();
        duplicateRef.current();
      }
      if (e.key === "F6") {
        e.preventDefault();
        project?.playScene();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [project, store, tabs]);

  const levelScript = () => {
    const root = store.getState().root;
    if (!project || !root) return;
    if (root.script) project.openScript(root.script);
    else void project.createScriptFor(root, "silk", "level");
  };
  const duplicate = () => {
    const node = store.getState().selected;
    if (!node?.parent) return;
    const copy = deserializeScene(serializeScene(node));
    store.insertNode(copy, node.parent);
    store.select(copy);
  };
  duplicateRef.current = duplicate;
  const menus = buildMenus({
    checkForUpdates: isDesktop() ? () => window.dispatchEvent(new Event(CHECK_UPDATES_EVENT)) : undefined,
    hasProject: !!project,
    canUndo,
    canRedo,
    hasSelection: !!selected && !!selected.parent,
    plugins: (project?.plugins?.installed ?? []).map((p) => ({ id: p.id, name: p.name, enabled: p.enabled })),
    save: () => project?.save(),
    newScene: () => {
      const name = prompt("Name of the new scene (e.g. level2):", "")?.trim();
      if (!name || !project) return;
      const file = `scenes/${name.replace(/[^\w-]+/g, "_")}.scene.json`;
      const root = { type: project.type === "3d" ? "Node3D" : "Node2D", name, props: {}, children: [] };
      void project.writeText(file, JSON.stringify({ version: 1, root }, null, 2) + "\n").then(() => project.openFile(file));
    },
    backToProjects: () => {
      if (!mayLeave()) return;
      closeProject();
    },
    exportGame: () => setHelp({ page: "guide-export" }),
    undo: () => store.undo(),
    redo: () => store.redo(),
    duplicate,
    deleteNode: () => selected?.parent && store.deleteNode(selected),
    addNode: () => window.dispatchEvent(new Event("spinneret:add-node")),
    levelScript,
    playScene: () => project?.playScene(),
    play: () => project?.play(),
    setMainScene: () => project && void project.setMainScene(project.scenePath ?? ""),
    openSettings: (tab) => {
      setSettingsTab(tab);
      setSettingsOpen(true);
    },
    openPlugins: () => setPluginsOpen(true),
    togglePlugin: (id, on) => void project?.setPluginEnabled(id, on),
    showBottom: (tab) => setBottomTab(tab),
    showView: (view) => tabs.activate(view),
    openHelp: (page) => setHelp(page ? { page } : {}),
    pluginItems: pluginMenuItems(),
    runPluginItem: (it) => project && void (it as PluginMenuItem).run(editorTools(project)),
  });

  return (
    <div className="editor">
      <header className="topbar">
        <button
          className="brand"
          title="Back to the Project Manager"
          onClick={() => {
            if (!mayLeave()) return;
            closeProject();
          }}
        >
          ⌂
        </button>
        <span className="brand">{project?.name ?? "Untitled project"}</span>
        <MenuBar menus={menus} />
        <span className="scene-name">
          {project?.scenePath ?? "unsaved scene"}
          {dirty ? " •" : ""}
        </span>
        <div className="spacer" />
        <button onClick={() => setHelp({})} title="Guides and the script reference (F1)">
          ? Help
        </button>
        <button onClick={() => setPluginsOpen(true)} disabled={!project} title="Turn plugins on and off, add official ones, or make your own">
          🧩 Plugins
        </button>
        <button onClick={() => setSettingsOpen(true)} disabled={!project} title="Project settings (input map, autoloads, main scene)">
          ⚙ Project
        </button>
        <button onClick={() => store.undo()} disabled={!canUndo} title="Undo (Ctrl/Cmd+Z)">
          ↶
        </button>
        <button onClick={() => store.redo()} disabled={!canRedo} title="Redo (Ctrl/Cmd+Shift+Z)">
          ↷
        </button>
        <button onClick={() => project?.save()} disabled={!project} title="Save (Ctrl+S)">
          Save
        </button>
        <button onClick={() => project?.playScene()} disabled={!project} title="Play the scene you're editing (F6)">
          ▶ Scene
        </button>
        <button className="play" onClick={() => project?.play()} disabled={!project} title="Play the game from its main scene (F5)">
          ▶ Play
        </button>
      </header>
      <aside className="left">
        <SceneTreePanel store={store} project={project} />
        <FileSystemPanel files={project?.files ?? []} project={project} />
      </aside>
      <main className="center">
        <TabBar tabs={tabs} onClose={closeTab} />
        <div className="center-body">
          {/* The scene views stay mounted (hidden) so switching tabs is instant. */}
          <div className="center-page" style={{ display: active === "2d" ? "block" : "none" }}>
            <View2DPanel store={store} project={project} active={active === "2d"} />
          </div>
          <div className="center-page" style={{ display: active === "3d" ? "block" : "none" }}>
            <ViewportPanel store={store} project={project} active={active === "3d"} />
          </div>
          {/* Pixel editors stay mounted while their tab is open, so unsaved drawing isn't lost. */}
          {project &&
            openTabs
              .filter((p) => p.endsWith(".pixel"))
              .map((p) => (
                <div key={p} className="center-page" style={{ display: active === p ? "block" : "none" }}>
                  <Suspense fallback={<div className="hint">Loading pixel editor…</div>}>
                    <PixelEditor
                      path={p}
                      tabs={tabs}
                      active={active === p}
                      readText={project.readText}
                      writeText={project.writeText}
                      writeBytes={project.writeBytes}
                      onExported={(png) => project.afterImageSaved(png)}
                    />
                  </Suspense>
                </div>
              ))}
          {project &&
            openTabs
              .filter((p) => p.endsWith(".tileset.json"))
              .map((p) => (
                <div key={p} className="center-page" style={{ display: active === p ? "block" : "none" }}>
                  <Suspense fallback={<div className="hint">Loading…</div>}>
                    <TileSetEditor
                      path={p}
                      tabs={tabs}
                      active={active === p}
                      readText={project.readText}
                      writeText={project.writeText}
                      imageUrl={(img) => `/__project/raw?path=${encodeURIComponent(img)}`}
                      onSaved={(saved) => project.afterTileSetSaved(saved)}
                    />
                  </Suspense>
                </div>
              ))}
          {/* Editors from plugins (like Loom's models) stay mounted while their tab is open, too. */}
          {project &&
            openTabs
              .filter((p) => editorFor(p))
              .map((p) => {
                const ed = editorFor(p)!;
                const Editor = ed.component;
                return (
                  <div key={p} className="center-page" style={{ display: active === p ? "block" : "none" }}>
                    <Suspense fallback={<div className="hint">Loading {ed.name}…</div>}>
                      <EditorBoundary name={ed.name}>
                      <Editor
                        path={p}
                        active={active === p}
                        readText={project.readText}
                        writeText={project.writeText}
                        writeBytes={(path, bytes) => project.writeBytes(path, new Blob([bytes as Uint8Array<ArrayBuffer>]))}
                        setDirty={(d) => tabs.setDirty(p, d)}
                        openFile={project.openFile}
                      />
                      </EditorBoundary>
                    </Suspense>
                  </div>
                );
              })}
          {!sceneActive && !active.endsWith(".pixel") && !active.endsWith(".tileset.json") && !pluginEditor && project && (
            <div className="center-page">
              <Suspense fallback={<div className="hint">Loading code editor…</div>}>
                <ScriptEditor path={active} tabs={tabs} readText={project.readText} writeText={project.writeText} />
              </Suspense>
            </div>
          )}
        </div>
        {sceneActive && (
          <BottomPanel
            log={log}
            active={bottomTab}
            onActive={setBottomTab}
            tabs={
              [
                { id: "output", label: "Output", content: <OutputPanel log={log} /> },
                { id: "assets", label: "Assets", content: <AssetsPanel project={project} /> },
                { id: "debugger", label: "Debugger", content: <DebuggerPanel openFile={(p) => void project?.openFile(p)} /> },
                project && {
                  id: "git",
                  label: "Version control",
                  content: <VersionControlPanel saveEditor={() => project.save()} projectName={project.name} />,
                },
                animState.player && {
                  id: "animation",
                  label: "🎬 Animation",
                  content: <AnimationDock store={store} anim={anim} files={project?.files ?? []} />,
                },
                smOpen && {
                  id: "statemachine",
                  label: "🔀 State Machine",
                  content: <StateMachineDock store={store} tree={smOpen} onClose={() => setSmTree(null)} />,
                },
              ].filter(Boolean) as BottomTab[]
            }
          />
        )}
      </main>
      {help && <HelpWindow startAt={help.page} onClose={() => setHelp(null)} />}
      {pluginsOpen && project && (
        <PluginsWindow
          plugins={project.plugins}
          onToggle={(id, on) => project.setPluginEnabled(id, on)}
          onAdd={(id) => project.addPlugin(id)}
          onUpdate={async (id) => {
            if (!mayLeave()) return;
            await updatePlugin(id);
            location.reload(); // its new code loads with the page
          }}
          onNew={(name, author) => project.newPlugin(name, author)}
          onEdit={(path) => {
            project.openFile(path);
            setPluginsOpen(false);
          }}
          onHelp={() => setHelp({ page: "guide-plugins" })}
          onClose={() => setPluginsOpen(false)}
        />
      )}
      {settingsOpen && project && (
        <ProjectSettings
          input={project.input}
          onChange={(next) => project.setInput(next).catch((e) => alert(String(e)))}
          autoload={project.autoload}
          onAutoload={(next) => project.setAutoload(next).catch((e) => alert(String(e)))}
          mainScene={project.mainScene}
          onMainScene={(p) => project.setMainScene(p).catch((e) => alert(String(e)))}
          theme={project.theme}
          styles={project.styles}
          onLook={(t, st) => project.setLook(t, st).catch((e) => alert(String(e)))}
          files={project.files}
          initialTab={settingsTab}
          readText={project.readText}
          writeText={project.writeText}
          openAt={(path, line) => {
            project.openFile(path);
            debugStore().reveal(path, line);
            setSettingsOpen(false);
          }}
          onClose={() => setSettingsOpen(false)}
        />
      )}
      <aside className="right">
        <InspectorPanel store={store} files={project?.files ?? []} project={project} anim={anim} onHelp={(page) => setHelp({ page })} />
      </aside>
    </div>
  );
}
