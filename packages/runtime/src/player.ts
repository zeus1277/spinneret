import { deserializeScene, type SceneJSON } from "./scene";
import { attachScripts, type ScriptLoader } from "./scripts";
import { SceneTree } from "./SceneTree";
import { Viewport } from "./Viewport";

export type PlayerOptions = {
  canvas: HTMLCanvasElement;
  sceneUrl: string;
  loadScript: ScriptLoader;
};

/** Load a scene, attach its scripts and run it until stop() is called. Used by Play and by exported games. */
export async function runPlayer(opts: PlayerOptions): Promise<{ stop(): void; tree: SceneTree }> {
  const res = await fetch(opts.sceneUrl);
  if (!res.ok) throw new Error(`Could not load scene ${opts.sceneUrl} (${res.status})`);
  const json = (await res.json()) as SceneJSON;
  const root = await attachScripts(deserializeScene(json), opts.loadScript);

  const viewport = new Viewport(opts.canvas, root);
  const fit = () => viewport.resize(opts.canvas.clientWidth, opts.canvas.clientHeight);
  fit();
  window.addEventListener("resize", fit);

  const tree = new SceneTree(root, { mode: "play" });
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
    },
  };
}
