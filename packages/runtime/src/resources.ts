import * as THREE from "three";

type UrlResolver = (path: string) => string;
type ModelLoader = (url: string) => Promise<THREE.Object3D>;

let urlResolver: UrlResolver = (p) => p;

/**
 * Tell the engine how project file paths (e.g. "assets/tree.glb") become URLs.
 * Exported games use the path as-is; the editor routes it through its dev server.
 */
export function setResourceUrlResolver(fn: UrlResolver): void {
  urlResolver = fn;
}

export function resolveResourceUrl(path: string): string {
  return urlResolver(path);
}

const gltfLoader: ModelLoader = async (url) => {
  const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
  const gltf = await new GLTFLoader().loadAsync(url);
  return gltf.scene;
};

let modelLoader: ModelLoader = gltfLoader;

/** Swap how models are loaded (tests, custom formats). Pass null to restore the glTF loader. */
export function setModelLoader(fn: ModelLoader | null): void {
  modelLoader = fn ?? gltfLoader;
}

export function loadModel(path: string): Promise<THREE.Object3D> {
  return modelLoader(resolveResourceUrl(path));
}
