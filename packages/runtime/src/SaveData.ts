export type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

let ns = "game";
let storage: StorageLike | null | undefined; // undefined = use localStorage if there is one
const memory = new Map<string, string>();

function store(): StorageLike | null {
  if (storage !== undefined) return storage;
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}
const k = (key: string) => `${ns}:${key}`;

function read(key: string): string | null {
  try {
    const v = store()?.getItem(k(key));
    if (v != null) return v;
  } catch {
    // storage blocked: fall through to memory
  }
  return memory.get(k(key)) ?? null;
}

/**
 * Save game progress that survives closing the game: `SaveData.set("best", 12)`, `SaveData.get("best", 0)`.
 * Values are stored as JSON, per game. If the browser blocks storage, values last until the game closes.
 */
export const SaveData = {
  set(key: string, value: unknown): void {
    const text = JSON.stringify(value);
    memory.set(k(key), text);
    try {
      store()?.setItem(k(key), text);
    } catch {
      // keep it in memory
    }
  },
  get<T>(key: string, fallback: T): T {
    const text = read(key);
    if (text == null) return fallback;
    try {
      return JSON.parse(text) as T;
    } catch {
      return fallback;
    }
  },
  has(key: string): boolean {
    return read(key) != null;
  },
  remove(key: string): void {
    memory.delete(k(key));
    try {
      store()?.removeItem(k(key));
    } catch {
      // nothing to do
    }
  },
  /** Forget everything this game saved. */
  clear(): void {
    const prefix = `${ns}:`;
    for (const key of [...memory.keys()]) if (key.startsWith(prefix)) memory.delete(key);
    const s = store();
    if (!s) return;
    try {
      const keys: string[] = [];
      for (let i = 0; i < s.length; i++) {
        const key = s.key(i);
        if (key?.startsWith(prefix)) keys.push(key);
      }
      for (const key of keys) s.removeItem(key);
    } catch {
      // nothing to do
    }
  },
  /** The player sets this to the project name so games don't share saves. */
  setNamespace(name: string): void {
    ns = name || "game";
  },
  /** Tests (and the desktop app later) can swap where data goes. null = back to the browser's storage. */
  setStorage(s: StorageLike | null): void {
    storage = s ?? undefined;
    memory.clear();
  },
};
