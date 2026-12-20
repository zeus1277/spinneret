import { Node, type PropDef } from "../Node";
import { Signal } from "../Signal";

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
  ];

  readonly element: HTMLElement | null;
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
    if (this.element) this.element.style.fontSize = `${this._fontSize}px`;
  }
  get color(): string {
    return this._color;
  }
  set color(c: string) {
    this._color = c;
    if (this.element) this.element.style.color = c;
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
    if (this.element) this.element.style.fontSize = `${this._fontSize}px`;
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
    if (this.element) this.element.style.borderRadius = "6px";
    this.color = "#000000";
    this.opacity = 0.5;
  }
  private paint() {
    if (!this.element) return;
    const a = Math.round(Math.min(1, Math.max(0, this._opacity)) * 255)
      .toString(16)
      .padStart(2, "0");
    this.element.style.background = `${this._color}${a}`;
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
