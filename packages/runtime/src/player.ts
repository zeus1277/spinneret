import type { Node } from "./Node";
import type { FetchSceneJSON } from "./instancing";
import type { ScriptLoader } from "./scripts";
import { createGameRuntime, type Autoload, type GameRuntime } from "./game";
import { SaveData } from "./SaveData";
import { SceneTree } from "./SceneTree";
import { Viewport } from "./Viewport";
import { PhysicsWorld, sceneHasPhysics } from "./physics/PhysicsWorld";
import { PhysicsWorld2D, sceneHas2DPhysics } from "./physics2d/PhysicsWorld2D";
import { Input } from "./input/Input";
import { Theme } from "./ui/style";
import { debugStats } from "./debug/debugDraw";
import { attachDebugger, type DebugPort } from "./debugger";
import type { DisplaySettings } from "./display";
import { DEFAULT_INPUT_MAP, type InputMap } from "./input/defaults";

export type PlayerOptions = {
  canvas: HTMLCanvasElement;
  /** Project-relative scene path, e.g. "scenes/main.scene.json". */
  scenePath: string;
  /** Reads a scene file (and any prefab it uses) by project-relative path. */
  fetchJSON: FetchSceneJSON;
  /** Reads a project text file (for the project's own CSS). */
  fetchText?: (path: string) => Promise<string | null>;
  /** The project's theme file (JSON), applied before the first scene. */
  theme?: string;
  /** The project's own CSS files, added to the page. */
  styles?: string[];
  loadScript: ScriptLoader;
  /** Action map from project.json (defaults if missing). */
  input?: InputMap;
  /** Game resolution and scaling (project.json "display"). */
  display?: DisplaySettings;
  /** Always-loaded nodes (project.json "autoload"). */
  autoload?: Autoload[];
  /** Project name: keeps this game's SaveData apart from other games'. */
  name?: string;
  /** Let F3 show the debug overlay (FPS, node count, collision shapes). On in the editor's Play, off in exports. */
  debug?: boolean;
  /** Connect the editor's Debugger (live tree, pause/step, breakpoints) over this channel. */
  debugPort?: DebugPort;
};

/** Load a scene, attach its scripts and run it until stop() is called. Used by Play and by exported games. */
export async function runPlayer(opts: PlayerOptions): Promise<{ stop(): void; tree: SceneTree; game: GameRuntime }> {
  if (opts.name) SaveData.setNamespace(opts.name);
  let physics: PhysicsWorld | undefined;
  let physics2d: PhysicsWorld2D | undefined;
  let game: GameRuntime | undefined;
  // Physics (and its download) only once something needs it.
  const ensurePhysics = async (nodes: Node) => {
    if (!physics && sceneHasPhysics(nodes)) physics = await PhysicsWorld.create();
    if (!physics2d && sceneHas2DPhysics(nodes)) physics2d = await PhysicsWorld2D.create();
    if (game) {
      if (physics && !game.tree.physics) (game.tree.physics = physics).addTree(game.root);
      if (physics2d && !game.tree.physics2d) (game.tree.physics2d = physics2d).addTree(game.root);
    }
  };
  // The project's look: its theme and its own CSS, before anything is shown.
  let css: HTMLStyleElement | null = null;
  if (opts.theme) {
    try {
      const data = await opts.fetchJSON(opts.theme);
      if (data) Theme.set(data as unknown as Record<string, never>);
      else console.warn(`The theme file "${opts.theme}" wasn't found.`);
    } catch (e) {
      console.warn(`The theme "${opts.theme}" couldn't be used: ${(e as Error).message}`);
    }
  }
  if (opts.styles?.length && opts.fetchText && typeof document !== "undefined") {
    const texts = await Promise.all(opts.styles.map((p) => opts.fetchText!(p).catch(() => null)));
    css = document.createElement("style");
    css.dataset.spinneret = "styles";
    css.textContent = texts.filter(Boolean).join("\n");
    document.head.appendChild(css);
  }
  game = await createGameRuntime({ fetchJSON: opts.fetchJSON, loadScript: opts.loadScript, autoload: opts.autoload, ensurePhysics });
  await game.changeScene(opts.scenePath);
  await ensurePhysics(game.root);
  const tree = game.tree;

  const viewport = new Viewport(opts.canvas, game.root, { display: opts.display });
  // Measure the page area (the canvas itself gets resized for pixel-perfect scaling).
  const host = opts.canvas.parentElement ?? document.body;
  const fit = () => viewport.resize(host.clientWidth, host.clientHeight);
  fit();
  window.addEventListener("resize", fit);

  Input.reset();
  Input.setActions(opts.input ?? DEFAULT_INPUT_MAP);
  const detachInput = Input.attach(window);
  // Mouse → world coordinates through this game's canvas and 2D camera.
  Input.setPointerMapper((x, y) => viewport.screenToWorld2D(x, y));
  tree.start();

  // F3: debug overlay.
  let overlay: HTMLDivElement | null = null;
  let frames = 0;
  let since = performance.now();
  const toggleDebug = (e: KeyboardEvent) => {
    if (e.code !== "F3") return;
    e.preventDefault();
    if (overlay) {
      overlay.remove();
      overlay = null;
      viewport.showCollisionShapes = false;
      return;
    }
    overlay = document.createElement("div");
    overlay.className = "engine-debug";
    Object.assign(overlay.style, {
      position: "absolute", right: "6px", top: "6px", padding: "4px 8px", zIndex: "1000",
      font: "12px/1.4 monospace", color: "#9f9", background: "rgba(0,0,0,0.6)", pointerEvents: "none", whiteSpace: "pre",
    });
    overlay.textContent = "…";
    host.appendChild(overlay);
    viewport.showCollisionShapes = true;
    frames = 0;
    since = performance.now();
  };
  if (opts.debug) window.addEventListener("keydown", toggleDebug);

  let last = performance.now();
  let frame = 0;
  let running = true;
  const control = { paused: false, stepping: false };
  const debugAgent = opts.debugPort
    ? attachDebugger({ tree, getRoot: () => game!.root, getScene: () => game!.currentScenePath ?? opts.scenePath, port: opts.debugPort, control })
    : null;
  const loop = (now: number) => {
    if (!running) return;
    const delta = Math.min((now - last) / 1000, 0.25);
    last = now;
    // The debugger can hold the game still; "step" runs exactly one frame.
    if (!control.paused || control.stepping) tree.tick(control.stepping ? 1 / 60 : delta);
    viewport.render();
    debugAgent?.afterFrame();
    if (overlay) {
      frames++;
      if (now - since >= 250) {
        const fps = Math.round((frames * 1000) / (now - since));
        overlay.textContent = `FPS ${fps}\nNodes ${debugStats(game!.root).nodes}\nScene ${game!.currentScenePath}${tree.paused ? "\nPAUSED" : ""}\nF3 to hide`;
        frames = 0;
        since = now;
      }
    }
    frame = requestAnimationFrame(loop);
  };
  frame = requestAnimationFrame(loop);

  return {
    tree,
    game,
    stop() {
      running = false;
      cancelAnimationFrame(frame);
      debugAgent?.detach();
      window.removeEventListener("resize", fit);
      window.removeEventListener("keydown", toggleDebug);
      overlay?.remove();
      viewport.dispose();
      physics?.dispose();
      physics2d?.dispose();
      detachInput();
      Input.setPointerMapper(null);
      css?.remove();
      if (opts.theme) Theme.clear();
    },
  };
}
