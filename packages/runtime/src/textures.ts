import * as THREE from "three";
import { resolveResourceUrl } from "./resources";

type Loader = (url: string) => Promise<THREE.Texture>;

let filter: "nearest" | "linear" = "nearest";

const defaultLoader: Loader = async (url) => {
  const t = await new THREE.TextureLoader().loadAsync(url);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};

let loader: Loader = defaultLoader;
const cache = new Map<string, Promise<THREE.Texture>>();

function applyFilter(t: THREE.Texture) {
  const nearest = filter === "nearest";
  t.magFilter = nearest ? THREE.NearestFilter : THREE.LinearFilter;
  t.minFilter = nearest ? THREE.NearestFilter : THREE.LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
}

/** Crisp pixel art ("nearest", the default) or smooth ("linear"). */
export function setTextureFilter(f: "nearest" | "linear"): void {
  filter = f;
}

/** Swap how images are loaded (tests). Pass null to restore the default. */
export function setTextureLoader(fn: Loader | null): void {
  loader = fn ?? defaultLoader;
  cache.clear();
}

/** Load a project image once and share it. */
export function loadTexture(path: string): Promise<THREE.Texture> {
  let p = cache.get(path);
  if (!p) {
    p = loader(resolveResourceUrl(path)).then((t) => {
      applyFilter(t);
      return t;
    });
    p.catch(() => cache.delete(path));
    cache.set(path, p);
  }
  return p;
}

/** After an image file changes (e.g. saved from the pixel editor), show the new pixels everywhere it's used. */
export async function reloadTexture(path: string): Promise<void> {
  const cached = cache.get(path);
  if (!cached) return;
  const existing = await cached.catch(() => null);
  if (!existing) return;
  const url = resolveResourceUrl(path);
  const fresh = await loader(url + (url.includes("?") ? "&" : "?") + "v=" + Date.now());
  existing.image = fresh.image;
  existing.needsUpdate = true;
}
