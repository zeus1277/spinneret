import { Node, type PropDef } from "../Node";
import { Signal } from "../Signal";
import { ControlStyle, Theme, styleToCSS, type StyleValues } from "./style";

/** Every UI node alive, so a theme change can restyle them all. */
const live = new Set<WeakRef<Control>>();
Theme.changed.connect(() => {
  for (const r of [...live]) {
    const c = r.deref();
    if (c) c.refreshStyle();
    else live.delete(r);
  }
});

export type Anchor =
  | "top-left" | "top" | "top-right"
  | "left" | "center" | "right"
  | "bottom-left" | "bottom" | "bottom-right"
  | "full";

const ANCHORS: Anchor[] = ["top-left", "top", "top-right", "left", "center", "right", "bottom-left", "bottom", "bottom-right", "full"];

function makeElement(tag: string): HTMLElement | null {
  return typeof document !== "undefined" ? document.createElement(tag) : null;
}

/**
 * Base for on-screen UI (like Godot's Control). UI is drawn as real HTML on top of the 3D view.
 * `anchor` picks the screen corner/edge it sticks to; `offset` nudges it in pixels.
 */
export class Control extends Node {
  static override readonly typeName: string = "Control";
  static override props: PropDef[] = [
    { name: "anchor", kind: "enum", options: ANCHORS },
    { name: "offset", kind: "vector2" },
    { name: "size", kind: "vector2" },
    { name: "visible", kind: "boolean" },
    { name: "style", kind: "style" },
    { name: "classes", kind: "string" },
  ];

  readonly element: HTMLElement | null;
  private _style = new ControlStyle(() => this.refreshStyle());
  private _classes: string[] = [];
  /** What the element looked like before a style changed it (so clearing the style brings it back). */
  private original: Record<string, string> = {};
  private _anchor: Anchor = "top-left";
  private _offset: [number, number] = [0, 0];
  private _size: [number, number] = [0, 0];
  private _visible = true;

  constructor(tag = "div") {
    super();
    this.element = makeElement(tag);
    if (this.element) {
      this.element.style.position = "absolute";
      this.element.style.boxSizing = "border-box";
      (this.element as HTMLElement & { __node?: Node }).__node = this;
    }
    this.layout();
    if (typeof WeakRef !== "undefined") live.add(new WeakRef(this));
    this.applyClasses();
  }

  /**
   * How it looks: background, textColor, borderColor, borderWidth, radius, padding, fontSize, font, bold, shadow,
   * opacity. Set keys one by one (`style.background = "gold"`) or give a whole style. It wins over the theme.
   */
  get style(): ControlStyle {
    return this._style;
  }
  set style(s: StyleValues | ControlStyle | null) {
    this._style.assign(s instanceof ControlStyle ? s.toJSON() : s);
  }
  /** CSS classes, space-separated ("danger big"): the theme's ".danger" styles apply, and so does your own CSS. */
  get classes(): string {
    return this._classes.join(" ");
  }
  set classes(c: string) {
    this._classes = String(c ?? "").split(/\s+/).filter(Boolean);
    this.applyClasses();
    this.refreshStyle();
  }
  /** This node's type names, most general first (Control, …, Button). */
  private typeNames(): string[] {
    const out: string[] = [];
    for (let k = this.constructor as typeof Control & { typeName?: string }; k && k !== (Node as unknown); k = Object.getPrototypeOf(k)) {
      if (Object.prototype.hasOwnProperty.call(k, "typeName") && k.typeName) out.unshift(k.typeName);
    }
    return out.filter((n) => n !== "Node");
  }
  private applyClasses(): void {
    if (this.element) this.element.className = [...this.typeNames().map((n) => "sp-" + n), ...this._classes].join(" ");
  }
  /** Set part of the node's own look (kept underneath any style that covers it). */
  protected setLook(cssKey: string, value: string): void {
    if (!this.element) return;
    if (cssKey in this.original) this.original[cssKey] = value;
    else (this.element.style as unknown as Record<string, string>)[cssKey] = value;
  }
  /** The style it ends up with: the theme for its types, then for its classes, then its own. */
  computedStyle(): StyleValues {
    return { ...Theme.styleFor(this.typeNames(), this._classes), ...this._style.toJSON() };
  }
  /** Put the style on the element (happens by itself when the style, classes or theme change). */
  refreshStyle(): void {
    const el = this.element;
    if (!el) return;
    const css = styleToCSS(this.computedStyle());
    const st = el.style as unknown as Record<string, string>;
    for (const k of Object.keys(this.original)) if (!(k in css)) {
      st[k] = this.original[k];
      delete this.original[k];
    }
    for (const [k, v] of Object.entries(css)) {
      if (!(k in this.original)) this.original[k] = st[k] ?? "";
      st[k] = v;
    }
  }

  get anchor(): Anchor {
    return this._anchor;
  }
  set anchor(a: Anchor) {
    this._anchor = ANCHORS.includes(a) ? a : "top-left";
    this.layout();
  }
  get offset(): [number, number] {
    return [...this._offset];
  }
  set offset(o: [number, number]) {
    this._offset = [Number(o[0]) || 0, Number(o[1]) || 0];
    this.layout();
  }
  /** Width and height in pixels; 0 = fit the content. */
  get size(): [number, number] {
    return [...this._size];
  }
  set size(s: [number, number]) {
    this._size = [Math.max(0, Number(s[0]) || 0), Math.max(0, Number(s[1]) || 0)];
    this.layout();
  }
  get visible(): boolean {
    return this._visible;
  }
  set visible(v: boolean) {
    this._visible = !!v;
    this.applyDisplay();
  }

  /** Whether the element is shown; subclasses can add their own conditions. */
  protected shown(): boolean {
    return this._visible;
  }

  /** The CSS display used while shown ("" = the element's normal one). */
  protected displayStyle = "";

  protected applyDisplay(): void {
    if (this.element) this.element.style.display = this.shown() ? this.displayStyle : "none";
  }

  private layout() {
    const s = this.element?.style;
    if (!s) return;
    const [x, y] = this._offset;
    s.left = s.right = s.top = s.bottom = s.transform = "";
    const a = this._anchor;
    if (a === "full") {
      s.left = s.right = `${x}px`;
      s.top = s.bottom = `${y}px`;
    } else {
      const [v, h] = a === "center" ? ["center", "center"] : a.includes("-") ? a.split("-") : ["top", "bottom"].includes(a) ? [a, "center"] : ["center", a];
      if (h === "left") s.left = `${x}px`;
      else if (h === "right") s.right = `${x}px`;
      else s.left = `calc(50% + ${x}px)`;
      if (v === "top") s.top = `${y}px`;
      else if (v === "bottom") s.bottom = `${y}px`;
      else s.top = `calc(50% + ${y}px)`;
      const tx = h === "center" ? "-50%" : "0";
      const ty = v === "center" ? "-50%" : "0";
      if (tx !== "0" || ty !== "0") s.transform = `translate(${tx}, ${ty})`;
    }
    if (a !== "full") {
      s.width = this._size[0] ? `${this._size[0]}px` : "auto";
      s.height = this._size[1] ? `${this._size[1]}px` : "auto";
    }
  }

  /** Put this element inside the nearest parent Control's element (top-level ones go on the UI layer). */
  override attachTree(): void {
    if (!this.element) return super.attachTree();
    this.refreshStyle(); // the theme may have been set before this node was made
    let p = this.parent;
    while (p && !(p instanceof Control)) p = p.parent;
    if (p?.element) p.element.appendChild(this.element);
    else this.element.remove();
  }

  override detachTree(): void {
    this.element?.remove();
  }
}

/** Text on screen. */
export class Label extends Control {
  static override readonly typeName: string = "Label";
  static override props: PropDef[] = [
    ...Control.props,
    { name: "text", kind: "string" },
    { name: "fontSize", kind: "number" },
    { name: "color", kind: "color" },
  ];

  private _text = "";
  private _fontSize = 24;
  private _color = "#ffffff";

  constructor() {
    super("div");
    if (this.element) {
      this.element.style.whiteSpace = "pre";
      this.element.style.fontFamily = "system-ui, sans-serif";
      this.element.style.textShadow = "0 1px 3px #000a";
    }
    this.text = "Label";
    this.fontSize = 24;
    this.color = "#ffffff";
  }

  get text(): string {
    return this._text;
  }
  set text(t: string) {
    this._text = String(t ?? "");
    if (this.element) this.element.textContent = this._text;
  }
  get fontSize(): number {
    return this._fontSize;
  }
  set fontSize(n: number) {
    this._fontSize = Number(n) || 24;
    this.setLook("fontSize", `${this._fontSize}px`);
  }
  get color(): string {
    return this._color;
  }
  set color(c: string) {
    this._color = c;
    this.setLook("color", c);
  }
}

/** A clickable button. In a script: `this.getNode("Start").pressed.connect(() => ...)` */
export class Button extends Control {
  static override readonly typeName: string = "Button";
  static override props: PropDef[] = [...Control.props, { name: "text", kind: "string" }, { name: "fontSize", kind: "number" }];

  readonly pressed = new Signal();
  private _text = "";
  private _fontSize = 18;

  constructor() {
    super("button");
    const e = this.element;
    if (e) {
      Object.assign(e.style, {
        pointerEvents: "auto",
        padding: "8px 18px",
        borderRadius: "6px",
        border: "1px solid #ffffff40",
        background: "#1e2430e6",
        color: "#fff",
        cursor: "pointer",
        fontFamily: "system-ui, sans-serif",
      });
      // Don't keep keyboard focus, or Space/Enter for the game would press it again.
      e.tabIndex = -1;
      e.addEventListener("mousedown", (ev) => ev.preventDefault());
      e.addEventListener("click", () => this.pressed.emit());
    }
    this.text = "Button";
    this.fontSize = 18;
  }

  get text(): string {
    return this._text;
  }
  set text(t: string) {
    this._text = String(t ?? "");
    if (this.element) this.element.textContent = this._text;
  }
  get fontSize(): number {
    return this._fontSize;
  }
  set fontSize(n: number) {
    this._fontSize = Number(n) || 18;
    this.setLook("fontSize", `${this._fontSize}px`);
  }
}

/** A colored box, for backgrounds behind other UI. */
export class Panel extends Control {
  static override readonly typeName: string = "Panel";
  static override props: PropDef[] = [...Control.props, { name: "color", kind: "color" }, { name: "opacity", kind: "number" }];

  private _color = "#000000";
  private _opacity = 0.5;

  constructor() {
    super("div");
    this.setLook("borderRadius", "6px");
    this.color = "#000000";
    this.opacity = 0.5;
  }
  private paint() {
    if (!this.element) return;
    const a = Math.round(Math.min(1, Math.max(0, this._opacity)) * 255)
      .toString(16)
      .padStart(2, "0");
    this.setLook("background", `${this._color}${a}`);
  }
  get color(): string {
    return this._color;
  }
  set color(c: string) {
    this._color = c;
    this.paint();
  }
  get opacity(): number {
    return this._opacity;
  }
  set opacity(o: number) {
    this._opacity = Number(o);
    this.paint();
  }
}

/** A bar that fills up: health, loading, timers. */
export class ProgressBar extends Control {
  static override readonly typeName: string = "ProgressBar";
  static override props: PropDef[] = [
    ...Control.props,
    { name: "value", kind: "number" },
    { name: "max", kind: "number" },
    { name: "color", kind: "color" },
  ];

  private fill: HTMLElement | null;
  private _value = 0;
  private _max = 100;
  private _color = "#4caf50";

  constructor() {
    super("div");
    this.fill = makeElement("div");
    if (this.element && this.fill) {
      Object.assign(this.element.style, { background: "#0008", borderRadius: "4px", overflow: "hidden" });
      Object.assign(this.fill.style, { height: "100%" });
      this.element.appendChild(this.fill);
    }
    this.size = [200, 16];
    this.color = "#4caf50";
    this.update();
  }
  private update() {
    if (!this.fill) return;
    const pct = this._max > 0 ? Math.min(1, Math.max(0, this._value / this._max)) : 0;
    this.fill.style.width = `${Math.round(pct * 1000) / 10}%`;
  }
  get value(): number {
    return this._value;
  }
  set value(v: number) {
    this._value = Number(v) || 0;
    this.update();
  }
  get max(): number {
    return this._max;
  }
  set max(m: number) {
    this._max = Number(m) || 0;
    this.update();
  }
  get color(): string {
    return this._color;
  }
  set color(c: string) {
    this._color = c;
    if (this.fill) this.fill.style.background = c;
  }
}

/**
 * Your own HTML, for when the other UI nodes aren't enough: a table, a styled card, an embedded video. Style it
 * with `style`, a theme, or your own CSS (its classes and the `sp-HtmlBox` class).
 */
export class HtmlBox extends Control {
  static override readonly typeName: string = "HtmlBox";
  static override props: PropDef[] = [...Control.props, { name: "html", kind: "string" }, { name: "clickable", kind: "boolean" }];
  private _html = "";
  private _clickable = false;
  constructor() {
    super("div");
    this.html = "<b>Hello</b> from HTML";
  }
  /** The HTML inside it. */
  get html(): string {
    return this._html;
  }
  set html(h: string) {
    this._html = String(h ?? "");
    if (this.element) this.element.innerHTML = this._html;
  }
  /** Let the mouse click things inside it (links, buttons). Off: clicks go through to the game. */
  get clickable(): boolean {
    return this._clickable;
  }
  set clickable(c: boolean) {
    this._clickable = !!c;
    if (this.element) this.element.style.pointerEvents = this._clickable ? "auto" : "";
  }
}
