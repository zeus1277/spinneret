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
  gltf.scene.animations = gltf.animations; // keep Blender actions so ModelInstance3D can play them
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

type JSONLoader = (url: string) => Promise<unknown>;
const defaultJSONLoader: JSONLoader = async (url) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
};
let jsonLoader: JSONLoader = defaultJSONLoader;

/** Swap how project JSON files are loaded (tests). Pass null to restore the default. */
export function setJSONLoader(fn: JSONLoader | null): void {
  jsonLoader = fn ?? defaultJSONLoader;
}

/** Load a project JSON file (e.g. a .sprite.json) by its project path. */
export function loadJSON<T>(path: string): Promise<T> {
  return jsonLoader(resolveResourceUrl(path)) as Promise<T>;
}

type TextLoader = (url: string) => Promise<string>;
const defaultTextLoader: TextLoader = async (url) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.text();
};
let textLoader: TextLoader = defaultTextLoader;

/** Swap how project text files (e.g. .shader) are loaded (tests). Pass null to restore the default. */
export function setTextLoader(fn: TextLoader | null): void {
  textLoader = fn ?? defaultTextLoader;
}

/** Load a project text file by its project path. */
export function loadText(path: string): Promise<string> {
  return textLoader(resolveResourceUrl(path));
}
