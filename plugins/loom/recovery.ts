/**
 * Unsaved work, kept in case the app closes before it's saved. It lives in the browser's own database (not in the
 * project), and is only offered back while the file on disk is still the one it was made from.
 */
export type Rescue = { base: string; text: string; at: number };

/** A short fingerprint of a file's text. */
export function fingerprint(text: string): string {
  let a = 0x811c9dc5, b = 5381;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = (Math.imul(b, 33) + c) | 0;
  }
  return `${text.length}-${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}`;
}

function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  return new Promise((resolve) => {
    // a rescue copy is a bonus: if the browser won't keep one, Loom carries on without it
    try {
      const open = indexedDB.open("loom-recovery", 1);
      open.onupgradeneeded = () => open.result.createObjectStore("models");
      open.onerror = () => resolve(undefined);
      open.onsuccess = () => {
        const db = open.result;
        try {
          const tx = db.transaction("models", mode), req = fn(tx.objectStore("models"));
          tx.oncomplete = () => (db.close(), resolve(req.result));
          tx.onerror = tx.onabort = () => (db.close(), resolve(undefined));
        } catch {
          db.close();
          resolve(undefined);
        }
      };
    } catch {
      resolve(undefined);
    }
  });
}
export const keep = (path: string, r: Rescue) => run("readwrite", (s) => s.put(r, path));
export const forget = (path: string) => run("readwrite", (s) => s.delete(path));
/** Work worth offering back for this file, or null. */
export async function find(path: string, fileText: string): Promise<Rescue | null> {
  const r = await run<Rescue | undefined>("readonly", (s) => s.get(path));
  return r && r.base === fingerprint(fileText) && r.text !== fileText ? r : null;
}
