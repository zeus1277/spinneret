import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { installFakeDocument, FakeElement } from "./fakeDom";
import { Signal, Node, Control, Label, Button, Panel, ProgressBar, Viewport, serializeScene, deserializeScene } from "../src/index";

let uninstall: () => void;
beforeEach(() => {
  uninstall = installFakeDocument();
});
afterEach(() => uninstall());

const el = (c: Control) => c.element as unknown as FakeElement;

describe("Signal", () => {
  it("connect/emit/disconnect", () => {
    const s = new Signal<[number]>();
    const got: number[] = [];
    const off = s.connect((n) => got.push(n));
    s.emit(1);
    off();
    s.emit(2);
    expect(got).toEqual([1]);
  });

  it("disconnect during emit is safe", () => {
    const s = new Signal();
    const calls: string[] = [];
    const a = () => {
      calls.push("a");
      s.disconnect(b);
    };
    const b = () => calls.push("b");
    s.connect(a);
    s.connect(b);
    s.emit();
    s.emit();
    expect(calls).toEqual(["a", "b", "a"]);
  });
});

describe("UI nodes", () => {
  it("Label text/fontSize/color reach the element", () => {
    const l = new Label();
    l.text = "Score: 3";
    l.fontSize = 32;
    l.color = "#ff0000";
    expect(el(l).textContent).toBe("Score: 3");
    expect(el(l).style.fontSize).toBe("32px");
    expect(el(l).style.color).toBe("#ff0000");
  });

  it("anchor positions element (center → 50%/translate)", () => {
    const l = new Label();
    l.anchor = "center";
    l.offset = [10, -20];
    expect(el(l).style.left).toBe("calc(50% + 10px)");
    expect(el(l).style.top).toBe("calc(50% + -20px)");
    expect(el(l).style.transform).toBe("translate(-50%, -50%)");
    l.anchor = "bottom-right";
    expect(el(l).style.right).toBe("10px");
    expect(el(l).style.bottom).toBe("-20px");
    expect(el(l).style.left).toBe("");
  });

  it("size 0 means fit content, visible false hides", () => {
    const p = new Panel();
    expect(el(p).style.width).toBe("auto");
    p.size = [200, 50];
    expect(el(p).style.width).toBe("200px");
    p.visible = false;
    expect(el(p).style.display).toBe("none");
  });

  it("child Control nests inside parent element", () => {
    const panel = new Panel();
    const label = new Label();
    panel.addChild(label);
    expect(el(label).parentElement).toBe(el(panel));
    panel.removeChild(label);
    expect(el(label).parentElement).toBeNull();
  });

  it("Button click emits pressed once", () => {
    const b = new Button();
    b.text = "Start";
    let n = 0;
    b.pressed.connect(() => n++);
    el(b).click();
    expect(n).toBe(1);
    expect(el(b).textContent).toBe("Start");
  });

  it("button handler that removes the button doesn't crash", () => {
    const root = new Node();
    const b = new Button();
    root.addChild(b);
    b.pressed.connect(() => root.removeChild(b));
    b.pressed.connect(() => {});
    expect(() => el(b).click()).not.toThrow();
    expect(b.parent).toBeNull();
  });

  it("ProgressBar fill width = value/max", () => {
    const bar = new ProgressBar();
    bar.max = 200;
    bar.value = 50;
    const fill = el(bar).children[0];
    expect(fill.style.width).toBe("25%");
    bar.value = 500;
    expect(fill.style.width).toBe("100%");
  });

  it("Viewport puts top-level Controls in a UI layer over the canvas", () => {
    const host = new FakeElement("DIV");
    const canvas = new FakeElement("CANVAS");
    host.appendChild(canvas);
    const root = new Node();
    const hud = new Panel();
    const label = new Label();
    hud.addChild(label);
    root.addChild(hud);
    const vp = new Viewport(canvas as unknown as HTMLCanvasElement, root, {
      createRenderer: () => ({ render() {}, setSize() {}, dispose() {} }),
    });
    vp.render();
    const layer = host.children[1];
    expect(layer.children).toEqual([el(hud)]);
    vp.setInteractive(false);
    expect(layer.inert).toBe(true);
    root.removeChild(hud);
    vp.render();
    expect(layer.children).toEqual([]);
  });
});

describe("UI without a document", () => {
  it("Controls without document still store props and serialize", () => {
    uninstall();
    const l = new Label();
    l.text = "Hi";
    l.anchor = "top";
    expect(l.element).toBeNull();
    const back = deserializeScene(serializeScene(l)) as Label;
    expect(back.text).toBe("Hi");
    expect(back.anchor).toBe("top");
    uninstall = installFakeDocument();
  });
});
