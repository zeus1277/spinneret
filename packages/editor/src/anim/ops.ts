import type { AnimationData, AnimationLibrary, Key, Node } from "@engine/runtime";

/** Edits to an AnimationPlayer's animations. Each returns a new library and never changes its input (undo relies on it). */

const clone = (l: AnimationLibrary): AnimationLibrary => structuredClone(l);
const SAME_TIME = 1e-4;

function uniqueName(lib: AnimationLibrary, name: string) {
  if (!lib[name]) return name;
  let i = 2;
  while (lib[`${name} ${i}`]) i++;
  return `${name} ${i}`;
}

export function addAnimation(lib: AnimationLibrary, name: string): AnimationLibrary {
  const out = clone(lib);
  out[uniqueName(lib, name.trim() || "animation")] = { length: 1, loop: false, tracks: [] };
  return out;
}

export function renameAnimation(lib: AnimationLibrary, from: string, to: string): AnimationLibrary {
  to = to.trim();
  if (!lib[from] || !to || to === from || lib[to]) return lib;
  const out: AnimationLibrary = {};
  for (const [k, v] of Object.entries(clone(lib))) out[k === from ? to : k] = v;
  return out;
}

export function removeAnimation(lib: AnimationLibrary, name: string): AnimationLibrary {
  const out = clone(lib);
  delete out[name];
  return out;
}

export function setAnimMeta(lib: AnimationLibrary, name: string, meta: Partial<Pick<AnimationData, "length" | "loop">>): AnimationLibrary {
  const out = clone(lib);
  const a = out[name];
  if (!a) return lib;
  if (meta.length !== undefined) a.length = Math.max(0.05, meta.length);
  if (meta.loop !== undefined) a.loop = meta.loop;
  return out;
}

const sortKeys = (keys: Key[]) => keys.sort((a, b) => a.t - b.t);

export function insertKey(lib: AnimationLibrary, anim: string, path: string, prop: string, t: number, v: unknown): AnimationLibrary {
  const out = clone(lib);
  const a = out[anim];
  if (!a) return lib;
  let tr = a.tracks.find((x) => x.path === path && x.prop === prop);
  if (!tr) a.tracks.push((tr = { path, prop, keys: [] }));
  const existing = tr.keys.find((k) => Math.abs(k.t - t) < SAME_TIME);
  if (existing) existing.v = structuredClone(v);
  else tr.keys.push({ t, v: structuredClone(v) });
  sortKeys(tr.keys);
  return out;
}

export function moveKey(lib: AnimationLibrary, anim: string, track: number, key: number, t: number): AnimationLibrary {
  const out = clone(lib);
  const a = out[anim];
  const k = a?.tracks[track]?.keys[key];
  if (!k) return lib;
  k.t = Math.max(0, Math.min(t, a.length));
  sortKeys(a.tracks[track].keys);
  return out;
}

export function setKey(lib: AnimationLibrary, anim: string, track: number, key: number, patch: Partial<Pick<Key, "v" | "ease">>): AnimationLibrary {
  const out = clone(lib);
  const k = out[anim]?.tracks[track]?.keys[key];
  if (!k) return lib;
  if ("v" in patch) k.v = structuredClone(patch.v);
  if (patch.ease) k.ease = patch.ease;
  return out;
}

export function removeKey(lib: AnimationLibrary, anim: string, track: number, key: number): AnimationLibrary {
  const out = clone(lib);
  const keys = out[anim]?.tracks[track]?.keys;
  if (!keys?.[key]) return lib;
  keys.splice(key, 1);
  return out;
}

export function removeTrack(lib: AnimationLibrary, anim: string, track: number): AnimationLibrary {
  const out = clone(lib);
  if (!out[anim]?.tracks[track]) return lib;
  out[anim].tracks.splice(track, 1);
  return out;
}

/** The path a track uses to reach `target`: relative to the player's parent ("." = the parent). */
export function trackPath(player: Node, target: Node): string {
  const base = player.parent;
  if (!base) return target.name;
  const chain = (n: Node) => {
    const out: Node[] = [];
    for (let c: Node | null = n; c; c = c.parent) out.unshift(c);
    return out;
  };
  const a = chain(base), b = chain(target);
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const parts = [...Array(a.length - i).fill(".."), ...b.slice(i).map((n) => n.name)];
  return parts.length ? parts.join("/") : ".";
}

export const isSoundFile = (path: string) => /\.(wav|mp3|ogg)$/i.test(path);

/** A sound key at time t (dropped from the FileSystem): goes on the animation's Sounds track ("@sound"). */
export function addSoundKey(lib: AnimationLibrary, anim: string, t: number, path: string): AnimationLibrary {
  const out = clone(lib);
  const a = out[anim];
  if (!a) return lib;
  let track = a.tracks.find((tr) => tr.prop === "@sound");
  if (!track) a.tracks.push((track = { path: ".", prop: "@sound", keys: [] }));
  const same = track.keys.find((k) => Math.abs(k.t - t) < 1e-6);
  if (same) same.v = path;
  else track.keys.push({ t, v: path });
  track.keys.sort((x, y) => x.t - y.t);
  return out;
}
