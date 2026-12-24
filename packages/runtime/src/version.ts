/** This Spinneret's version (set by `npm run release`). */
export const ENGINE_VERSION = "0.11.0";

/** Is version `a` older than `b`? ("0.7.0" < "0.8.0" < "0.10.0") */
export function isOlderVersion(a: string, b: string): boolean {
  const p = (v: string) => v.split(".").map((n) => parseInt(n, 10) || 0);
  const [x, y] = [p(a), p(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) < (y[i] ?? 0);
  return false;
}

/**
 * The message for a game that needs a newer Spinneret (its project.json says `"engine": "0.8.0"`), or null when this
 * one is new enough.
 */
export function engineTooOld(needed: unknown): string | null {
  if (typeof needed !== "string" || !/^\d+(\.\d+)*$/.test(needed)) return null;
  if (!isOlderVersion(ENGINE_VERSION, needed)) return null;
  return `This game needs Spinneret ${needed} or newer, and this is ${ENGINE_VERSION}. Update Spinneret (close it and open it again: it offers the update), then press Play.`;
}
