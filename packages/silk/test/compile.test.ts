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
const released = new Set<string>();
const Input = {
  isActionPressed: (a: string) => held.has(a),
  isActionJustPressed: (a: string) => just.has(a),
  isActionJustReleased: (a: string) => released.has(a),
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
  const out = compile(src, { file: "test.silk", engine: TABLE });
  if (out.errors.length) throw new Error(out.errors.map((e) => `${e.line}:${e.col} ${e.message}`).join("\n"));
  const body = out.code
    .replace(/^import \* as __e from "@engine\/runtime";$/m, "")
    .replace(/^\/\/# sourceMappingURL=.*$/m, "")
    .replace("export default class", "return class");
  return new Function("__e", body)(ENGINE) as new () => CharacterBody2D & Record<string, any>;
}
const errorsOf = (src: string) => compile(src, { file: "test.silk", engine: TABLE }).errors;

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
  it("unknown names, with a suggestion in Silk spelling", () => {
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
  it("points generated lines back at Silk lines", () => {
    const out = compile("extends Node\n\non start:\n    print(1)\n", { file: "a.silk", engine: TABLE });
    expect(out.code).toContain("sourceMappingURL=data:application/json;base64,");
    const genLine = out.code.split("\n").findIndex((l) => l.includes("console.log(1)"));
    expect(out.lineMap[genLine]).toBe(4);
    expect(out.map.sources).toEqual(["a.silk"]);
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
    new = "fine"  # 'new' is a JavaScript word, but OK in Silk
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

  it("f-strings can hold strings inside their {…}", () => {
    const S = load(`
extends Node
var names = ["a", "b"]
def label():
    return f"got {names.join(" / ")} and {'x'} {{literal}}"
`);
    expect(new S().label()).toBe("got a / b and x {literal}");
  });

  it("a value at the top can't take the name of one of the node's own properties", () => {
    const e = errorsOf("extends CharacterBody2D\nvelocity = 5\n")[0];
    expect(e.message).toMatch(/velocity.*already.*on start/s);
    expect(e.line).toBe(2);
  });

  it("engine functions can be written in snake_case: noise_map is noiseMap", () => {
    const out = compile("extends Node\non start:\n    m = noise_map(4, 4)\n", { file: "t.silk", engine: { ...TABLE, globals: { ...TABLE.globals, noiseMap: "value" } } });
    expect(out.errors).toEqual([]);
    expect(out.code).toContain("__e.noiseMap(4, 4)");
  });

  it("on press / on release / on hold <action>: run when the player presses, lets go or holds a key", () => {
    const S = load(`
extends Node
log = []
on press jump:
    log.push("jump")
on release "fire":
    log.push("stop firing")
on hold run:
    log.push(f"run {delta}")
every frame:
    log.push("frame")
`);
    const s = new S();
    s._process(0.5);
    just.add("jump");
    held.add("run");
    released.add("fire");
    s._process(0.25);
    just.clear();
    held.clear();
    released.clear();
    expect(s.log).toEqual(["frame", "jump", "stop firing", "run 0.25", "frame"]);
  });

  it("on press needs an action name", () => {
    expect(errorsOf("extends Node\non press:\n    pass\n")[0].message).toMatch(/action/);
  });

  it("when <own signal> (no thing in front) listens to the script's own signal", () => {
    const S = load(`
extends Node
signal hit
var log = []
def listen():
    when hit (amount):
        log.push(amount)
`);
    const s = new S();
    s.listen();
    s.hit.emit(3);
    expect(s.log).toEqual([3]);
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
      { file: "scripts/player.silk" },
    );
    expect(out.errors).toEqual([]);
    expect(out.code).toContain("export default class Player extends __e.CharacterBody2D");
    expect(out.code).toContain("this.moveAndSlide(delta)");
    expect(out.code).toContain('this.getNode("Sprite").flipH');
  });
});

describe("JavaScript-flavoured extras", () => {
  it("?. reads a member only if the thing exists; isinstance checks a type; Math and JSON work", () => {
    const S = load(`
extends Node
def go(thing, other):
    return [thing?.name, other?.name, isinstance(thing, Node), isinstance(other, Node), Math.floor(2.7), JSON.stringify([1])]
`);
    const n = new Node();
    expect(new S().go(n, null)).toEqual(["node", undefined, true, false, 2, "[1]"]);
  });

  it("lenient mode (for short Help snippets) lets unknown names through", () => {
    const src = "extends Node\non start:\n    player.velocity.x = 5\n";
    expect(compile(src, { file: "a.silk", engine: TABLE }).errors).toHaveLength(1);
    expect(compile(src, { file: "a.silk", engine: TABLE, lenient: true }).errors).toEqual([]);
  });
});

describe("defaults and option dicts", () => {
  it("parameters can have defaults", () => {
    const S = load(`
extends Node
def hit(amount, times = 2):
    return amount * times
`);
    expect(new S().hit(3)).toBe(6);
    expect(new S().hit(3, 1)).toBe(3);
  });

  it("bare dict keys use the engine's spelling, quoted keys stay as written", () => {
    const S = load(`
extends Node
def go():
    return {needs_ground: True, "my_key": 1}
`);
    expect(new S().go()).toEqual({ needsGround: true, my_key: 1 });
  });

  it("calling Map/Set/Date makes a new one", () => {
    const S = load(`
extends Node
def go():
    return Set([1, 1, 2]).size
`);
    expect(new S().go()).toBe(2);
  });
});

describe("more JavaScript-style bits the Help examples need", () => {
  it("?.( calls a function only if it exists", () => {
    const S = load(`
extends Node
def go(a, b):
    a.hurt?.(2)
    b.hurt?.(2)
    return a.got
`);
    const a = { got: 0, hurt(n: number) { this.got += n; } };
    expect(new S().go(a, {})).toBe(2);
  });

  it("when works on things found with a call", () => {
    const S = load(`
extends Node
var n = 0
def watch(name):
    when get_node(name).pressed:
        n += 1
`);
    const s = new S();
    const b = Object.assign(new Node(), { name: "B", pressed: new Signal() });
    s.children.push(b);
    s.watch("B");
    b.pressed.emit();
    expect(s.n).toBe(1);
  });

  it("an inline fn can have an indented body", () => {
    const S = load(`
extends Node
var check = None
on start:
    check = fn(x):
        if x > 2:
            return "big"
        return "small"
    print("set")
`);
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const s = new S();
    s._ready();
    log.mockRestore();
    expect([s.check(5), s.check(1)]).toEqual(["big", "small"]);
  });
});

describe("Python-style list, string and dict methods work", () => {
  it("lists: append, extend, insert, remove, index, count, pop, sort, copy, clear", () => {
    const S = load(`
extends Node

def go():
    l = [3, 1]
    l.append(2)
    l.extend([10, 4])
    l.insert(0, 7)
    l.remove(10)
    i = l.index(2)
    n = l.count(1)
    last = l.pop()
    first = l.pop(0)
    l.sort()
    c = l.copy()
    c.clear()
    return [l, i, n, last, first, len(c)]
`);
    expect(new S().go()).toEqual([[1, 2, 3], 3, 1, 4, 7, 0]);
  });

  it("strings: join, lower, upper, strip, startswith, endswith, replace (all), find, split, count", () => {
    const S = load(`
extends Node

def go():
    parts = ["a", "b", "c"]
    return [", ".join(parts), "Hi".lower(), "hi".upper(), "  x ".strip(), "spool".startswith("sp"), "spool".endswith("ol"), "a-b-c".replace("-", "+"), "silk".find("l"), "a  b c".split(), "a,b".split(","), "banana".count("a")]
`);
    expect(new S().go()).toEqual(["a, b, c", "hi", "HI", "x", true, true, "a+b+c", 2, ["a", "b", "c"], ["a", "b"], 3]);
  });

  it("dicts: keys, values, items, get with a default, update, pop", () => {
    const S = load(`
extends Node

def go():
    d = {wood: 8, stick: 4}
    d.update({coal: 1})
    gone = d.pop("stick")
    return [d.keys(), d.values(), d.items(), d.get("wood"), d.get("iron", 0), gone]
`);
    expect(new S().go()).toEqual([["wood", "coal"], [8, 1], [["wood", 8], ["coal", 1]], 8, 0, 4]);
  });

  it("an object's own methods with those names still win (an Inventory's remove, the engine's get)", () => {
    const S = load(`
extends Node

def go(bag):
    bag.remove("wood", 2)
    return bag.get("wood")
`);
    const bag = { n: 5, remove(_i: string, k: number) { this.n -= k; }, get() { return this.n; } };
    expect(new S().go(bag)).toBe(3);
  });

  it("a method that doesn't exist says so clearly", () => {
    const S = load(`
extends Node

def go():
    return [1].find_me()
`);
    expect(() => new S().go()).toThrow();
    const T = load(`
extends Node

def go():
    return [1, 2].remove(5)
`);
    expect(() => new T().go()).toThrow(/isn't in the list/);
  });
});

describe("a variable named like one of the node's own properties", () => {
  it("is an error for name (it would rename the node), with the fix in the message", () => {
    const e = errorsOf(`
extends Node

every frame:
    name = "dig"
`);
    expect(e[0].message).toMatch(/"name" is this node's name/);
    expect(e[0].message).toMatch(/self\.name/);
    expect(e[0].line).toBe(5);
  });

  it("is fine when you mean it (self.name = …), as a declared local (var name = …), or as a parameter", () => {
    expect(errorsOf(`
extends Node

every frame:
    self.name = "Hero"

def show(name):
    var label = name

def other():
    var name = "x"
    name = "y"
`)).toEqual([]);
  });
});
