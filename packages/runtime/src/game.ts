import { Node } from "./Node";
import { SceneTree } from "./SceneTree";
import { deserializeScene } from "./scene";
import { loadSceneBundle, type FetchSceneJSON } from "./instancing";
import { attachScripts, type ScriptLoader } from "./scripts";
import { Panel } from "./ui/Control";

/** How a scene change looks: `fade` seconds in total (half out, half in), through `color` (default black). */
export type SceneChangeOptions = { fade?: number; color?: string };

/** A node that's always there, whatever scene is running: a script (.ts) or a scene (.scene.json). Set in project.json. */
export type Autoload = { name: string; path: string };

export type GameRuntimeOptions = {
  fetchJSON: FetchSceneJSON;
  loadScript: ScriptLoader;
  autoload?: Autoload[];
  /** Make sure physics exists for these nodes (the player creates Rapier worlds on demand). */
  ensurePhysics(nodes: Node): Promise<void>;
};

export interface GameRuntime {
  /** The top of the tree: autoloads first, then the current scene. Named "root", so "/root/Global" works. */
  readonly root: Node;
  readonly tree: SceneTree;
  readonly currentScene: Node | null;
  readonly currentScenePath: string;
  instantiate(path: string): Promise<Node>;
  changeScene(path: string, options?: SceneChangeOptions): Promise<void>;
  reloadScene(options?: SceneChangeOptions): Promise<void>;
  autoload<T extends Node = Node>(name: string): T | null;
}

let running: GameRuntime | null = null;

export async function createGameRuntime(opts: GameRuntimeOptions): Promise<GameRuntime> {
  const root = new Node();
  root.name = "root";
  const tree = new SceneTree(root, { mode: "play" });
  const autoloadNames = new Set<string>();
  let current: Node | null = null;
  let currentPath = "";

  const build = async (path: string): Promise<Node> => {
    const { scene, scenes } = await loadSceneBundle(path, opts.fetchJSON);
    return attachScripts(deserializeScene(scene, { scenes }), opts.loadScript);
  };

  for (const a of opts.autoload ?? []) {
    let node: Node;
    try {
      if (/\.(ts|js|silk)$/.test(a.path)) { // a script (Silk, TypeScript or JavaScript); anything else is a scene
        const mod = await opts.loadScript(a.path);
        node = new mod.default();
        node.script = a.path;
      } else node = await build(a.path);
    } catch (e) {
      console.error(`Autoload "${a.name}" (${a.path}) couldn't be loaded`, e);
      continue;
    }
    node.name = a.name;
    root.addChild(node);
    autoloadNames.add(a.name);
  }
  await opts.ensurePhysics(root);

  const rt: GameRuntime = {
    root,
    tree,
    get currentScene() {
      return current;
    },
    get currentScenePath() {
      return currentPath;
    },
    async instantiate(path) {
      const node = await build(path);
      await opts.ensurePhysics(node);
      return node;
    },
    async changeScene(path, options) {
      const fade = Math.max(0, options?.fade ?? 0);
      let cover: Panel | null = null;
      if (fade > 0) {
        cover = new Panel();
        cover.name = "__SceneFade";
        cover.anchor = "full";
        cover.color = options?.color ?? "#000000";
        cover.opacity = 0;
        cover.processMode = "always"; // keeps fading while the game is paused
        root.addChild(cover);
        await cover.tween().to(cover, { opacity: 1 }, fade / 2).done;
      }
      try {
        const next = await build(path); // throws (leaving the old scene) if it can't be loaded
        await opts.ensurePhysics(next);
        await Promise.resolve(); // never swap in the middle of a frame
        if (current?.parent === root) root.removeChild(current);
        root.addChild(next);
        current = next;
        currentPath = path;
        if (cover) {
          root.removeChild(cover);
          root.addChild(cover); // stay on top of the new scene
          await cover.tween().to(cover, { opacity: 0 }, fade / 2).done;
        }
      } finally {
        if (cover?.parent) cover.parent.removeChild(cover);
      }
    },
    async reloadScene(options) {
      if (currentPath) await rt.changeScene(currentPath, options);
    },
    autoload<T extends Node = Node>(name: string) {
      if (!autoloadNames.has(name)) return null;
      return (root.children.find((c) => c.name === name) as T | undefined) ?? null;
    },
  };
  running = rt;
  return rt;
}

function game(): GameRuntime {
  if (!running) throw new Error("The game isn't running (Game only works while playing).");
  return running;
}

/**
 * The running game, for scripts:
 * `await Game.changeScene("scenes/level2.scene.json")`, `const bullet = await Game.instantiate("scenes/bullet.scene.json")`,
 * `Game.autoload<Global>("Global")`.
 */
export const Game = {
  instantiate: (path: string) => game().instantiate(path),
  /** Go to another scene. `{ fade: 0.5 }` fades through black; add `color: "#fff"` for another colour. */
  changeScene: (path: string, options?: SceneChangeOptions) => game().changeScene(path, options),
  reloadScene: (options?: SceneChangeOptions) => game().reloadScene(options),
  autoload: <T extends Node = Node>(name: string) => running?.autoload<T>(name) ?? null,
  get currentScene(): Node | null {
    return running?.currentScene ?? null;
  },
  get currentScenePath(): string {
    return running?.currentScenePath ?? "";
  },
  /** Every node in the running game that's in a group, in tree order. */
  getNodesInGroup<T extends Node = Node>(group: string): T[] {
    const out: T[] = [];
    const visit = (n: Node) => {
      if (n.isInGroup(group)) out.push(n as T);
      n.children.forEach(visit);
    };
    if (running) visit(running.root);
    return out;
  },
  /**
   * How far this frame is between the last physics step and the next, 0 to 1. Physics runs 60 times a second; blend a
   * camera between its last two physics positions by this much and it moves smoothly on a 144 Hz screen too.
   */
  get physicsFraction(): number {
    return running?.tree.physicsFraction ?? 0;
  },
  /** Pause the game: "pausable" nodes and physics stop; "always" / "whenPaused" nodes keep running. */
  get paused(): boolean {
    return running?.tree.paused ?? false;
  },
  set paused(on: boolean) {
    if (running) running.tree.paused = on;
  },
};
