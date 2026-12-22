import { describe, it, expect, beforeEach } from "vitest";
import { Button, Label, Panel, HtmlBox, Theme, styleToCSS, Node } from "../src/index";

beforeEach(() => Theme.clear());

describe("styles on UI nodes", () => {
  it("every UI node has a style you can set key by key or all at once", () => {
    const b = new Button();
    expect(b.style.background).toBeUndefined();
    b.style.background = "gold";
    b.style.radius = 12;
    expect(b.computedStyle()).toEqual({ background: "gold", radius: 12 });
    b.style = { textColor: "#222222", bold: true };
    expect(b.style.toJSON()).toEqual({ textColor: "#222222", bold: true });
    b.style.textColor = undefined;
    expect(b.style.toJSON()).toEqual({ bold: true });
    expect(() => ((b.style as unknown as Record<string, unknown>).nonsense = 1)).toThrow(/isn't a style/);
  });

  it("turns into CSS", () => {
    expect(styleToCSS({ background: "gold", textColor: "#111", borderWidth: 2, borderColor: "red", radius: 8, padding: 6, fontSize: 20, font: "Georgia", bold: true, shadow: "soft", opacity: 0.5 })).toEqual({
      background: "gold",
      color: "#111",
      border: "2px solid red",
      borderRadius: "8px",
      padding: "6px",
      fontSize: "20px",
      fontFamily: "Georgia",
      fontWeight: "bold",
      boxShadow: "0 2px 8px #0006",
      opacity: "0.5",
    });
    expect(styleToCSS({ borderColor: "red" })).toEqual({ border: "1px solid red" });
    expect(styleToCSS({ shadow: "none", bold: false })).toEqual({ boxShadow: "none", fontWeight: "normal" });
  });

  it("a theme styles every node of a type at once; classes and the node's own style win over it", () => {
    Theme.set({ Control: { font: "Georgia" }, Button: { background: "#335", radius: 6 }, ".danger": { background: "crimson" } });
    const ok = new Button();
    const no = new Button();
    no.classes = "danger";
    const own = new Button();
    own.classes = "danger";
    own.style.background = "black";
    const label = new Label();
    expect(ok.computedStyle()).toEqual({ font: "Georgia", background: "#335", radius: 6 });
    expect(no.computedStyle()).toEqual({ font: "Georgia", background: "crimson", radius: 6 });
    expect(own.computedStyle().background).toBe("black");
    expect(label.computedStyle()).toEqual({ font: "Georgia" });
    expect(Theme.get()).toMatchObject({ Button: { radius: 6 } });
  });

  it("refuses a theme that isn't one", () => {
    expect(() => Theme.set({ Button: "blue" } as never)).toThrow(/theme/);
    expect(() => Theme.set({ Button: { size: 3 } } as never)).toThrow(/isn't a style/);
  });

  it("an HtmlBox shows your own HTML; style and classes save with the scene", () => {
    const h = new HtmlBox();
    h.html = "<b>Hi</b>";
    expect(h.html).toBe("<b>Hi</b>");
    const p = new Panel();
    p.style.radius = 4;
    p.classes = "card wide";
    expect(p.classes).toBe("card wide");
    expect(JSON.parse(JSON.stringify(p.style))).toEqual({ radius: 4 });
    void Node;
  });
});

describe("on the page", () => {
  it("styles and classes reach the element; clearing a style brings back the node's own look", async () => {
    const { installFakeDocument } = await import("./fakeDom");
    const undo = installFakeDocument();
    try {
      const b = new Button();
      const st = (b.element as unknown as { style: Record<string, string>; className: string });
      const before = st.style.background;
      expect(before).toBe("#1e2430e6");
      expect(st.className.split(" ")).toEqual(expect.arrayContaining(["sp-Button", "sp-Control"]));
      b.style.background = "gold";
      b.style.radius = 10;
      expect(st.style.background).toBe("gold");
      expect(st.style.borderRadius).toBe("10px");
      b.classes = "big danger";
      expect(st.className.split(" ")).toEqual(expect.arrayContaining(["sp-Button", "big", "danger"]));
      b.style.background = undefined;
      expect(st.style.background).toBe(before);
      Theme.set({ Button: { textColor: "yellow" } });
      expect(st.style.color).toBe("yellow");
      Theme.clear();
      expect(st.style.color).toBe("#fff");
      // a theme set before a node is made applies once it's in the scene
      Theme.set({ Button: { background: "teal" } });
      const later = new Button();
      const host = new Panel();
      host.addChild(later);
      later.attachTree();
      expect((later.element as unknown as { style: Record<string, string> }).style.background).toBe("teal");
      Theme.clear();
      const h = new HtmlBox();
      h.html = "<i>x</i>";
      expect((h.element as unknown as { innerHTML: string }).innerHTML).toBe("<i>x</i>");
    } finally {
      undo();
    }
  });
});
