import * as THREE from "three";
import { Viewport, deserializeScene, loadModel, loadSceneBundle, type DisplaySettings, type Node } from "@engine/runtime";
import { fileUrl } from "../project";

const W = 128;
const H = 96;

let renderer: THREE.WebGLRenderer | null = null;
/** One small offscreen renderer for every preview (browsers only allow a handful of WebGL contexts). */
function shared(): THREE.WebGLRenderer {
  if (!renderer) {
    renderer = new THREE.WebGLRenderer({ canvas: document.createElement("canvas"), antialias: true, preserveDrawingBuffer: true, alpha: true });
    renderer.setSize(W, H, false);
  }
  return renderer;
}

const cache = new Map<string, Promise<string | null>>();
let queue: Promise<unknown> = Promise.resolve();

/** Forget saved pictures (after files change). */
export function clearPreviews(): void {
  cache.clear();
}

/** A picture of a model or scene as a data URL, or null if it can't be drawn (the panel shows an icon then). */
export function renderPreview(path: string, display?: DisplaySettings): Promise<string | null> {
  let p = cache.get(path);
  if (!p) {
    // One at a time: they share the renderer.
    p = queue.then(() => draw(path, display)).catch((e) => {
      console.warn(`No preview for ${path}`, e);
      return null;
    });
    queue = p;
    cache.set(path, p);
  }
  return p;
}

async function draw(path: string, display?: DisplaySettings): Promise<string | null> {
  if (typeof document === "undefined") return null;
  if (/\.(glb|gltf)$/i.test(path)) return drawModel(path);
  if (path.endsWith(".scene.json")) return drawScene(path, display);
  return null;
}

async function drawModel(path: string): Promise<string> {
  const r = shared();
  r.setSize(W, H, false);
  const obj = await loadModel(path);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight("#ffffff", "#444444", 1.2));
  const sun = new THREE.DirectionalLight("#ffffff", 1.5);
  sun.position.set(2, 3, 2);
  scene.add(sun, obj);
  // Frame the model's bounding box from a three-quarter view.
  const box = new THREE.Box3().setFromObject(obj);
  const size = box.getSize(new THREE.Vector3()).length() || 1;
  const center = box.getCenter(new THREE.Vector3());
  const cam = new THREE.PerspectiveCamera(35, W / H, size / 100, size * 10);
  cam.position.copy(center).add(new THREE.Vector3(1, 0.7, 1).normalize().multiplyScalar(size * 1.4));
  cam.lookAt(center);
  r.setClearColor("#1c202b", 1);
  r.render(scene, cam);
  const url = r.domElement.toDataURL("image/png");
  dispose(obj);
  return url;
}

async function drawScene(path: string, display?: DisplaySettings): Promise<string> {
  const fetchJSON = async (p: string) => {
    const res = await fetch(fileUrl(p));
    return res.ok ? res.json() : null;
  };
  const { scene, scenes } = await loadSceneBundle(path, fetchJSON);
  const root = deserializeScene(scene, { scenes });
  await waitForLoads(root);
  const r = shared();
  const vp = new Viewport(r.domElement, root, {
    // Share the renderer; the viewport mustn't dispose it.
    createRenderer: () => ({
      render: (s, c) => r.render(s, c),
      setSize: () => r.setSize(W, H, false),
      dispose() {},
      get autoClear() {
        return r.autoClear;
      },
      set autoClear(v) {
        r.autoClear = v;
      },
      clearDepth: () => r.clearDepth(),
    }),
    display: display ? { ...display, stretch: "fit" } : undefined,
  });
  vp.resize(W, H);
  r.setClearColor("#1c202b", 1);
  vp.render();
  const url = r.domElement.toDataURL("image/png");
  vp.dispose();
  return url;
}

/** Wait (briefly) for textures, sprite sheets, tilesets and models the scene's nodes load. */
async function waitForLoads(root: Node) {
  const waits: Promise<unknown>[] = [];
  const visit = (n: Node) => {
    const loaded = (n as unknown as { loaded?: Promise<unknown> }).loaded;
    if (loaded && typeof loaded.then === "function") waits.push(loaded.catch(() => {}));
    n.children.forEach(visit);
  };
  visit(root);
  await Promise.race([Promise.all(waits), new Promise((r) => setTimeout(r, 3000))]);
}

function dispose(obj: THREE.Object3D) {
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    m.geometry?.dispose();
    const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
    for (const mat of mats) mat.dispose();
  });
}
