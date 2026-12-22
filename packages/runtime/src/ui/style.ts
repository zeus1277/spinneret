/**
 * How UI nodes look: a `style` on every UI node, and a `Theme` that styles every node of a type (or with a class) at
 * once. Underneath it's CSS, but you set friendly names: background, textColor, radius…
 */
import { Signal } from "../Signal";
import { loadJSON } from "../resources";

/** Everything a style can set. Leave a key out (or set it to undefined) to keep the node's own look. */
export type StyleValues = {
  /** Background colour (any CSS colour: "#223", "gold", "rgba(0,0,0,0.5)"). */
  background?: string;
  /** Text colour. */
  textColor?: string;
  /** Border colour (a 1 px border unless borderWidth says otherwise). */
  borderColor?: string;
  /** Border thickness in pixels. */
  borderWidth?: number;
  /** How round the corners are, in pixels. */
  radius?: number;
  /** Space inside the edges, in pixels. */
  padding?: number;
  /** Text size in pixels. */
  fontSize?: number;
  /** A font name, like "Georgia" or "monospace". */
  font?: string;
  bold?: boolean;
  /** A drop shadow: "none", "soft" or "strong". */
  shadow?: "none" | "soft" | "strong";
  /** 0 (invisible) to 1 (solid). */
  opacity?: number;
};
export const STYLE_KEYS: (keyof StyleValues)[] = ["background", "textColor", "borderColor", "borderWidth", "radius", "padding", "fontSize", "font", "bold", "shadow", "opacity"];
const SHADOWS: Record<string, string> = { none: "none", soft: "0 2px 8px #0006", strong: "0 6px 20px #000b" };

function check(key: string): keyof StyleValues {
  if (!(STYLE_KEYS as string[]).includes(key)) throw new Error(`"${key}" isn't a style. Styles: ${STYLE_KEYS.join(", ")}.`);
  return key as keyof StyleValues;
}

/** A style as CSS properties (camelCase, as element.style takes them). */
export function styleToCSS(s: StyleValues): Record<string, string> {
  const css: Record<string, string> = {};
  if (s.background !== undefined) css.background = String(s.background);
  if (s.textColor !== undefined) css.color = String(s.textColor);
  if (s.borderColor !== undefined || s.borderWidth !== undefined) css.border = `${s.borderWidth ?? 1}px solid ${s.borderColor ?? "currentColor"}`;
  if (s.radius !== undefined) css.borderRadius = `${s.radius}px`;
  if (s.padding !== undefined) css.padding = `${s.padding}px`;
  if (s.fontSize !== undefined) css.fontSize = `${s.fontSize}px`;
  if (s.font !== undefined) css.fontFamily = String(s.font);
  if (s.bold !== undefined) css.fontWeight = s.bold ? "bold" : "normal";
  if (s.shadow !== undefined) css.boxShadow = SHADOWS[s.shadow] ?? SHADOWS.soft;
  if (s.opacity !== undefined) css.opacity = String(s.opacity);
  return css;
}

/**
 * A node's own style. Set keys one at a time (`style.background = "gold"`) and the node updates; read them back the
 * same way. `toJSON()` gives the keys that are set.
 */
export class ControlStyle {
  private values: StyleValues = {};
  constructor(private onChange: () => void) {
    return new Proxy(this, {
      get: (t, k, r) => (typeof k === "string" && (STYLE_KEYS as string[]).includes(k) ? t.values[k as keyof StyleValues] : Reflect.get(t, k, r)),
      set: (t, k, v) => {
        if (typeof k !== "string") return false;
        if (k === "values" || k === "onChange") return Reflect.set(t, k, v);
        const key = check(k);
        if (v === undefined || v === null || v === "") delete t.values[key];
        else (t.values as Record<string, unknown>)[key] = v;
        t.onChange();
        return true;
      },
    });
  }
  /** Replace the whole style with these keys. */
  assign(values: StyleValues | null | undefined): void {
    const next: StyleValues = {};
    for (const [k, v] of Object.entries(values ?? {})) if (v !== undefined && v !== null && v !== "") (next as Record<string, unknown>)[check(k)] = v;
    this.values = next;
    this.onChange();
  }
  toJSON(): StyleValues {
    return { ...this.values };
  }
}
export interface ControlStyle extends StyleValues {}

export type ThemeData = Record<string, StyleValues>;
let theme: ThemeData = {};

/**
 * The game's theme: a style for every UI node of a type ("Button", "Label", "Control" for all of them) or with a
 * class (".danger"). A node's classes win over its type, and its own style wins over both.
 * Projects can name a theme file in Project Settings; it's loaded before the first scene.
 */
export const Theme = {
  /** Fires when the theme changes (UI nodes restyle themselves). */
  changed: new Signal<[]>(),
  set(data: ThemeData): void {
    const next: ThemeData = {};
    for (const [sel, s] of Object.entries(data ?? {})) {
      if (!s || typeof s !== "object" || Array.isArray(s)) throw new Error(`That isn't a theme: "${sel}" should be a style like { "background": "#223" }.`);
      next[sel] = {};
      for (const [k, v] of Object.entries(s)) (next[sel] as Record<string, unknown>)[check(k)] = v;
    }
    theme = next;
    Theme.changed.emit();
  },
  get(): ThemeData {
    return JSON.parse(JSON.stringify(theme));
  },
  clear(): void {
    theme = {};
    Theme.changed.emit();
  },
  /** Load a theme file (JSON) and use it. */
  async load(path: string): Promise<void> {
    Theme.set(await loadJSON<ThemeData>(path));
  },
  /** The theme's style for a node: its types (most general first), then its classes. */
  styleFor(types: string[], classes: string[]): StyleValues {
    const out: StyleValues = {};
    for (const t of types) Object.assign(out, theme[t]);
    for (const c of classes) Object.assign(out, theme["." + c]);
    return out;
  },
};
