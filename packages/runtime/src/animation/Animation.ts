/** How the value moves from one key to the next (set on the key the segment starts at). */
export type Ease = "linear" | "step" | "in" | "out" | "inOut";
export type Key = { t: number; v: unknown; ease?: Ease };
/** `path` is relative to the AnimationPlayer's parent ("." = the parent itself). */
export type Track = { path: string; prop: string; keys: Key[] };
export type AnimationData = { length: number; loop: boolean; tracks: Track[] };
export type AnimationLibrary = Record<string, AnimationData>;

const EASES: Record<Ease, (f: number) => number> = {
  linear: (f) => f,
  step: () => 0,
  in: (f) => f * f,
  out: (f) => 1 - (1 - f) * (1 - f),
  inOut: (f) => (f < 0.5 ? 2 * f * f : 1 - 2 * (1 - f) * (1 - f)),
};

const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const isColor = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);

/** Blend two values: numbers, number arrays (vectors) and "#rrggbb" colors; anything else steps. */
export function lerpValue(a: unknown, b: unknown, f: number): unknown {
  if (typeof a === "number" && typeof b === "number") return a + (b - a) * f;
  if (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x) => typeof x === "number"))
    return a.map((x, i) => x + ((b[i] as number) - x) * f);
  if (isColor(a) && isColor(b)) {
    const [ca, cb] = [hex(a), hex(b)];
    return "#" + ca.map((x, i) => Math.round(x + (cb[i] - x) * f).toString(16).padStart(2, "0")).join("");
  }
  return f >= 1 ? b : a;
}

/** The track's value at time t (keys are kept sorted by time). */
export function sampleTrack(track: Track, t: number): unknown {
  const keys = track.keys;
  if (!keys.length) return undefined;
  if (t <= keys[0].t && keys[0].t !== keys[keys.length - 1].t) return keys[0].v;
  // Last key at or before t (the later one wins when keys share a time).
  let i = -1;
  for (let k = 0; k < keys.length; k++) if (keys[k].t <= t + 1e-9) i = k;
  if (i < 0) return keys[0].v;
  if (i === keys.length - 1) return keys[i].v;
  const a = keys[i], b = keys[i + 1];
  const span = b.t - a.t;
  if (span <= 1e-9) return b.v;
  return lerpValue(a.v, b.v, EASES[a.ease ?? "linear"]((t - a.t) / span));
}
