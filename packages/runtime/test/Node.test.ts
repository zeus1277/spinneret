import { describe, it, expect } from "vitest";
import { Node } from "../src/index";

function make(name: string) {
  const n = new Node();
  n.name = name;
  return n;
}

describe("Node tree", () => {
  it("addChild sets parent", () => {
    const root = make("root");
    const a = make("A");
    root.addChild(a);
    expect(a.parent).toBe(root);
    expect(root.children).toEqual([a]);
  });

  it("removeChild clears parent", () => {
    const root = make("root");
    const a = make("A");
    root.addChild(a);
    root.removeChild(a);
    expect(a.parent).toBeNull();
    expect(root.children).toEqual([]);
  });

  it('getNode("A/B") finds nested child', () => {
    const root = make("root");
    const a = make("A");
    const b = make("B");
    root.addChild(a);
    a.addChild(b);
    expect(root.getNode("A/B")).toBe(b);
    expect(root.getNode("A/Missing")).toBeNull();
  });

  it('getPath() returns "/root/A/B"', () => {
    const root = make("root");
    const a = make("A");
    const b = make("B");
    root.addChild(a);
    a.addChild(b);
    expect(b.getPath()).toBe("/root/A/B");
    expect(root.getPath()).toBe("/root");
  });

  it('duplicate sibling names become "Cube2", "Cube3"', () => {
    const root = make("root");
    const c1 = make("Cube");
    const c2 = make("Cube");
    const c3 = make("Cube");
    root.addChild(c1);
    root.addChild(c2);
    root.addChild(c3);
    expect([c1.name, c2.name, c3.name]).toEqual(["Cube", "Cube2", "Cube3"]);
  });

  it("addChild of a node with an existing parent moves it", () => {
    const root = make("root");
    const a = make("A");
    const b = make("B");
    const c = make("C");
    root.addChild(a);
    root.addChild(b);
    a.addChild(c);
    b.addChild(c);
    expect(a.children).toEqual([]);
    expect(b.children).toEqual([c]);
    expect(c.parent).toBe(b);
  });

  it("has typeName Node and an optional script path", () => {
    const n = new Node();
    expect(Node.typeName).toBe("Node");
    expect(n.script).toBeUndefined();
  });

  it('getNode supports ".." to go up a level', () => {
    const root = make("root");
    const a = make("A");
    const b = make("B");
    root.addChild(a);
    root.addChild(b);
    expect(a.getNode("../B")).toBe(b);
    expect(a.getNode("..")).toBe(root);
    expect(root.getNode("..")).toBeNull();
  });
});
