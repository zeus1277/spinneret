import type { Autoload } from "@engine/runtime";

/** A name scripts can use (`Game.autoload("Global")`, `/root/Global`): letters, digits, _; not starting with a digit. */
const VALID = /^[A-Za-z_][A-Za-z0-9_]*$/;
const ok = (list: Autoload[], name: string, except = -1) => VALID.test(name) && name !== "root" && !list.some((a, i) => i !== except && a.name === name);

export function autoloadNameFor(path: string): string {
  const base = path.split("/").pop()!.replace(/\.(scene\.json|ts)$/, "");
  const name = base
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join("");
  return /^[0-9]/.test(name) ? `_${name}` : name || "Global";
}

export function addAutoload(list: Autoload[], name: string, path: string): Autoload[] {
  name = name.trim();
  return ok(list, name) && path ? [...list, { name, path }] : list;
}

export function renameAutoload(list: Autoload[], index: number, name: string): Autoload[] {
  name = name.trim();
  if (!list[index] || !ok(list, name, index)) return list;
  return list.map((a, i) => (i === index ? { ...a, name } : a));
}

export function moveAutoload(list: Autoload[], index: number, by: -1 | 1): Autoload[] {
  const j = index + by;
  if (!list[index] || j < 0 || j >= list.length) return list;
  const out = [...list];
  [out[index], out[j]] = [out[j], out[index]];
  return out;
}

export function removeAutoload(list: Autoload[], index: number): Autoload[] {
  return list.filter((_, i) => i !== index);
}
