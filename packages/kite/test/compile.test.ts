import { describe, it, expect, vi } from "vitest";
import { compile, toCamel } from "../src/index.ts";

/** A tiny stand-in for the engine, to run compiled scripts. */
class Signal {
  handlers: ((...a: unknown[]) => void)[] = [];
  connect(f: (...a: unknown[]) => void) {
    this.handlers.push(f);
  }
  emit(...a: unknown[]) {
    for (const h of this.handlers) h(...a);
  }
}
class Node {
  name = "node";
  children: Node[] = [];
  getNode(path: string) {
    return this.children.find((c) => c.name === path) ?? null;
  }
}
class CharacterBody2D extends Node {
  velocity = { x: 0, y: 0 };
  position = { x: 0, y: 0 };
  floor = false;
  moved = 0;
  isOnFloor() {
    return this.floor;
  }
  moveAndSlide(_d: number) {
    this.moved++;
  }
}
class Vec2 {
  constructor(public x = 0, public y = 0) {}
}
const held = new Set<string>();
const just = new Set<string>();
const Input = {
  isActionPressed: (a: string) => held.has(a),
  isActionJustPressed: (a: string) => just.has(a),
  isActionJustReleased: () => false,
  getAxis: (a: string, b: string) => (held.has(b) ? 1 : 0) - (held.has(a) ? 1 : 0),
};
const ENGINE = { Signal, Node, CharacterBody2D, Vec2, Input };
const TABLE = {
  globals: { Signal: "class", Node: "class", CharacterBody2D: "class", Vec2: "class", Input: "value" } as Record<string, "class" | "value">,
  types: {
    Node: { extends: null, members: ["name", "children", "getNode"] },
    CharacterBody2D: { extends: "Node", members: ["name", "children", "getNode", "velocity", "position", "isOnFloor", "moveAndSlide"] },
  },
};

/** Compile and load a script class against the stand-in engine. */
function load(src: string) {
  const out = compile(src, { file: "test.kite", engine: TABLE });
  if (out.errors.length) throw new Error(out.errors.map((e) => `${e.line}:${e.col} ${e.message}`).join("\n"));
  const body = out.code
    .replace(/^import \* as __e from "@engine\/runtime";$/m, "")
    .replace(/^\/\/# sourceMappingURL=.*$/m, "")
    .replace("export default class", "return class");
  return new Function("__e", body)(ENGINE) as new () => CharacterBody2D & Record<string, any>;
}
const errorsOf = (src: string) => compile(src, { file: "test.kite", engine: TABLE }).errors;

describe("names", () => {
  it("snake_case becomes camelCase; camelCase and _hooks stay", () => {
    expect(toCamel("move_and_slide")).toBe("moveAndSlide");
    expect(toCamel("is_on_floor")).toBe("isOnFloor");
    expect(toCamel("isOnFloor")).toBe("isOnFloor");
    expect(toCamel("_ready")).toBe("_ready");
    expect(toCamel("MAX_SPEED")).toBe("MAX_SPEED");
  });
});

describe("a script", () => {
  it("extends a node type, has vars, and plain-English hooks", () => {
    const Player = load(`
extends CharacterBody2D

var speed = 95
var jump_height = -265

on start:
    speed = speed + 5

every frame:
    if just_pressed("jump") and is_on_floor():
        velocity.y = jump_height
    velocity.x = axis("move_left", "move_right") * speed
    move_and_slide(delta)
`);
    const p = new Player();
    expect(p).toBeInstanceOf(CharacterBody2D);
    expect(p.speed).toBe(95);
    expect(p.jumpHeight).toBe(-265);
    p._ready();
    expect(p.speed).toBe(100);
    held.add("move_right");
    just.add("jump");
    p.floor = true;
    p._process(1 / 60);
    expect(p.velocity).toEqual({ x: 100, y: -265 });
    expect(p.moved).toBe(1);
    held.clear();
    just.clear();
  });

  it("every N seconds runs on time, and several kinds combine", () => {
    const S = load(`
extends Node
var ticks = 0
var tocks = 0
every 2 seconds:
    ticks += 1
every second:
    tocks += 1
every physics frame:
    pass
`);
    const s = new S();
    for (let i = 0; i < 300; i++) s._process(1 / 60); // 5 seconds
    expect(s.ticks).toBe(2);
    expect(s.tocks).toBe(5);
    expect(typeof s._physicsProcess).toBe("function");
  });

  it("functions, locals, if/elif/else, while, for, range, return", () => {
    const S = load(`
extends Node
def grade(score):
    if score >= 90:
        return "A"
    elif score >= 80:
        return "B"
    else:
        return "C"

def total(list):
    var sum = 0
    for n in list:
        sum += n
    return sum

def count_up(n):
    out = []
    for i in range(n):
        out.push(i)
    i = 0
    while i < 3:
        i += 1
    return [out, i]
`);
    const s = new S();
    expect([s.grade(95), s.grade(85), s.grade(10)]).toEqual(["A", "B", "C"]);
    expect(s.total([1, 2, 3])).toBe(6);
    expect(s.countUp(3)).toEqual([[0, 1, 2], 3]);
  });

  it("Python operators, f-strings, lists, dicts, ternary, in, //, **, inline functions", () => {
    const S = load(`
extends Node
def go():
    item = {name: "axe", damage: 3}
    bag = ["wood", "stone"]
    label = f"{item.name} hits for {item.damage * 2}!"
    has = "stone" in bag and not ("gold" in bag)
    size = "big" if len(bag) > 1 else "small"
    doubled = bag.map(fn(x): x + x)
    return [label, has, size, 7 // 2, 2 ** 3, doubled, bag[-1], True, None, item["name"]]
`);
    expect(new S().go()).toEqual(["axe hits for 6!", true, "big", 3, 8, ["woodwood", "stonestone"], "stone", true, null, "axe"]);
  });

  it("calling a type makes a new one; engine globals and $node paths work", () => {
    const S = load(`
extends Node
def make():
    return Vec2(1, 2)
def find():
    return $Hurtbox
`);
    const s = new S();
    expect(s.make()).toBeInstanceOf(Vec2);
    const child = new Node();
    child.name = "Hurtbox";
    s.children.push(child);
    expect(s.find()).toBe(child);
  });

  it("when <thing>.<signal> and on <own signal> connect at start; signals can be declared", () => {
    const S = load(`
extends Node
signal died
var hits = []
var dead = false
when $Button.pressed:
    hits.push("click")
when $Area.body_entered (body):
    hits.push(body)
on died:
    dead = true
`);
    const s = new S();
    const button = Object.assign(new Node(), { name: "Button", pressed: new Signal() });
    const area = Object.assign(new Node(), { name: "Area", bodyEntered: new Signal() });
    s.children.push(button, area);
    s._ready();
    button.pressed.emit();
    area.bodyEntered.emit("sheep");
    s.died.emit();
    expect(s.hits).toEqual(["click", "sheep"]);
    expect(s.dead).toBe(true);
  });

  it("passing a function by name keeps it bound to the script", () => {
    const S = load(`
extends Node
var got = 0
def bump():
    got += 1
def hand_out():
    return bump
`);
    const s = new S();
    const f = s.handOut();
    f();
    expect(s.got).toBe(1);
  });

  it("await and wait() make the function async", async () => {
    vi.useFakeTimers();
    const S = load(`
extends Node
var done = false
on start:
    await wait(0.5)
    done = true
`);
    const s = new S();
    const p = s._ready();
    expect(s.done).toBe(false);
    await vi.advanceTimersByTimeAsync(600);
    await p;
    expect(s.done).toBe(true);
    vi.useRealTimers();
  });

  it("print goes to the console", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const S = load(`
extends Node
on start:
    print("hello", 3)
`);
    new S()._ready();
    expect(log).toHaveBeenCalledWith("hello", 3);
    log.mockRestore();
  });
});

describe("friendly errors", () => {
  it("unknown names, with a suggestion in Kite spelling", () => {
    const [e] = errorsOf(`extends CharacterBody2D
every frame:
    velocty.x = 1
`);
    expect(e.line).toBe(3);
    expect(e.message).toMatch(/velocty/);
    expect(e.message).toMatch(/velocity/);
    const [f] = errorsOf(`extends CharacterBody2D
on start:
    is_on_flor()
`);
    expect(f.message).toMatch(/is_on_floor/);
  });

  it("missing colon, bad indentation, unclosed string and bracket, unknown base type", () => {
    expect(errorsOf("extends Node\non start\n    pass\n")[0]).toMatchObject({ line: 2, message: expect.stringMatching(/:/) });
    expect(errorsOf("extends Node\non start:\n    var a = 1\n  var b = 2\n")[0]).toMatchObject({ line: 4, message: expect.stringMatching(/indent/i) });
    expect(errorsOf('extends Node\non start:\n    print("hi)\n')[0]).toMatchObject({ line: 3, message: expect.stringMatching(/string/i) });
    expect(errorsOf("extends Node\non start:\n    print((1 + 2)\n")[0].message).toMatch(/\)/);
    expect(errorsOf("extends Charactr2D\n")[0].message).toMatch(/CharacterBody2D|don't know/);
  });

  it("a hook with nothing in it says what to do", () => {
    expect(errorsOf("extends Node\non start:\n")[0].message).toMatch(/pass|indent/i);
  });
});

describe("source map", () => {
  it("points generated lines back at Kite lines", () => {
    const out = compile("extends Node\n\non start:\n    print(1)\n", { file: "a.kite", engine: TABLE });
    expect(out.code).toContain("sourceMappingURL=data:application/json;base64,");
    const genLine = out.code.split("\n").findIndex((l) => l.includes("console.log(1)"));
    expect(out.lineMap[genLine]).toBe(4);
    expect(out.map.sources).toEqual(["a.kite"]);
  });
});

describe("scoping and edge cases", () => {
  it("assigning to a node property sets it; 'var' makes a local even if the name exists", () => {
    const S = load(`
extends CharacterBody2D
def go():
    velocity = Vec2(3, 4)
    var position = 5
    position += 1
    return position
`);
    const s = new S();
    expect(s.go()).toBe(6);
    expect(s.velocity).toBeInstanceOf(Vec2);
    expect(s.position).toEqual({ x: 0, y: 0 });
  });

  it("dicts loop over keys; two names loop over pairs; one-line if; comments; reserved words", () => {
    const S = load(`
extends Node
def go():
    out = []
    for k in {a: 1, b: 2}:  # keys
        out.push(k)
    for key, value in items({c: 3}):
        out.push(key + str(value))
    if len(out) > 2: out.push("big")
    new = "fine"  # 'new' is a JavaScript word, but OK in Kite
    return [out, new, 1 is not None, "x" not in out]
`);
    expect(new S().go()).toEqual([["a", "b", "c3", "big"], "fine", true, true]);
  });

  it("when inside a function connects then", () => {
    const S = load(`
extends Node
var log = []
def watch(thing):
    when thing.hit (amount):
        log.push(amount)
`);
    const s = new S();
    const thing = { hit: new Signal() };
    s.watch(thing);
    thing.hit.emit(7);
    expect(s.log).toEqual([7]);
  });

  it("'delta' outside a frame hook, and 'on start' next to def _ready, are explained", () => {
    expect(errorsOf("extends Node\non start:\n    print(delta)\n")[0].message).toMatch(/every frame/);
    expect(errorsOf("extends Node\non start:\n    pass\ndef _ready():\n    pass\n")[0].message).toMatch(/either/);
  });

  it("compiles a real script against the real engine table", () => {
    const out = compile(
      `extends CharacterBody2D
var speed = 95
every physics frame:
    velocity.x = axis("move_left", "move_right") * speed
    if just_pressed("jump") and is_on_floor():
        velocity.y = -260
    move_and_slide(delta)
    $Sprite.flip_h = velocity.x < 0
`,
      { file: "scripts/player.kite" },
    );
    expect(out.errors).toEqual([]);
    expect(out.code).toContain("export default class Player extends __e.CharacterBody2D");
    expect(out.code).toContain("this.moveAndSlide(delta)");
    expect(out.code).toContain('this.getNode("Sprite").flipH');
  });
});
