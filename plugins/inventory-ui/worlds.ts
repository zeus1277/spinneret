/**
 * Saved worlds for a main menu, like a block game's world list: each world has a name, a seed and its new-world
 * settings, and its own save data (under `world:<id>`). The world being played is kept as "current_world".
 */
import { SaveData } from "@engine/runtime";

export type WorldRecord = {
  id: string;
  name: string;
  seed: string;
  /** The settings chosen when it was made (setting id → value). */
  settings: Record<string, string | number | boolean>;
  /** When it was made and last played (ms since 1970). */
  created: number;
  played: number;
};

/** One setting on the Create World screen. */
export type WorldSetting = {
  id: string;
  label: string;
  /** Settings are shown in groups (Game, World, Terrain…). */
  group: string;
  kind: "choice" | "slider" | "toggle" | "text";
  /** For choices: [value, label] pairs. */
  options?: [string, string][];
  min?: number;
  max?: number;
  step?: number;
  default: string | number | boolean;
  /** A line under it. */
  hint?: string;
  /** For sliders: what a value says ("amount": 0 = None, 1 = Normal, else ×n; "size": Small, Normal, Large…). */
  format?: "amount" | "size" | "number";
};

/** The settings a block-game world starts with (the VoxelWorld's apply_settings takes these ids). */
export const VOXEL_WORLD_SETTINGS: WorldSetting[] = [
  { id: "mode", label: "Game mode", group: "Game", kind: "choice", options: [["survival", "Survival"], ["creative", "Creative"]], default: "survival", hint: "Survival: gather and craft. Creative: every block, fly, build freely." },
  { id: "type", label: "World type", group: "World", kind: "choice", options: [["standard", "Standard"], ["amplified", "Amplified"], ["flat", "Flat"]], default: "standard", hint: "Amplified: huge mountains and deep valleys." },
  { id: "structures", label: "Structures", group: "World", kind: "slider", min: 0, max: 3, step: 0.25, default: 1, format: "amount", hint: "Villages, windmills, watchtowers, ruins and dungeons." },
  { id: "biomeSize", label: "Biome size", group: "Terrain", kind: "slider", min: 0.25, max: 4, step: 0.25, default: 1, format: "size" },
  { id: "caves", label: "Caves", group: "Terrain", kind: "slider", min: 0, max: 2, step: 0.25, default: 1, format: "amount" },
  { id: "ores", label: "Ores", group: "Terrain", kind: "slider", min: 0, max: 3, step: 0.25, default: 1, format: "amount" },
  { id: "trees", label: "Trees", group: "Terrain", kind: "slider", min: 0, max: 3, step: 0.25, default: 1, format: "amount" },
];

export const CURRENT_WORLD = "current_world";
/** Where a world's own save data lives. */
export const worldDataKey = (id: string) => `world:${id}`;

/** A random seed, like a block game's: a whole number (as text, so typed seeds can be words too). */
export function randomSeed(rnd: () => number = Math.random): string {
  return String(Math.floor(rnd() * 4294967296) - 2147483648);
}

/** What a slider's value says. */
export function settingText(s: WorldSetting, v: unknown): string {
  if (s.kind === "toggle") return v ? "On" : "Off";
  if (s.kind === "choice") return s.options?.find(([k]) => k === v)?.[1] ?? String(v);
  if (s.kind !== "slider") return String(v ?? "");
  const n = Number(v);
  if (s.format === "amount") return n === 0 ? "None" : n === 1 ? "Normal" : `${n}×`;
  if (s.format === "size") return n === 1 ? "Normal" : n < 1 ? `Small (${n}×)` : `Large (${n}×)`;
  return String(n);
}

/** Settings checked against their kinds and ranges (missing ones take their defaults). */
export function cleanSettings(defs: WorldSetting[], values: Record<string, unknown>): WorldRecord["settings"] {
  const out: WorldRecord["settings"] = {};
  for (const d of defs) {
    const v = values[d.id];
    if (d.kind === "slider") {
      const n = typeof v === "number" && Number.isFinite(v) ? v : Number(d.default);
      out[d.id] = Math.max(d.min ?? -Infinity, Math.min(d.max ?? Infinity, n));
    } else if (d.kind === "toggle") out[d.id] = typeof v === "boolean" ? v : Boolean(d.default);
    else if (d.kind === "choice") out[d.id] = d.options?.some(([k]) => k === v) ? (v as string) : (d.default as string);
    else out[d.id] = typeof v === "string" ? v : String(d.default);
  }
  return out;
}

export const Worlds = {
  key: "worlds",
  /** Every saved world, last played first. */
  list(): WorldRecord[] {
    const l = SaveData.get<WorldRecord[]>(Worlds.key, []);
    return (Array.isArray(l) ? l : []).slice().sort((a, b) => b.played - a.played);
  },
  get(id: string): WorldRecord | null {
    return Worlds.list().find((w) => w.id === id) ?? null;
  },
  /** Make a world (an empty seed gets a random one; an empty name becomes "New World", "New World (2)", …). */
  create(name: string, seed: string, settings: WorldRecord["settings"], now = Date.now()): WorldRecord {
    const list = Worlds.list();
    let n = name.trim() || "New World";
    if (list.some((w) => w.name === n)) {
      let i = 2;
      while (list.some((w) => w.name === `${n} (${i})`)) i++;
      n = `${n} (${i})`;
    }
    const id = `w${now.toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
    const w: WorldRecord = { id, name: n, seed: seed.trim() || randomSeed(), settings, created: now, played: now };
    SaveData.set(Worlds.key, [...list, w]);
    return w;
  },
  rename(id: string, name: string): void {
    const n = name.trim();
    if (!n) return;
    SaveData.set(Worlds.key, Worlds.list().map((w) => (w.id === id ? { ...w, name: n } : w)));
  },
  /** Delete a world and its save data, for good. */
  remove(id: string): void {
    SaveData.set(Worlds.key, Worlds.list().filter((w) => w.id !== id));
    SaveData.remove(worldDataKey(id));
    if (SaveData.get<WorldRecord | null>(CURRENT_WORLD, null)?.id === id) SaveData.remove(CURRENT_WORLD);
  },
  /** Mark a world as the one being played (the game scene reads it with `SaveData.get("current_world")`). */
  play(id: string, now = Date.now()): WorldRecord | null {
    const w = Worlds.get(id);
    if (!w) return null;
    const played = { ...w, played: now };
    SaveData.set(Worlds.key, Worlds.list().map((x) => (x.id === id ? played : x)));
    SaveData.set(CURRENT_WORLD, played);
    return played;
  },
};
