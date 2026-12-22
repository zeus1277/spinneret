/**
 * Inventory UI: a ready-made hotbar and inventory screen for any game. Point them at an Inventory node.
 *
 * - Hotbar: the first few slots along the bottom of the screen; 1–9 or the mouse wheel picks what's in your hand.
 * - InventoryScreen: E opens the whole bag; click, right-click and shift-click move stacks like Minecraft; in creative,
 *   a searchable list of every item.
 */
import { Control, Inventory, Items, Input, Signal, definePlugin, type PropDef, type Slot } from "@engine/runtime";
import { click, putBack, stepSelection, type Held, type How } from "./slots";
import { iconHTML } from "./icons";

const FONT = "system-ui, sans-serif";
const maxOf = (id: string) => Items.get(id).maxStack;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** Every open inventory screen (the hotbar ignores keys and the wheel while one is open). */
const openScreens = new Set<InventoryScreen>();

function slotHTML(s: Slot, size: number, extra = ""): string {
  const inner = s
    ? `<div style="position:absolute;inset:${Math.round(size * 0.14)}px">${iconHTML(s.item)}</div>` +
      (s.count > 1 ? `<span style="position:absolute;right:3px;bottom:1px;font:bold ${Math.round(size * 0.3)}px ${FONT};color:#fff;text-shadow:0 1px 2px #000,0 0 3px #000">${s.count}</span>` : "")
    : "";
  return `<div class="slot" ${extra} style="position:relative;width:${size}px;height:${size}px;box-sizing:border-box;border:2px solid #ffffff26;border-radius:6px;background:#0c0f16b3">${inner}</div>`;
}

export class Hotbar extends Control {
  static override readonly typeName: string = "Hotbar";
  static override props: PropDef[] = [
    ...Control.props,
    { name: "inventory", kind: "string" },
    { name: "slots", kind: "number" },
    { name: "slotSize", kind: "number" },
    { name: "useKeys", kind: "boolean" },
    { name: "useWheel", kind: "boolean" },
  ];

  /** Path to the Inventory it shows (its first `slots` slots). */
  inventory = "";
  /** How many slots (1–9). */
  private _slots = 9;
  /** Pixels per slot. */
  slotSize = 52;
  /** 1–9 pick a slot. */
  useKeys = true;
  /** The mouse wheel steps through the slots. */
  useWheel = true;
  /** Fires with the new slot number when the selection changes. */
  readonly selectedChanged = new Signal<[number]>();
  private _selected = 0;
  private bound: Inventory | null = null;
  private off: (() => void)[] = [];
  private toastTimer = 0;
  private toast = "";

  constructor() {
    super();
    this.anchor = "bottom";
    this.offset = [0, 14];
  }

  get slots(): number {
    return this._slots;
  }
  set slots(n: number) {
    this._slots = Math.max(1, Math.min(9, Math.floor(Number(n) || 9)));
    if (this._selected >= this._slots) this._selected = 0;
    this.draw();
  }
  /** The selected slot (0 = the first). */
  get selected(): number {
    return this._selected;
  }
  set selected(i: number) {
    this.select(i);
  }
  /** Select a slot (0 = the first). */
  select(i: number): void {
    const n = Math.floor(Number(i));
    if (!Number.isFinite(n) || n < 0 || n >= this._slots || n === this._selected) return;
    this._selected = n;
    const item = this.held();
    this.toast = item ? Items.get(item).name : "";
    this.toastTimer = this.toast ? 1.6 : 0;
    this.selectedChanged.emit(n);
    this.draw();
  }
  /** The id of the item in the selected slot, or "" when it's empty. */
  held(): string {
    return this.bag()?.slots[this._selected]?.item ?? "";
  }
  /** The stack in the selected slot ({ item, count } or null). */
  heldStack(): Slot {
    return this.bag()?.slots[this._selected] ?? null;
  }

  /** A key went down (KeyboardEvent.code). Used by the engine; handy in tests. */
  handleKey(code: string): void {
    if (!this.useKeys || openScreens.size) return;
    const m = /^Digit([1-9])$/.exec(code);
    if (m) this.select(Number(m[1]) - 1);
  }
  /** The wheel turned (positive = down = next slot). */
  handleWheel(dy: number): void {
    if (!this.useWheel || openScreens.size || !dy) return;
    const next = stepSelection(this._selected, Math.sign(dy), this._slots);
    if (next !== this._selected) this.select(next);
  }

  /** The Inventory this hotbar shows. */
  bag(): Inventory | null {
    const n = this.inventory ? this.getNode(this.inventory) : null;
    const inv = n instanceof Inventory ? n : null;
    if (inv !== this.bound) {
      this.bound?.changed.disconnect(this.onChange);
      inv?.changed.connect(this.onChange);
      this.bound = inv;
    }
    return inv;
  }
  private onChange = () => this.draw();

  override _engineStart(): void {
    this.bag();
    if (typeof window !== "undefined") {
      const key = (e: KeyboardEvent) => !e.repeat && this.handleKey(e.code);
      const wheel = (e: WheelEvent) => this.handleWheel(e.deltaY);
      window.addEventListener("keydown", key);
      window.addEventListener("wheel", wheel, { passive: true });
      this.off.push(() => window.removeEventListener("keydown", key), () => window.removeEventListener("wheel", wheel));
    }
    this.draw();
  }
  override _engineProcess(delta: number): void {
    if (this.toastTimer > 0) {
      this.toastTimer -= delta;
      if (this.toastTimer <= 0) this.draw();
    }
  }
  override detachTree(): void {
    for (const f of this.off.splice(0)) f();
    this.bound?.changed.disconnect(this.onChange);
    this.bound = null;
    super.detachTree();
  }

  /** Redraw (happens by itself when the inventory or selection changes). */
  draw(): void {
    const el = this.element;
    if (!el) return;
    const slots = this.bag()?.slots ?? [];
    const size = Math.max(24, this.slotSize);
    const cells = Array.from({ length: this._slots }, (_, i) => {
      const on = i === this._selected;
      return `<div style="position:relative">${slotHTML(slots[i] ?? null, size)}${on ? `<div style="position:absolute;inset:-3px;border:3px solid #ffd35a;border-radius:8px;box-shadow:0 0 8px #ffd35a88"></div>` : ""}<span style="position:absolute;left:4px;top:1px;font:10px ${FONT};color:#ffffff80">${i + 1}</span></div>`;
    }).join("");
    const toast = this.toastTimer > 0 && this.toast ? `<div style="text-align:center;font:600 15px ${FONT};color:#fff;text-shadow:0 1px 3px #000;margin-bottom:6px;opacity:${Math.min(1, this.toastTimer * 2)}">${esc(this.toast)}</div>` : `<div style="height:24px"></div>`;
    el.innerHTML = `${toast}<div style="display:flex;gap:4px;padding:5px;border-radius:10px;background:#0006">${cells}</div>`;
  }
}

export class InventoryScreen extends Control {
  static override readonly typeName: string = "InventoryScreen";
  static override props: PropDef[] = [
    ...Control.props,
    { name: "inventory", kind: "string" },
    { name: "hotbar", kind: "string" },
    { name: "toggleAction", kind: "string" },
    { name: "creative", kind: "boolean" },
    { name: "columns", kind: "number" },
  ];

  /** Path to the Inventory it shows. */
  inventory = "";
  /** Path to the Hotbar: its slots are shown as the bottom row, and the bag starts after them. */
  hotbar = "";
  /** The input action that opens and closes it (E if the action isn't in the Input Map). */
  toggleAction = "inventory";
  /** Creative mode: a list of every item to take from. */
  creative = false;
  /** Slots per row. */
  columns = 9;
  /** The stack on the mouse (picked up with a click), or null. */
  held: Held = null;
  readonly opened = new Signal<[]>();
  readonly closed = new Signal<[]>();
  /** Items thrown out of the inventory (dropped outside the panel, or that didn't fit back when closing). */
  readonly dropped = new Signal<[string, number]>();
  private _open = false;
  private hadCapture = false;
  private search = "";
  private mouse = { x: 0, y: 0 };
  private off: (() => void)[] = [];
  private wasDown = false;

  constructor() {
    super();
    this.anchor = "full";
  }

  /** Whether the screen is open. While it is, the game should ignore clicks (they're for the inventory). */
  get isOpen(): boolean {
    return this._open;
  }
  protected override shown(): boolean {
    return super.shown() && this._open;
  }

  private bag(): Inventory | null {
    const n = this.inventory ? this.getNode(this.inventory) : null;
    return n instanceof Inventory ? n : null;
  }
  private hotbarSize(): number {
    const h = this.hotbar ? this.getNode(this.hotbar) : null;
    return h instanceof Hotbar ? h.slots : 0;
  }

  open(): void {
    if (this._open) return;
    this._open = true;
    openScreens.add(this);
    this.hadCapture = Input.isMouseCaptureWanted();
    Input.captureMouse(false);
    this.applyDisplay();
    this.draw();
    this.opened.emit();
  }
  /** Close it. A stack still on the mouse goes back into the inventory; what doesn't fit is dropped. */
  close(): void {
    if (!this._open) return;
    const bag = this.bag();
    if (this.held && bag) {
      const r = putBack(bag.slots, this.held, maxOf);
      this.write(bag, r.slots);
      if (r.left) this.dropped.emit(this.held.item, r.left);
    } else if (this.held) this.dropped.emit(this.held.item, this.held.count);
    this.held = null;
    this._open = false;
    openScreens.delete(this);
    if (this.hadCapture) Input.captureMouse(true);
    this.applyDisplay();
    this.closed.emit();
  }
  toggle(): void {
    if (this._open) this.close();
    else this.open();
  }

  /** Click slot `i` of the inventory: "left", "right" or "shift" (see the Help page for what each does). */
  click(i: number, how: How): void {
    const bag = this.bag();
    if (!bag || !this._open) return;
    const r = click(bag.slots, this.held, i, how, { hotbar: this.hotbarSize(), maxOf });
    this.held = r.held;
    this.write(bag, r.slots);
    this.draw();
  }
  /** Throw away the stack on the mouse (emits `dropped`). */
  dropHeld(): void {
    if (!this.held) return;
    const h = this.held;
    this.held = null;
    this.dropped.emit(h.item, h.count);
    this.draw();
  }
  /** Creative: put a full stack of an item into the inventory. Does nothing outside creative. */
  give(item: string): void {
    if (!this.creative) return;
    this.bag()?.add(item, maxOf(item));
  }
  /** Creative: take a full stack of an item onto the mouse (what clicking it in the list does). */
  pick(item: string): void {
    if (!this.creative) return;
    this.held = { item, count: maxOf(item) };
    this.draw();
  }

  private write(bag: Inventory, slots: Slot[]): void {
    const now = bag.slots;
    slots.forEach((s, i) => {
      const o = now[i];
      if (o?.item !== s?.item || o?.count !== s?.count) bag.setSlot(i, s);
    });
  }

  override _engineStart(): void {
    if (typeof window === "undefined" || !this.element) return;
    const el = this.element;
    el.style.pointerEvents = "auto";
    const onDown = (e: MouseEvent) => {
      if (!this._open) return;
      const t = e.target as HTMLElement;
      const slot = t.closest<HTMLElement>("[data-slot]");
      const item = t.closest<HTMLElement>("[data-item]");
      if (slot) this.click(Number(slot.dataset.slot), e.shiftKey ? "shift" : e.button === 2 ? "right" : "left");
      else if (item) this.pick(item.dataset.item!);
      else if (!t.closest(".panel")) this.dropHeld();
      e.preventDefault();
      e.stopPropagation();
    };
    const onMove = (e: MouseEvent) => {
      this.mouse = { x: e.clientX, y: e.clientY };
      const h = el.querySelector<HTMLElement>(".held");
      if (h) Object.assign(h.style, { left: `${e.clientX - 22}px`, top: `${e.clientY - 22}px` });
      const tip = el.querySelector<HTMLElement>(".tip");
      const over = (e.target as HTMLElement).closest<HTMLElement>("[data-name]");
      if (tip) {
        tip.style.display = over && !this.held ? "block" : "none";
        if (over) Object.assign(tip.style, { left: `${e.clientX + 14}px`, top: `${e.clientY + 10}px` }), (tip.textContent = over.dataset.name!);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (this._open && e.code === "Escape") this.close();
    };
    const onInput = (e: Event) => {
      const t = e.target as HTMLInputElement;
      if (!t.classList.contains("search")) return;
      this.search = t.value;
      this.draw(true);
    };
    el.addEventListener("mousedown", onDown);
    el.addEventListener("contextmenu", (e) => e.preventDefault());
    el.addEventListener("input", onInput);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("keydown", onKey);
    this.off.push(
      () => el.removeEventListener("mousedown", onDown),
      () => el.removeEventListener("input", onInput),
      () => window.removeEventListener("mousemove", onMove),
      () => window.removeEventListener("keydown", onKey),
    );
  }
  override _engineProcess(): void {
    // the toggle key: the action if the game defined it, otherwise E
    const known = this.toggleAction && this.toggleAction in Input.getActions();
    const down = known ? Input.isActionPressed(this.toggleAction) : Input.isKeyPressed("KeyE");
    // (typing E in the creative search box doesn't close it)
    const typing = this._open && typeof document !== "undefined" && !!this.element && this.element.querySelector(".search") === document.activeElement;
    if (down && !this.wasDown && !typing) this.toggle();
    this.wasDown = down;
  }
  override detachTree(): void {
    for (const f of this.off.splice(0)) f();
    openScreens.delete(this);
    super.detachTree();
  }

  /** Redraw (happens by itself after each click). */
  draw(keepSearchFocus = false): void {
    const el = this.element;
    if (!el || !this._open) return;
    const slots = this.bag()?.slots ?? [];
    const hb = Math.min(this.hotbarSize(), slots.length);
    const cols = Math.max(1, Math.floor(this.columns) || 9);
    const size = 48;
    const cell = (i: number) => slotHTML(slots[i] ?? null, size, `data-slot="${i}" ${slots[i] ? `data-name="${esc(Items.get(slots[i]!.item).name)}"` : ""}`);
    const grid = (from: number, to: number) => `<div style="display:grid;grid-template-columns:repeat(${cols},${size}px);gap:4px">${Array.from({ length: Math.max(0, to - from) }, (_, k) => cell(from + k)).join("")}</div>`;
    const title = (t: string) => `<div style="font:600 13px ${FONT};color:#ffffffb0;margin:2px 0 8px;letter-spacing:.04em">${t}</div>`;
    let creative = "";
    if (this.creative) {
      const q = this.search.trim().toLowerCase();
      const items = Items.all().filter((d) => !q || d.name.toLowerCase().includes(q) || d.id.includes(q));
      creative = `<div class="panel" style="padding:14px;border-radius:12px;background:#151a24f2;border:1px solid #ffffff1f;max-height:70vh;display:flex;flex-direction:column">
        ${title("ALL ITEMS")}
        <input class="search" placeholder="Search…" value="${esc(this.search)}" style="margin-bottom:8px;padding:6px 8px;border-radius:6px;border:1px solid #ffffff30;background:#0c0f16;color:#fff;font:13px ${FONT}">
        <div style="overflow-y:auto;display:grid;grid-template-columns:repeat(6,44px);gap:4px">
          ${items.map((d) => `<div data-item="${esc(d.id)}" data-name="${esc(d.name)}" style="width:44px;height:44px;box-sizing:border-box;padding:6px;border-radius:6px;background:#0c0f16b3;border:2px solid #ffffff1a;cursor:pointer">${iconHTML(d.id)}</div>`).join("") || `<div style="grid-column:1/-1;font:13px ${FONT};color:#fff8">No items match.</div>`}
        </div>
      </div>`;
    }
    const held = this.held ? `<div class="held" style="position:fixed;pointer-events:none;left:${this.mouse.x - 22}px;top:${this.mouse.y - 22}px">${slotHTML(this.held, 44).replace("border:2px solid #ffffff26", "border:none").replace("background:#0c0f16b3", "background:none")}</div>` : "";
    el.innerHTML = `<div style="position:absolute;inset:0;background:#0008;display:flex;align-items:center;justify-content:center;gap:16px;font-family:${FONT};user-select:none">
      ${creative}
      <div class="panel" style="padding:14px;border-radius:12px;background:#151a24f2;border:1px solid #ffffff1f">
        ${title("INVENTORY")}${grid(hb, slots.length)}
        ${hb ? `<div style="height:12px"></div>${title("HOTBAR")}${grid(0, hb)}` : ""}
        <div style="margin-top:10px;font:11px ${FONT};color:#ffffff70">Click: pick up / put down · Right-click: half / one · Shift-click: move · Click outside: drop · E or Esc: close</div>
      </div>
    </div>${held}<div class="tip" style="position:fixed;display:none;pointer-events:none;padding:4px 8px;border-radius:5px;background:#000d;color:#fff;font:13px ${FONT}"></div>`;
    if (keepSearchFocus) {
      const s = el.querySelector<HTMLInputElement>(".search");
      s?.focus();
      s?.setSelectionRange(s.value.length, s.value.length);
    }
  }
}

export default definePlugin({ nodes: [Hotbar, InventoryScreen] });
