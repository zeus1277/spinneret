/**
 * After moving `from` → `to`, fix every JSON string that pointed at it (or into it, for a folder).
 * Only whole string values are changed, so "assets/hero.png.bak" or "old/assets/hero.png" stay as they are.
 */
export function rewriteRefs(text: string, from: string, to: string): string {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return text;
  }
  let changed = false;
  const fix = (v: unknown): unknown => {
    if (typeof v === "string") {
      if (v === from) {
        changed = true;
        return to;
      }
      if (v.startsWith(from + "/")) {
        changed = true;
        return to + v.slice(from.length);
      }
      return v;
    }
    if (Array.isArray(v)) return v.map(fix);
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fix(x)]));
    return v;
  };
  const out = fix(data);
  return changed ? JSON.stringify(out, null, 2) + "\n" : text;
}
