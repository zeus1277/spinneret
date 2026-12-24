/**
 * Inventory UI: a ready-made hotbar and inventory screen for any game. Point them at an Inventory node.
 *
 * - Hotbar: the first few slots along the bottom of the screen; 1–9 or the mouse wheel picks what's in your hand.
 * - InventoryScreen: E opens the whole bag; click, right-click and shift-click move stacks like Minecraft; in creative,
 *   a searchable list of every item.
 */
import { Audio, Control, Game, Inventory, ItemModels, Items, Input, Recipes, SaveData, Signal, definePlugin, type PropDef, type Slot } from "@engine/runtime";
import { click, gridCells, putBack, stepSelection, takeResult, type Held, type How } from "./slots";
import { iconHTML } from "./icons";
import { bookEntries, fillGrid, layout, type BookEntry } from "./book";
import { VOXEL_WORLD_SETTINGS, Worlds, cleanSettings, randomSeed, settingText, worldDataKey, type WorldRecord, type WorldSetting } from "./worlds";

const FONT = "system-ui, sans-serif";
const maxOf = (id: string) => Items.get(id).maxStack;
/** How much of an item fills one crafting-grid cell (its `craftUnit`, else 1). */
const unitOf = (id: string) => {
  const u = (Items.get(id) as { craftUnit?: unknown }).craftUnit;
  return typeof u === "number" && u >= 1 ? Math.floor(u) : 1;
};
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
  private modelsSeen = -1;
  override _engineProcess(delta: number): void {
    if (this.toastTimer > 0) {
      this.toastTimer -= delta;
      if (this.toastTimer <= 0) this.draw();
    }
    // item models arrived or changed: redraw the pictures
    if (ItemModels.version !== this.modelsSeen) {
      this.modelsSeen = ItemModels.version;
      this.draw();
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
    { name: "craftGrid", kind: "number" },
    { name: "recipeBook", kind: "boolean" },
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
  /** The crafting grid in the inventory, cells across (2 = 2 × 2 like Minecraft; 0 = none). A crafting table opens a 3 × 3 one with openCrafting(3). */
  craftGrid = 2;
  /** A recipe book button next to the crafting grid: every recipe, what you can make first, one click fills the grid. */
  recipeBook = true;
  private bookOpen = false;
  private bookQuery = "";
  private bookPick = "";
  /** What's in the crafting grid (row by row). It goes back into the inventory when the screen closes. */
  craft: Slot[] = [];
  /** Something was crafted: the item and how many. */
  readonly crafted = new Signal<[string, number]>();
  private gridSize = 2;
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
    this.applyDisplay(); // closed until opened: never an invisible layer over the game catching clicks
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
    this.openWith(Math.max(0, Math.floor(this.craftGrid)));
  }
  /** Open with a crafting grid `size` cells across: 3 for a crafting table (2 is the inventory's own). */
  openCrafting(size = 3): void {
    this.openWith(Math.max(0, Math.floor(size)));
  }
  private openWith(size: number): void {
    if (this._open) return;
    this.gridSize = size;
    this.craft = Array.from({ length: size * size }, () => null);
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
    // what's left in the crafting grid goes back into the inventory (what doesn't fit is dropped)
    for (const c of this.craft) {
      if (!c) continue;
      if (bag) {
        const r = putBack(bag.slots, c, maxOf);
        this.write(bag, r.slots);
        if (r.left) this.dropped.emit(c.item, r.left);
      } else this.dropped.emit(c.item, c.count);
    }
    this.craft = [];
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
  /** What the crafting grid makes now (counted in the item's own units), or null. */
  craftResult(): { item: string; count: number } | null {
    if (!this.gridSize) return null;
    const m = Recipes.matchGrid(gridCells(this.craft, unitOf), this.gridSize);
    return m ? { item: m.output.item, count: m.output.count * unitOf(m.output.item) } : null;
  }
  /** Click cell `k` of the crafting grid ("left", "right" or "shift": shift moves the stack into the inventory). */
  clickCraft(k: number, how: How): void {
    if (!this._open || k < 0 || k >= this.craft.length) return;
    if (how === "shift") {
      const bag = this.bag(), c = this.craft[k];
      if (!bag || !c) return;
      const r = putBack(bag.slots, c, maxOf);
      this.write(bag, r.slots);
      this.craft[k] = r.left ? { item: c.item, count: r.left } : null;
    } else {
      const r = click(this.craft, this.held, k, how, { hotbar: 0, maxOf });
      this.craft = r.slots;
      this.held = r.held;
    }
    this.draw();
  }
  /** Take what the grid makes: onto the mouse, or with shift as many as you can straight into the inventory. */
  takeCraft(shift = false): void {
    if (!this._open) return;
    for (let n = 0; n < (shift ? 999 : 1); n++) {
      const out = this.craftResult();
      if (!out) break;
      if (shift) {
        const bag = this.bag();
        if (!bag) break;
        const room = putBack(bag.slots, out, maxOf);
        if (room.left) break;
        const r = takeResult(this.craft, null, out, unitOf, maxOf)!;
        this.craft = r.craft;
        this.write(bag, room.slots);
      } else {
        const r = takeResult(this.craft, this.held, out, unitOf, maxOf);
        if (!r) break;
        this.craft = r.craft;
        this.held = r.held;
      }
      this.crafted.emit(out.item, out.count);
    }
    this.draw();
  }
  /** Whether the recipe book is showing (it stays open or shut between visits, like Minecraft's). */
  get recipeBookOpen(): boolean {
    return this.bookOpen;
  }
  /** Show or hide the recipe book. */
  toggleRecipeBook(): void {
    this.bookOpen = !this.bookOpen;
    this.draw();
  }
  /**
   * The recipe book's list for what you have now (filtered by `query`): what you can craft first. Each entry:
   * { id, item, count, kind ("grid" or "station"), station, size, needs, missing, fits, craftable }.
   */
  recipeList(query = ""): BookEntry[] {
    return bookEntries(Recipes.all(), this.bag()?.slots ?? [], this.craft, this._open ? this.gridSize : Math.max(0, Math.floor(this.craftGrid)), query, unitOf, (id) => Items.get(id).name);
  }
  /**
   * Lay a recipe into the open crafting grid from the inventory (what was in the grid goes back first).
   * `all`: as many as you have. False if it isn't a grid recipe, doesn't fit the grid, or you're short of something.
   */
  fillRecipe(id: string, all = false): boolean {
    this.bookPick = id;
    const r = Recipes.get(id), bag = this.bag();
    if (!this._open || !r?.grid || !bag || !this.gridSize) {
      this.draw();
      return false;
    }
    const res = fillGrid(r, bag.slots, this.craft, this.gridSize, all, unitOf, maxOf);
    if (res) {
      this.write(bag, res.slots);
      this.craft = res.craft;
    }
    this.draw();
    return !!res;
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
      const craftCell = t.closest<HTMLElement>("[data-craft]");
      const result = t.closest<HTMLElement>("[data-result]");
      const bookBtn = t.closest<HTMLElement>("[data-book]");
      const recipe = t.closest<HTMLElement>("[data-recipe]");
      if (t.closest(".book-search, .search")) return; // clicking into a search box: let it take the typing
      if (bookBtn) this.toggleRecipeBook();
      else if (recipe) this.fillRecipe(recipe.dataset.recipe!, e.shiftKey);
      else if (craftCell) this.clickCraft(Number(craftCell.dataset.craft), e.shiftKey ? "shift" : e.button === 2 ? "right" : "left");
      else if (result) this.takeCraft(e.shiftKey);
      else if (slot) this.click(Number(slot.dataset.slot), e.shiftKey ? "shift" : e.button === 2 ? "right" : "left");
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
      if (this._open && e.code === "Escape") {
        this.close();
        e.preventDefault(); // (so the pause menu doesn't open with the same key)
      }
    };
    const onInput = (e: Event) => {
      const t = e.target as HTMLInputElement;
      if (t.classList.contains("book-search")) {
        this.bookQuery = t.value;
        this.draw(".book-search");
        return;
      }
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
    const active = typeof document !== "undefined" ? document.activeElement : null;
    const typing = this._open && !!this.element && !!active && !!(active as HTMLElement).closest?.(".search, .book-search");
    if (down && !this.wasDown && !typing) this.toggle();
    this.wasDown = down;
  }
  override detachTree(): void {
    for (const f of this.off.splice(0)) f();
    openScreens.delete(this);
    super.detachTree();
  }

  private bookHTML(title: (t: string) => string): string {
    const list = this.recipeList(this.bookQuery);
    const nameOf = (id: string) => esc(Items.get(id).name);
    const place = (st: string) => esc(st.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()));
    // Amounts in blocks for materials counted in voxels (a block's worth = craftUnit), like the player thinks of them.
    const amount = (id: string, n: number) => (unitOf(id) > 1 && n % unitOf(id) === 0 ? n / unitOf(id) : n);
    const times = (e: BookEntry) => (amount(e.item, e.count) > 1 ? ` ×${amount(e.item, e.count)}` : "");
    // several recipes for the same thing (a table from each kind of planks): say what each is made from
    const made = new Map<string, number>();
    for (const e of list) made.set(e.item, (made.get(e.item) ?? 0) + 1);
    const from = (e: BookEntry) => {
      if ((made.get(e.item) ?? 0) < 2) return "";
      const main = Object.entries(e.needs).sort((a, b) => amount(b[0], b[1]) - amount(a[0], a[1]))[0];
      return main ? ` <span style="font-weight:400;color:#ffffff90">· ${nameOf(main[0])}</span>` : "";
    };
    const icon = (id: string, px: number) => `<div style="width:${px}px;height:${px}px;flex:none">${iconHTML(id)}</div>`;
    const needText = (e: BookEntry) =>
      Object.entries(e.needs)
        .map(([it, n]) => `<span style="color:${e.missing[it] ? "#ff8a80" : "#ffffffa0"}">${amount(it, n)} ${nameOf(it)}</span>`)
        .join(", ");
    const why = (e: BookEntry) => (e.kind === "station" ? `at the ${place(e.station)}` : !e.fits ? "needs a crafting table" : e.craftable ? "click to fill the grid" : "missing items");
    const rows = list
      .map((e) => {
        const on = e.id === this.bookPick;
        return `<div data-recipe="${esc(e.id)}" data-name="${nameOf(e.item)}" style="display:flex;align-items:center;gap:8px;padding:5px 6px;border-radius:6px;cursor:pointer;opacity:${e.craftable ? 1 : 0.55};background:${on ? "#ffd35a26" : e.craftable ? "#ffffff0d" : "transparent"};border:1px solid ${on ? "#ffd35a" : "transparent"}">
          ${icon(e.item, 28)}
          <div style="min-width:0"><div style="font:600 13px ${FONT};color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${nameOf(e.item)}${times(e)}${from(e)}</div>
          <div style="font:11px ${FONT};color:${e.craftable ? "#9be29b" : "#ffffff80"}">${why(e)}</div></div>
        </div>`;
      })
      .join("");
    // the chosen recipe: its shape (or what it takes at a station)
    let detail = "";
    const pick = list.find((e) => e.id === this.bookPick) ?? null;
    const r = pick ? Recipes.get(pick.id) : null;
    if (pick && r) {
      const cells = r.grid ? layout(r, 3) : null;
      const shape = cells
        ? `<div style="display:grid;grid-template-columns:repeat(3,30px);gap:3px">${cells.map((c) => `<div style="width:30px;height:30px;box-sizing:border-box;padding:3px;border-radius:4px;background:#0c0f16b3;border:1px solid #ffffff1f">${c ? iconHTML(c) : ""}</div>`).join("")}</div>`
        : "";
      detail = `<div style="display:flex;gap:10px;align-items:center;padding:8px;margin-bottom:8px;border-radius:8px;background:#0c0f1699">
        ${shape}
        <div style="font:12px ${FONT};color:#fff;min-width:0">
          <div style="display:flex;align-items:center;gap:6px;font-weight:600">${icon(pick.item, 22)}${nameOf(pick.item)}${times(pick)}</div>
          <div style="margin-top:4px;line-height:1.4">${needText(pick)}</div>
          <div style="margin-top:4px;color:#ffffff80">${pick.kind === "station" ? `Made at the ${place(pick.station)}` : !pick.fits ? "Needs a crafting table (3 × 3)" : pick.craftable ? "Shift-click: as many as you can" : "You're missing the red items"}</div>
        </div>
      </div>`;
    }
    return `<div class="panel" style="width:270px;padding:14px;border-radius:12px;background:#151a24f2;border:1px solid #ffffff1f;max-height:76vh;display:flex;flex-direction:column">
      ${title("RECIPE BOOK")}
      <input class="book-search" placeholder="Search recipes…" value="${esc(this.bookQuery)}" style="margin-bottom:8px;padding:6px 8px;border-radius:6px;border:1px solid #ffffff30;background:#0c0f16;color:#fff;font:13px ${FONT}">
      ${detail}
      <div style="overflow-y:auto;display:flex;flex-direction:column;gap:2px">${rows || `<div style="font:13px ${FONT};color:#fff8">No recipes match.</div>`}</div>
    </div>`;
  }

  /** Redraw (happens by itself after each click). */
  draw(keepSearchFocus: boolean | string = false): void {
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
    let crafting = "";
    if (this.gridSize) {
      const g = this.gridSize;
      const out = this.craftResult();
      const cellC = (k: number) => slotHTML(this.craft[k] ?? null, size, `data-craft="${k}" ${this.craft[k] ? `data-name="${esc(Items.get(this.craft[k]!.item).name)}"` : ""}`);
      const bookBtn = this.recipeBook ? `<button data-book="1" title="Recipe book" style="margin-left:10px;padding:6px 10px;border-radius:6px;border:1px solid ${this.bookOpen ? "#ffd35a" : "#ffffff30"};background:${this.bookOpen ? "#ffd35a22" : "#0c0f16"};color:#fff;font:600 12px ${FONT};cursor:pointer">📖 Recipes</button>` : "";
      crafting = `<div style="margin-bottom:14px">
        ${title(g === 3 ? "CRAFTING TABLE" : "CRAFTING")}
        <div style="display:flex;align-items:center;gap:14px">
          <div style="display:grid;grid-template-columns:repeat(${g},${size}px);gap:4px">${Array.from({ length: g * g }, (_, k) => cellC(k)).join("")}</div>
          <div style="font:700 22px ${FONT};color:#ffffff80">→</div>
          ${slotHTML(out, size + 8, `data-result="1" ${out ? `data-name="${esc(Items.get(out.item).name)}"` : ""}`)}
          ${bookBtn}
        </div>
      </div>`;
    }
    const book = this.gridSize && this.recipeBook && this.bookOpen ? this.bookHTML(title) : "";
    const held = this.held ? `<div class="held" style="position:fixed;pointer-events:none;left:${this.mouse.x - 22}px;top:${this.mouse.y - 22}px">${slotHTML(this.held, 44).replace("border:2px solid #ffffff26", "border:none").replace("background:#0c0f16b3", "background:none")}</div>` : "";
    el.innerHTML = `<div style="position:absolute;inset:0;background:#0008;display:flex;align-items:center;justify-content:center;gap:16px;font-family:${FONT};user-select:none">
      ${book}${creative}
      <div class="panel" style="padding:14px;border-radius:12px;background:#151a24f2;border:1px solid #ffffff1f">
        ${crafting}${title("INVENTORY")}${grid(hb, slots.length)}
        ${hb ? `<div style="height:12px"></div>${title("HOTBAR")}${grid(0, hb)}` : ""}
        <div style="margin-top:10px;font:11px ${FONT};color:#ffffff70">Click: pick up / put down · Right-click: half / one · Shift-click: move · Click outside: drop · E or Esc: close${this.gridSize ? " · Crafting: lay items in the grid, click the result (shift: as many as you can)" : ""}</div>
      </div>
    </div>${held}<div class="tip" style="position:fixed;display:none;pointer-events:none;padding:4px 8px;border-radius:5px;background:#000d;color:#fff;font:13px ${FONT}"></div>`;
    if (keepSearchFocus) {
      const s = el.querySelector<HTMLInputElement>(typeof keepSearchFocus === "string" ? keepSearchFocus : ".search");
      s?.focus();
      s?.setSelectionRange(s.value.length, s.value.length);
    }
  }
}

/** The settings the pause menu keeps (saved with SaveData under "settings"). */
export type GameSettings = { volume: number; sensitivity: number; viewDistance: number };
const DEFAULT_SETTINGS: GameSettings = { volume: 1, sensitivity: 1, viewDistance: 8 };

/**
 * A pause menu: Escape (or the `pause` action) pauses the game and shows Resume, Save, Settings and Quit. It also
 * opens when the browser lets go of the mouse while the game had it (pressing Escape while playing does that).
 * Settings (volume, mouse sensitivity, view distance) are saved and come back next time.
 */
export class PauseMenu extends Control {
  static override readonly typeName: string = "PauseMenu";
  static override props: PropDef[] = [...Control.props, { name: "toggleAction", kind: "string" }, { name: "title", kind: "string" }, { name: "showSave", kind: "boolean" }];
  /** The input action that opens and closes it (Escape if the action isn't in the Input Map). */
  toggleAction = "pause";
  /** The heading. */
  title = "Paused";
  /** Show the Save button (the game saves when `save` fires). */
  showSave = true;
  /** The current settings. */
  settings: GameSettings = { ...DEFAULT_SETTINGS };
  readonly opened = new Signal<[]>();
  readonly resumed = new Signal<[]>();
  /** The Save button: save the game. */
  readonly save = new Signal<[]>();
  /** The Quit button: leave the game (if nothing listens, the game's window closes). */
  readonly quit = new Signal<[]>();
  readonly settingsChanged = new Signal<[GameSettings]>();
  private _open = false;
  private page: "main" | "settings" = "main";
  private hadCapture = false;
  private note = "";
  private off: (() => void)[] = [];
  private wasDown = false;

  constructor() {
    super();
    this.anchor = "full";
    this.applyDisplay(); // closed until opened: never an invisible layer over the game catching clicks
    this.processMode = "always"; // it runs while the game is paused
  }
  get isOpen(): boolean {
    return this._open;
  }
  protected override shown(): boolean {
    return super.shown() && this._open;
  }

  open(): void {
    if (this._open) return;
    this._open = true;
    this.page = "main";
    this.note = "";
    this.hadCapture = Input.isMouseCaptureWanted() || this.hadCapture;
    Input.captureMouse(false);
    Game.paused = true;
    this.applyDisplay();
    this.draw();
    this.opened.emit();
  }
  /** Resume the game. */
  close(): void {
    if (!this._open) return;
    this._open = false;
    Game.paused = false;
    if (this.hadCapture) Input.captureMouse(true);
    this.hadCapture = false;
    this.applyDisplay();
    this.resumed.emit();
  }
  toggle(): void {
    if (this._open) this.close();
    else this.open();
  }
  /** Change settings (any of volume 0–1, sensitivity 0.2–3, viewDistance 2–16); they're applied, saved and announced. */
  setSettings(change: Partial<GameSettings>): void {
    const s = { ...this.settings, ...change };
    s.volume = Math.max(0, Math.min(1, Number(s.volume) || 0));
    s.sensitivity = Math.max(0.2, Math.min(3, Number(s.sensitivity) || 1));
    s.viewDistance = Math.max(2, Math.min(16, Math.round(Number(s.viewDistance) || 8)));
    this.settings = s;
    Audio.setBusVolume("master", s.volume);
    SaveData.set("settings", s);
    this.settingsChanged.emit({ ...s });
  }

  override _engineStart(): void {
    this.settings = { ...DEFAULT_SETTINGS, ...SaveData.get<Partial<GameSettings>>("settings", {}) };
    Audio.setBusVolume("master", this.settings.volume);
    queueMicrotask(() => this.settingsChanged.emit({ ...this.settings }));
    if (typeof window === "undefined" || !this.element) return;
    const el = this.element;
    el.style.pointerEvents = "auto";
    const onClick = (e: MouseEvent) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>("[data-do]");
      if (!b || !this._open) return;
      const what = b.dataset.do;
      if (what === "resume") this.close();
      else if (what === "save") {
        this.save.emit();
        this.note = "Saved.";
        this.draw();
      } else if (what === "settings") (this.page = "settings"), this.draw();
      else if (what === "back") (this.page = "main"), this.draw();
      else if (what === "quit") {
        if (this.quit["listeners"]?.length) this.quit.emit();
        else if (typeof window !== "undefined") window.close();
      }
    };
    const onInput = (e: Event) => {
      const t = e.target as HTMLInputElement;
      const key = t.dataset.set as keyof GameSettings | undefined;
      if (!key) return;
      this.setSettings({ [key]: Number(t.value) });
      const v = el.querySelector<HTMLElement>(`[data-value="${key}"]`);
      if (v) v.textContent = this.valueText(key);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Escape" || e.defaultPrevented || openScreens.size) return;
      if (this._open && this.page === "settings") (this.page = "main"), this.draw();
      else this.toggle();
    };
    // Pressing Escape while playing makes the browser let go of the mouse (often without telling the page about the key): pause then.
    const onLock = () => {
      if (typeof document === "undefined" || document.pointerLockElement || this._open || openScreens.size) return;
      if (!Input.isMouseCaptureWanted()) return;
      this.hadCapture = true;
      this.open();
    };
    el.addEventListener("click", onClick);
    el.addEventListener("input", onInput);
    window.addEventListener("keydown", onKey);
    document.addEventListener("pointerlockchange", onLock);
    this.off.push(
      () => el.removeEventListener("click", onClick),
      () => el.removeEventListener("input", onInput),
      () => window.removeEventListener("keydown", onKey),
      () => document.removeEventListener("pointerlockchange", onLock),
    );
  }
  override _engineProcess(): void {
    const known = this.toggleAction && this.toggleAction in Input.getActions();
    if (!known) return; // Escape is handled by the key listener
    const down = Input.isActionPressed(this.toggleAction);
    if (down && !this.wasDown && !openScreens.size) this.toggle();
    this.wasDown = down;
  }
  override detachTree(): void {
    for (const f of this.off.splice(0)) f();
    if (this._open) Game.paused = false;
    super.detachTree();
  }

  private valueText(key: keyof GameSettings): string {
    const v = this.settings[key];
    return key === "volume" ? `${Math.round(v * 100)}%` : key === "sensitivity" ? `${v.toFixed(1)}×` : `${v} chunks (${v * 8} m)`;
  }

  /** Redraw (happens by itself). */
  draw(): void {
    const el = this.element;
    if (!el || !this._open) return;
    const btn = (what: string, label: string) => `<button data-do="${what}" style="display:block;width:260px;margin:6px auto;padding:11px;border-radius:8px;border:1px solid #ffffff30;background:#2a3346;color:#fff;font:600 15px ${FONT};cursor:pointer">${label}</button>`;
    const slider = (key: keyof GameSettings, label: string, min: number, max: number, step: number) => `
      <div style="width:300px;margin:12px auto;text-align:left;font:13px ${FONT};color:#fffc">
        <div style="display:flex;justify-content:space-between"><span>${label}</span><span data-value="${key}">${this.valueText(key)}</span></div>
        <input type="range" data-set="${key}" min="${min}" max="${max}" step="${step}" value="${this.settings[key]}" style="width:100%">
      </div>`;
    const body =
      this.page === "main"
        ? `${btn("resume", "Resume")}${this.showSave ? btn("save", "Save game") : ""}${btn("settings", "Settings")}${btn("quit", "Quit")}
           <div style="height:18px;margin-top:6px;font:13px ${FONT};color:#8fd8a0">${esc(this.note)}</div>`
        : `${slider("volume", "Volume", 0, 1, 0.05)}${slider("sensitivity", "Mouse sensitivity", 0.2, 3, 0.1)}${slider("viewDistance", "View distance", 2, 16, 1)}${btn("back", "Done")}`;
    el.innerHTML = `<div style="position:absolute;inset:0;background:#000a;display:flex;align-items:center;justify-content:center;user-select:none">
      <div style="text-align:center;padding:26px 34px;border-radius:14px;background:#151a24f2;border:1px solid #ffffff1f">
        <div style="font:700 26px ${FONT};color:#fff;margin-bottom:16px">${esc(this.page === "main" ? this.title : "Settings")}</div>
        ${body}
        <div style="margin-top:8px;font:11px ${FONT};color:#ffffff70">Esc: ${this.page === "main" ? "resume" : "back"}</div>
      </div>
    </div>`;
  }
}

/**
 * A main menu like a block game's: a title screen (Singleplayer, Settings, Quit), a list of saved worlds (play,
 * create, rename, delete) and a Create World screen with a name, a seed (🎲 for a random one) and settings. Playing a
 * world marks it as `SaveData.get("current_world")` and goes to Game Scene; the game reads the world's seed and
 * settings from there and keeps its save under `"world:" + id`.
 */
export class MainMenu extends Control {
  static override readonly typeName: string = "MainMenu";
  static override props: PropDef[] = [
    ...Control.props,
    { name: "title", kind: "string" },
    { name: "subtitle", kind: "string" },
    { name: "gameScene", kind: "string" },
    { name: "worldSettings", kind: "enum", options: ["voxel", "none"] },
    { name: "importSave", kind: "string" },
    { name: "importSeed", kind: "string" },
  ];
  /** The game's name, big on the title screen. */
  title = "My Game";
  /** A line under it (or a version). */
  subtitle = "";
  /** The scene to play worlds in (empty: only the `play` signal fires). */
  gameScene = "scenes/main.scene.json";
  /** The Create World settings to offer: "voxel" (game mode, world type, structures, terrain) or "none". */
  worldSettings = "voxel";
  /**
   * A save kept under one key from before the game had a worlds list (e.g. "my_save"): the first time the menu opens
   * with no worlds, it becomes a world named after the game (seed: Import Seed), so nothing is lost.
   */
  importSave = "";
  /** The seed that old save's world was made with. */
  importSeed = "";
  /** A world was chosen to play (its record: id, name, seed, settings, created, played). */
  readonly play = new Signal<[WorldRecord]>();
  /** The Quit button (if nothing listens, the window closes). */
  readonly quit = new Signal<[]>();
  /** A world was made. */
  readonly created = new Signal<[WorldRecord]>();
  private page: "title" | "worlds" | "create" | "rename" | "delete" | "settings" = "title";
  private picked = "";
  private draft: { name: string; seed: string; values: Record<string, string | number | boolean> } = { name: "", seed: "", values: {} };
  private extra: WorldSetting[] = [];
  private renameTo = "";
  private settings: GameSettings = { ...DEFAULT_SETTINGS };
  private off: (() => void)[] = [];

  constructor() {
    super();
    this.anchor = "full";
  }

  /** Add a setting to the Create World screen (your own, beside the built-in ones). Its value is in the world's settings. */
  addSetting(s: WorldSetting): void {
    this.extra = this.extra.filter((x) => x.id !== s.id).concat([{ ...s }]);
    this.draw();
  }
  /** Every setting the Create World screen offers. */
  get worldSettingList(): WorldSetting[] {
    return [...(this.worldSettings === "voxel" ? VOXEL_WORLD_SETTINGS : []), ...this.extra];
  }
  /** The saved worlds, last played first. */
  get worlds(): WorldRecord[] {
    return Worlds.list();
  }
  /** Show a page: "title", "worlds", "create" or "settings". */
  show(page: "title" | "worlds" | "create" | "settings"): void {
    if (page === "create") this.newDraft();
    this.page = page;
    this.draw();
  }
  /** Make a world from the Create World screen's choices (or the ones given) and play it. */
  createWorld(name?: string, seed?: string, values?: Record<string, unknown>): WorldRecord {
    const w = Worlds.create(name ?? this.draft.name, seed ?? this.draft.seed, cleanSettings(this.worldSettingList, values ?? this.draft.values));
    this.created.emit(w);
    this.playWorld(w.id);
    return w;
  }
  /** Play a saved world: it becomes the current world and the game scene opens. */
  playWorld(id: string): void {
    const w = Worlds.play(id);
    if (!w) return;
    this.play.emit(w);
    if (this.gameScene) void Game.changeScene(this.gameScene);
  }

  private newDraft(): void {
    const values: Record<string, string | number | boolean> = {};
    for (const s of this.worldSettingList) values[s.id] = s.default;
    this.draft = { name: "New World", seed: "", values };
  }

  /** Bring an older single save into the worlds list (see Import Save). Returns the new world, or null. */
  importOldSave(): WorldRecord | null {
    if (!this.importSave || !SaveData.has(this.importSave) || Worlds.list().length) return null;
    const w = Worlds.create(this.title, this.importSeed || "", cleanSettings(this.worldSettingList, {}));
    SaveData.set(worldDataKey(w.id), SaveData.get(this.importSave, null));
    SaveData.remove(this.importSave);
    return w;
  }

  override _engineStart(): void {
    Input.captureMouse(false);
    this.importOldSave();
    this.settings = { ...DEFAULT_SETTINGS, ...SaveData.get<Partial<GameSettings>>("settings", {}) };
    Audio.setBusVolume("master", this.settings.volume);
    if (typeof window === "undefined" || !this.element) return;
    const el = this.element;
    el.style.pointerEvents = "auto";
    const onClick = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      const row = t.closest<HTMLElement>("[data-world]");
      if (row) {
        this.picked = row.dataset.world!;
        if (e.detail >= 2) this.playWorld(this.picked);
        else this.draw();
        return;
      }
      const ch = t.closest<HTMLElement>("[data-choice]");
      if (ch) {
        this.draft.values[ch.dataset.choice!] = ch.dataset.value!;
        this.draw();
        return;
      }
      const tg = t.closest<HTMLElement>("[data-toggle]");
      if (tg) {
        this.draft.values[tg.dataset.toggle!] = !this.draft.values[tg.dataset.toggle!];
        this.draw();
        return;
      }
      const b = t.closest<HTMLElement>("[data-do]");
      if (!b) return;
      this.act(b.dataset.do!);
    };
    const onInput = (e: Event) => {
      const t = e.target as HTMLInputElement;
      if (t.dataset.field === "name") this.draft.name = t.value;
      else if (t.dataset.field === "seed") this.draft.seed = t.value;
      else if (t.dataset.field === "rename") this.renameTo = t.value;
      else if (t.dataset.slider) {
        this.draft.values[t.dataset.slider] = Number(t.value);
        const v = el.querySelector<HTMLElement>(`[data-says="${t.dataset.slider}"]`);
        const def = this.worldSettingList.find((x) => x.id === t.dataset.slider);
        if (v && def) v.textContent = settingText(def, Number(t.value));
      } else if (t.dataset.text) this.draft.values[t.dataset.text] = t.value;
      else if (t.dataset.set) {
        const key = t.dataset.set as keyof GameSettings;
        const sNew = { ...this.settings, [key]: Number(t.value) };
        sNew.volume = Math.max(0, Math.min(1, sNew.volume));
        this.settings = sNew;
        Audio.setBusVolume("master", sNew.volume);
        SaveData.set("settings", sNew);
        const v = el.querySelector<HTMLElement>(`[data-value="${key}"]`);
        if (v) v.textContent = key === "volume" ? `${Math.round(sNew.volume * 100)}%` : key === "sensitivity" ? `${sNew.sensitivity.toFixed(1)}×` : `${sNew.viewDistance} chunks (${sNew.viewDistance * 8} m)`;
      }
    };
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.tagName === "INPUT" && (e.target as HTMLInputElement).type === "text";
      if (e.code === "Escape" && this.page !== "title") {
        e.preventDefault();
        this.page = this.page === "create" || this.page === "rename" || this.page === "delete" ? "worlds" : "title";
        this.draw();
      } else if (e.code === "Enter" && typing) {
        if (this.page === "create") this.act("create");
        else if (this.page === "rename") this.act("rename-save");
      }
    };
    el.addEventListener("click", onClick);
    el.addEventListener("input", onInput);
    window.addEventListener("keydown", onKey);
    this.off.push(
      () => el.removeEventListener("click", onClick),
      () => el.removeEventListener("input", onInput),
      () => window.removeEventListener("keydown", onKey),
    );
    this.draw();
  }
  override detachTree(): void {
    for (const f of this.off.splice(0)) f();
    super.detachTree();
  }

  private act(what: string): void {
    const sel = Worlds.get(this.picked);
    switch (what) {
      case "single":
        this.page = Worlds.list().length ? "worlds" : "create";
        if (this.page === "create") this.newDraft();
        if (!sel) this.picked = Worlds.list()[0]?.id ?? "";
        break;
      case "settings":
        this.page = "settings";
        break;
      case "back":
        this.page = this.page === "create" || this.page === "rename" || this.page === "delete" ? "worlds" : "title";
        if (this.page === "worlds" && !Worlds.list().length) this.page = "title";
        break;
      case "new":
        this.newDraft();
        this.page = "create";
        break;
      case "random":
        this.draft.seed = randomSeed();
        break;
      case "create":
        this.createWorld();
        return;
      case "play":
        if (sel) this.playWorld(sel.id);
        return;
      case "rename":
        if (!sel) return;
        this.renameTo = sel.name;
        this.page = "rename";
        break;
      case "rename-save":
        if (sel) Worlds.rename(sel.id, this.renameTo);
        this.page = "worlds";
        break;
      case "delete":
        if (sel) this.page = "delete";
        break;
      case "delete-yes":
        if (sel) Worlds.remove(sel.id);
        this.picked = Worlds.list()[0]?.id ?? "";
        this.page = Worlds.list().length ? "worlds" : "title";
        break;
      case "quit":
        if (this.quit["listeners"]?.length) this.quit.emit();
        else if (typeof window !== "undefined") window.close();
        return;
    }
    this.draw();
  }

  /** Redraw (happens by itself). */
  draw(): void {
    const el = this.element;
    if (!el) return;
    const focused = (document.activeElement as HTMLInputElement | null)?.dataset?.field;
    const btn = (what: string, label: string, o: { wide?: boolean; off?: boolean; danger?: boolean } = {}) =>
      `<button data-do="${what}" ${o.off ? "disabled" : ""} style="width:${o.wide ? 300 : 145}px;margin:5px;padding:11px;border-radius:8px;border:1px solid ${o.danger ? "#ff8a8060" : "#ffffff30"};background:${o.off ? "#1d2230" : o.danger ? "#4a2328" : "#2a3346"};color:${o.off ? "#fff6" : "#fff"};font:600 15px ${FONT};cursor:${o.off ? "default" : "pointer"}">${label}</button>`;
    // a panel whose middle scrolls when it's taller than the window, with its buttons always in view at the bottom
    const panel = (head: string, body: string, w = 560, foot = "") => `<div style="width:${w}px;max-width:94vw;max-height:90vh;display:flex;flex-direction:column;padding:22px 28px;border-radius:14px;background:#151a24ee;border:1px solid #ffffff1f;box-shadow:0 20px 60px #0008;box-sizing:border-box">
      <div style="font:700 22px ${FONT};color:#fff;margin-bottom:12px;text-align:center">${esc(head)}</div>
      <div style="overflow:auto;min-height:0;padding-right:4px">${body}</div>
      ${foot ? `<div style="display:flex;flex-wrap:wrap;justify-content:center;margin-top:12px;padding-top:10px;border-top:1px solid #ffffff14">${foot}</div>` : ""}</div>`;
    const input = (field: string, value: string, ph = "") => `<input type="text" data-field="${field}" value="${esc(value)}" placeholder="${esc(ph)}" style="flex:1;width:100%;box-sizing:border-box;padding:10px 12px;border-radius:8px;border:1px solid #ffffff30;background:#0c0f16;color:#fff;font:15px ${FONT}">`;
    const label = (t: string) => `<div style="font:600 12px ${FONT};color:#ffffff99;margin:12px 0 5px;letter-spacing:.04em">${esc(t.toUpperCase())}</div>`;
    let body = "";
    if (this.page === "title") {
      body = `<div style="text-align:center">
        <div style="font:800 64px ${FONT};color:#fff;text-shadow:0 4px 0 #0006,0 0 30px #0008;letter-spacing:.02em">${esc(this.title)}</div>
        ${this.subtitle ? `<div style="font:600 16px ${FONT};color:#ffd35a;text-shadow:0 2px 0 #0008;margin-top:4px">${esc(this.subtitle)}</div>` : ""}
        <div style="margin-top:34px;display:flex;flex-direction:column;align-items:center">${btn("single", "Singleplayer", { wide: true })}${btn("settings", "Settings", { wide: true })}${btn("quit", "Quit", { wide: true })}</div>
      </div>`;
    } else if (this.page === "worlds") {
      const list = Worlds.list();
      if (!list.some((w) => w.id === this.picked)) this.picked = list[0]?.id ?? "";
      const when = (t: number) => new Date(t).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
      const rows = list
        .map((w) => {
          const on = w.id === this.picked;
          const bits = [w.settings.mode ? settingText(VOXEL_WORLD_SETTINGS[0], w.settings.mode) : "", w.settings.type ? settingText(VOXEL_WORLD_SETTINGS[1], w.settings.type) : ""].filter(Boolean).join(" · ");
          return `<div data-world="${esc(w.id)}" style="padding:10px 12px;margin-bottom:6px;border-radius:8px;cursor:pointer;background:${on ? "#ffd35a1f" : "#ffffff0a"};border:1px solid ${on ? "#ffd35a" : "#ffffff14"}">
            <div style="font:600 15px ${FONT};color:#fff">${esc(w.name)}</div>
            <div style="font:12px ${FONT};color:#ffffff90;margin-top:2px">${esc(bits ? bits + " · " : "")}Seed ${esc(w.seed)} · played ${esc(when(w.played))}</div>
          </div>`;
        })
        .join("");
      const none = !this.picked;
      body = panel(
        "Select World",
        rows || `<div style="font:14px ${FONT};color:#fff8;text-align:center;padding:20px">No worlds yet.</div>`,
        560,
        `${btn("play", "Play", { off: none })}${btn("new", "Create New World")}${btn("rename", "Rename", { off: none })}${btn("delete", "Delete", { off: none, danger: true })}${btn("back", "Back")}`,
      );
    } else if (this.page === "create") {
      const v = this.draft.values;
      const groups = new Map<string, WorldSetting[]>();
      for (const s of this.worldSettingList) groups.set(s.group, [...(groups.get(s.group) ?? []), s]);
      const control = (s: WorldSetting) => {
        const val = v[s.id] ?? s.default;
        const hint = s.hint ? `<div style="font:12px ${FONT};color:#ffffff70;margin-top:4px">${esc(s.hint)}</div>` : "";
        if (s.kind === "choice")
          return `<div style="margin:8px 0"><div style="font:13px ${FONT};color:#fffc;margin-bottom:5px">${esc(s.label)}</div><div style="display:flex;gap:6px;flex-wrap:wrap">${(s.options ?? [])
            .map(([k, l]) => `<button data-choice="${esc(s.id)}" data-value="${esc(k)}" style="padding:7px 14px;border-radius:7px;border:1px solid ${val === k ? "#ffd35a" : "#ffffff30"};background:${val === k ? "#ffd35a26" : "#0c0f16"};color:#fff;font:600 13px ${FONT};cursor:pointer">${esc(l)}</button>`)
            .join("")}</div>${hint}</div>`;
        if (s.kind === "toggle")
          return `<div style="margin:8px 0;display:flex;align-items:center;justify-content:space-between"><span style="font:13px ${FONT};color:#fffc">${esc(s.label)}</span><button data-toggle="${esc(s.id)}" style="padding:6px 14px;border-radius:7px;border:1px solid #ffffff30;background:${val ? "#2f6b3e" : "#0c0f16"};color:#fff;font:600 13px ${FONT};cursor:pointer">${val ? "On" : "Off"}</button></div>${hint}`;
        if (s.kind === "slider")
          return `<div style="margin:8px 0"><div style="display:flex;justify-content:space-between;font:13px ${FONT};color:#fffc"><span>${esc(s.label)}</span><span data-says="${esc(s.id)}">${esc(settingText(s, val))}</span></div>
            <input type="range" data-slider="${esc(s.id)}" min="${s.min ?? 0}" max="${s.max ?? 1}" step="${s.step ?? 0.1}" value="${Number(val)}" style="width:100%">${hint}</div>`;
        return `<div style="margin:8px 0"><div style="font:13px ${FONT};color:#fffc;margin-bottom:5px">${esc(s.label)}</div><input type="text" data-text="${esc(s.id)}" value="${esc(String(val))}" style="width:100%;box-sizing:border-box;padding:8px 10px;border-radius:7px;border:1px solid #ffffff30;background:#0c0f16;color:#fff;font:14px ${FONT}">${hint}</div>`;
      };
      const sections = `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:0 24px">${[...groups].map(([g, list]) => `<div>${label(g)}${list.map(control).join("")}</div>`).join("")}</div>`;
      body = panel("Create New World", `${label("World name")}<div style="display:flex">${input("name", this.draft.name, "New World")}</div>
        ${label("Seed")}<div style="display:flex;gap:6px">${input("seed", this.draft.seed, "Leave empty for a random seed")}<button data-do="random" title="Random seed" style="padding:0 14px;border-radius:8px;border:1px solid #ffffff30;background:#2a3346;color:#fff;font:18px ${FONT};cursor:pointer">🎲</button></div>
        <div style="font:12px ${FONT};color:#ffffff70;margin-top:4px">The same seed always makes the same world. Any words or numbers work.</div>
        ${sections}`,
        680,
        `${btn("create", "Create World")}${btn("back", "Cancel")}`,
      );
    } else if (this.page === "rename") {
      body = panel("Rename World", `<div style="display:flex">${input("rename", this.renameTo)}</div>`, 440, `${btn("rename-save", "Save")}${btn("back", "Cancel")}`);
    } else if (this.page === "delete") {
      const w = Worlds.get(this.picked);
      body = panel("Delete World?", `<div style="font:15px ${FONT};color:#fff;text-align:center;line-height:1.5">'${esc(w?.name ?? "")}' will be lost forever!<br><span style="color:#ffffff90;font-size:13px">(A long time!)</span></div>`, 440, `${btn("delete-yes", "Delete", { danger: true })}${btn("back", "Cancel")}`);
    } else {
      const sl = (key: keyof GameSettings, name: string, min: number, max: number, step: number, says: string) => `<div style="margin:12px 0;font:13px ${FONT};color:#fffc">
        <div style="display:flex;justify-content:space-between"><span>${name}</span><span data-value="${key}">${says}</span></div>
        <input type="range" data-set="${key}" min="${min}" max="${max}" step="${step}" value="${this.settings[key]}" style="width:100%"></div>`;
      const st = this.settings;
      body = panel("Settings", `${sl("volume", "Volume", 0, 1, 0.05, `${Math.round(st.volume * 100)}%`)}${sl("sensitivity", "Mouse sensitivity", 0.2, 3, 0.1, `${st.sensitivity.toFixed(1)}×`)}${sl("viewDistance", "View distance", 2, 16, 1, `${st.viewDistance} chunks (${st.viewDistance * 8} m)`)}`, 420, btn("back", "Done", { wide: true }));
    }
    el.innerHTML = `<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;user-select:none;background:${this.page === "title" ? "radial-gradient(ellipse at center,#0000 30%,#0007 100%)" : "#0008"}">${body}</div>`;
    if (focused) {
      const f = el.querySelector<HTMLInputElement>(`[data-field="${focused}"]`);
      if (f) {
        f.focus();
        f.setSelectionRange(f.value.length, f.value.length);
      }
    }
  }
}

/** Something with a load progress to show (a VoxelWorld, or a node of your own with the same two members). */
type Loads = { loadProgress?: { stage: string; done: number; total: number; fraction: number }; isLoaded?: boolean };

/**
 * A loading screen like a block game's: the game's title, what's being made ("Building terrain 412 / 650"), a
 * progress bar and a tip, over everything, until the world (any node with `loadProgress` and `isLoaded`, like a
 * VoxelWorld) is ready. Then it fades away and `finished` fires. While it's up, `is_open` is true: hold the player.
 */
export class LoadingScreen extends Control {
  static override readonly typeName: string = "LoadingScreen";
  static override props: PropDef[] = [...Control.props, { name: "world", kind: "string" }, { name: "title", kind: "string" }, { name: "tips", kind: "string" }, { name: "minSeconds", kind: "number" }];
  /** The node whose loading it shows (a VoxelWorld), as a path from here. */
  world = "../World";
  /** The heading. */
  title = "Loading";
  /** Tips shown one at a time while it loads, separated by | (empty: none). */
  tips = "";
  /** It stays up at least this long (seconds), so it doesn't flash. */
  minSeconds = 0.8;
  /** The world is ready and the screen has gone. */
  readonly finished = new Signal<[]>();
  private _open = true;
  private shownFor = 0;
  private fade = 0;
  private tip = 0;
  private tipTime = 0;
  private lastHtml = "";

  constructor() {
    super();
    this.anchor = "full";
    this.processMode = "always";
  }
  /** Is it still covering the screen? */
  get isOpen(): boolean {
    return this._open;
  }
  protected override shown(): boolean {
    return super.shown() && this._open;
  }
  /** Show it again (for example while a new world is made); it goes away by itself when the world is ready. */
  open(): void {
    this._open = true;
    this.shownFor = 0;
    this.fade = 0;
    this.applyDisplay();
  }

  override _engineStart(): void {
    Input.captureMouse(false);
    this.applyDisplay();
    if (this.element) this.element.style.pointerEvents = "auto"; // nothing behind it can be clicked while loading
    this.draw();
  }
  override _engineProcess(delta: number): void {
    if (!this._open) return;
    this.shownFor += delta;
    const w = this.getNode(this.world) as unknown as Loads | null;
    const p = w?.loadProgress ?? { stage: "Loading", done: 0, total: 1, fraction: 0 };
    const ready = !!w?.isLoaded && this.shownFor >= this.minSeconds;
    const tips = this.tips.split("|").map((t) => t.trim()).filter(Boolean);
    this.tipTime += delta;
    if (tips.length && this.tipTime > 4) {
      this.tipTime = 0;
      this.tip = (this.tip + 1) % tips.length;
    }
    if (ready) {
      this.fade = Math.min(1, this.fade + delta / 0.45);
      if (this.fade >= 1) {
        this._open = false;
        this.applyDisplay();
        this.finished.emit();
        return;
      }
    }
    this.draw(p, tips[this.tip] ?? "");
  }

  /** Redraw (happens by itself). */
  draw(p = { stage: "Loading", done: 0, total: 1, fraction: 0 }, tip = ""): void {
    const el = this.element;
    if (!el || !this._open) return;
    const pct = Math.round(Math.max(0, Math.min(1, p.fraction)) * 100);
    const detail = p.stage === "Building terrain" ? `${p.done.toLocaleString()} / ${p.total.toLocaleString()} chunks` : "";
    const html = `<div style="position:absolute;inset:0;opacity:${1 - this.fade};display:flex;flex-direction:column;align-items:center;justify-content:center;user-select:none;
      background:#3a2a1c;background-image:linear-gradient(#0009,#000c),repeating-linear-gradient(45deg,#5b4128 0 6px,#4e3722 6px 12px,#634830 12px 18px);">
      <div style="font:800 46px ${FONT};color:#fff;text-shadow:0 4px 0 #0008;letter-spacing:.02em">${esc(this.title)}</div>
      <div style="margin-top:26px;font:600 17px ${FONT};color:#fff">${esc(p.stage)}${p.stage === "Ready" ? "" : "…"}</div>
      <div style="margin-top:12px;width:min(460px,80vw);height:14px;border:2px solid #000;background:#2b2b2b;box-shadow:inset 0 2px 0 #0006">
        <div style="height:100%;width:${pct}%;background:linear-gradient(#8fe07a,#4fa83c);transition:width .15s linear"></div>
      </div>
      <div style="margin-top:8px;font:13px ${FONT};color:#ffffffb0">${pct}%${detail ? " · " + esc(detail) : ""}</div>
      ${tip ? `<div style="position:absolute;bottom:42px;left:0;right:0;text-align:center;font:italic 14px ${FONT};color:#ffe08ad0">${esc(tip)}</div>` : ""}
    </div>`;
    if (html !== this.lastHtml) {
      el.innerHTML = html;
      this.lastHtml = html;
    }
  }
}

export default definePlugin({ nodes: [Hotbar, InventoryScreen, PauseMenu, MainMenu, LoadingScreen] });
