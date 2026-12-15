/** Just enough of the DOM for UI tests (no extra test packages). */
export class FakeElement extends EventTarget {
  style: Record<string, string> = {};
  dataset: Record<string, string> = {};
  children: FakeElement[] = [];
  parentElement: FakeElement | null = null;
  textContent = "";
  className = "";
  inert = false;
  tabIndex = 0;
  type = "";
  constructor(public tagName: string) {
    super();
  }
  appendChild(c: FakeElement) {
    c.remove();
    c.parentElement = this;
    this.children.push(c);
    return c;
  }
  remove() {
    if (!this.parentElement) return;
    const p = this.parentElement;
    p.children = p.children.filter((x) => x !== this);
    this.parentElement = null;
  }
  click() {
    this.dispatchEvent(new Event("click"));
  }
}

export function installFakeDocument() {
  const doc = { createElement: (tag: string) => new FakeElement(tag.toUpperCase()) };
  (globalThis as unknown as { document: unknown }).document = doc;
  return () => {
    delete (globalThis as unknown as { document?: unknown }).document;
  };
}
