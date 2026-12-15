import { deserializeScene } from "./scene";
import { loadSceneBundle, type FetchSceneJSON } from "./instancing";
import { attachScripts, type ScriptLoader } from "./scripts";
import { SceneTree } from "./SceneTree";
import { Viewport } from "./Viewport";
import { PhysicsWorld, sceneHasPhysics } from "./physics/PhysicsWorld";
import { Input } from "./input/Input";
import { DEFAULT_INPUT_MAP, type InputMap } from "./input/defaults";

export type PlayerOptions = {
  canvas: HTMLCanvasElement;
  /** Project-relative scene path, e.g. "scenes/main.scene.json". */
  scenePath: string;
  /** Reads a scene file (and any prefab it uses) by project-relative path. */
  fetchJSON: FetchSceneJSON;
  loadScript: ScriptLoader;
  /** Action map from project.json (defaults if missing). */
  input?: InputMap;
};

/** Load a scene, attach its scripts and run it until stop() is called. Used by Play and by exported games. */
export async function runPlayer(opts: PlayerOptions): Promise<{ stop(): void; tree: SceneTree }> {
  const { scene, scenes } = await loadSceneBundle(opts.scenePath, opts.fetchJSON);
  const root = await attachScripts(deserializeScene(scene, { scenes }), opts.loadScript);

  const viewport = new Viewport(opts.canvas, root);
  const fit = () => viewport.resize(opts.canvas.clientWidth, opts.canvas.clientHeight);
  fit();
  window.addEventListener("resize", fit);

  // Physics (and its download) only for scenes that use it.
  let physics: PhysicsWorld | undefined;
  if (sceneHasPhysics(root)) {
    physics = await PhysicsWorld.create();
    physics.addTree(root);
  }
  Input.reset();
  Input.setActions(opts.input ?? DEFAULT_INPUT_MAP);
  const detachInput = Input.attach(window);

  const tree = new SceneTree(root, { mode: "play", physics });
  tree.start();

  let last = performance.now();
  let frame = 0;
  let running = true;
  const loop = (now: number) => {
    if (!running) return;
    const delta = Math.min((now - last) / 1000, 0.25);
    last = now;
    tree.tick(delta);
    viewport.render();
    frame = requestAnimationFrame(loop);
  };
  frame = requestAnimationFrame(loop);

  return {
    tree,
    stop() {
      running = false;
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", fit);
      viewport.dispose();
      physics?.dispose();
      detachInput();
    },
  };
}
