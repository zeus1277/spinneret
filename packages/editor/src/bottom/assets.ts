export type AssetKind = "image" | "sprite" | "tileset" | "pixel" | "scene" | "model" | "audio" | "script" | "other";

export function assetKind(path: string): AssetKind {
  const p = path.toLowerCase();
  if (p.endsWith(".sprite.json")) return "sprite";
  if (p.endsWith(".tileset.json")) return "tileset";
  if (p.endsWith(".scene.json")) return "scene";
  if (p.endsWith(".pixel")) return "pixel";
  if (/\.(png|jpe?g|webp|gif)$/.test(p)) return "image";
  if (/\.(glb|gltf)$/.test(p)) return "model";
  if (/\.(wav|mp3|ogg)$/.test(p)) return "audio";
  if (p.endsWith(".ts") || p.endsWith(".silk")) return "script";
  return "other";
}

export const KIND_ORDER: AssetKind[] = ["image", "sprite", "tileset", "pixel", "scene", "model", "audio", "script", "other"];

/** Files whose name contains `query` (case-insensitive), of one kind or all, sorted by kind then name. */
export function filterAssets(files: string[], f: { query: string; kind: AssetKind | "all" }): string[] {
  const q = f.query.trim().toLowerCase();
  const name = (p: string) => p.split("/").pop()!.toLowerCase();
  return files
    .filter((p) => (f.kind === "all" || assetKind(p) === f.kind) && (!q || name(p).includes(q)))
    .sort((a, b) => KIND_ORDER.indexOf(assetKind(a)) - KIND_ORDER.indexOf(assetKind(b)) || name(a).localeCompare(name(b)));
}
