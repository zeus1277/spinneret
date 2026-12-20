import type { PropDef } from "../Node";
import { Control } from "./Control";
import { Input } from "../input/Input";

type ShowOn = "touch" | "always";
type PointerLike = Event & { pointerId?: number; clientX?: number; clientY?: number };

const SHOW_ON: PropDef = { name: "showOn", kind: "enum", options: ["touch", "always"] };

/** Hides on computers unless showOn is "always". */
abstract class TouchControl extends Control {
  private _showOn: ShowOn = "touch";
  get showOn(): ShowOn {
    return this._showOn;
  }
  set showOn(v: ShowOn) {
    this._showOn = v === "always" ? "always" : "touch";
    this.applyDisplay();
  }
  protected override shown(): boolean {
    return super.shown() && (this._showOn === "always" || Input.isTouchscreen());
  }
  override attachTree(): void {
    super.attachTree();
    this.applyDisplay();
  }
  /** Finger handling shared by both controls. Calls preventDefault so the page doesn't scroll or fake a mouse click. */
  protected listen(down: (e: PointerLike) => void, move: (e: PointerLike) => void, up: () => void): void {
    const e = this.element;
    if (!e) return;
    Object.assign(e.style, { pointerEvents: "auto", touchAction: "none", userSelect: "none", webkitUserSelect: "none" });
    let finger: number | null = null;
    e.addEventListener("pointerdown", (ev) => {
      const p = ev as PointerLike;
      ev.preventDefault();
      finger = p.pointerId ?? 0;
      (e as Partial<HTMLElement>).setPointerCapture?.(finger);
      down(p);
    });
    e.addEventListener("pointermove", (ev) => {
      const p = ev as PointerLike;
      if (finger !== null && (p.pointerId ?? 0) === finger) move(p);
    });
    const end = (ev: Event) => {
      if (finger === null || ((ev as PointerLike).pointerId ?? 0) !== finger) return;
      finger = null;
      up();
    };
    for (const t of ["pointerup", "pointercancel", "pointerleave", "lostpointercapture"]) e.addEventListener(t, end);
  }
}

/** An on-screen button for phones: holding it holds an input action ("jump" by default). */
export class TouchButton extends TouchControl {
  static override readonly typeName: string = "TouchButton";
  static override props: PropDef[] = [
    ...Control.props,
    { name: "action", kind: "string" },
    { name: "text", kind: "string" },
    SHOW_ON,
  ];

  action = "jump";
  private _text = "";
  /** True while a finger is on it. */
  isPressed = false;

  constructor() {
    super("div");
    if (this.element) {
      Object.assign(this.element.style, {
        borderRadius: "50%",
        background: "#ffffff30",
        border: "2px solid #ffffff80",
        color: "#fff",
        font: "bold 18px system-ui, sans-serif",
        alignItems: "center",
        justifyContent: "center",
      });
    }
    this.displayStyle = "flex"; // keeps the label centred
    this.applyDisplay();
    this.size = [72, 72];
    this.text = "A";
    this.listen(
      () => {
        this.isPressed = true;
        if (this.element) this.element.style.background = "#ffffff70";
        Input.pressAction(this.action);
      },
      () => {},
      () => {
        this.isPressed = false;
        if (this.element) this.element.style.background = "#ffffff30";
        Input.releaseAction(this.action);
      },
    );
  }

  get text() {
    return this._text;
  }
  set text(t: string) {
    this._text = String(t ?? "");
    if (this.element) this.element.textContent = this._text;
  }

  override detachTree(): void {
    if (this.isPressed) Input.releaseAction(this.action);
    this.isPressed = false;
    super.detachTree();
  }
}

/** An on-screen thumb stick for phones. Pushing it presses the move actions by how far it's pushed. */
export class VirtualJoystick extends TouchControl {
  static override readonly typeName: string = "VirtualJoystick";
  static override props: PropDef[] = [
    ...Control.props,
    { name: "leftAction", kind: "string" },
    { name: "rightAction", kind: "string" },
    { name: "upAction", kind: "string" },
    { name: "downAction", kind: "string" },
    { name: "deadzone", kind: "number" },
    SHOW_ON,
  ];

  leftAction = "move_left";
  rightAction = "move_right";
  upAction = "move_forward";
  downAction = "move_back";
  /** How far (0–1) it must be pushed before anything happens. */
  deadzone = 0.2;
  /** Where the stick is pushed: x and y from -1 to 1 (y down). */
  vector = { x: 0, y: 0 };
  private knob: HTMLElement | null = null;

  constructor() {
    super("div");
    const e = this.element;
    if (e) {
      Object.assign(e.style, { borderRadius: "50%", background: "#ffffff20", border: "2px solid #ffffff60" });
      this.knob = document.createElement("div");
      Object.assign(this.knob.style, {
        position: "absolute", left: "50%", top: "50%", width: "44%", height: "44%", marginLeft: "-22%", marginTop: "-22%",
        borderRadius: "50%", background: "#ffffff80", pointerEvents: "none",
      });
      e.appendChild(this.knob);
    }
    this.size = [120, 120];
    const update = (p: PointerLike) => {
      const r = (this.element as Partial<HTMLElement> | null)?.getBoundingClientRect?.();
      if (!r || !r.width) return;
      const radius = r.width / 2;
      let x = ((p.clientX ?? 0) - (r.left + radius)) / radius;
      let y = ((p.clientY ?? 0) - (r.top + r.height / 2)) / radius;
      const len = Math.hypot(x, y);
      if (len > 1) {
        x /= len;
        y /= len;
      }
      if (this.knob) this.knob.style.transform = `translate(${x * radius * 0.6}px, ${y * radius * 0.6}px)`;
      if (Math.hypot(x, y) < this.deadzone) x = y = 0;
      this.setVector(x, y);
    };
    this.listen(update, update, () => {
      if (this.knob) this.knob.style.transform = "";
      this.setVector(0, 0);
    });
  }

  private setVector(x: number, y: number) {
    this.vector = { x, y };
    Input.pressAction(this.rightAction, Math.max(0, x));
    Input.pressAction(this.leftAction, Math.max(0, -x));
    Input.pressAction(this.downAction, Math.max(0, y));
    Input.pressAction(this.upAction, Math.max(0, -y));
  }

  override detachTree(): void {
    if (this.vector.x || this.vector.y) this.setVector(0, 0);
    super.detachTree();
  }
}
