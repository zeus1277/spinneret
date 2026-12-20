# Milestone 13 — Silk, our own scripting language (+ debugger)

Zeus wants the engine's own language: Python-simple, JavaScript underneath, readable by someone who doesn't code ("even someone that doesn't code should be able to guess what that says"), with plain-English hooks (`on start:`, `every frame:`). JavaScript/TypeScript keep working side by side. Help shows every example in both languages with a tab, remembered. A real debugger is built alongside, because Silk compiles to JS and errors/breakpoints must point at the Silk line. He left the look to me ("you know how I want it"); he'll change things later. Name: **Silk**, files `.silk`.

## The language (my calls)
```silk
extends CharacterBody2D

var speed = 95
var jump_height = -265

on start:
    print("ready!")

every frame:
    if just_pressed("jump") and is_on_floor():
        velocity.y = jump_height
    velocity.x = axis("move_left", "move_right") * speed
    move_and_slide(delta)

every 2 seconds:
    print("still here")

when $Hurtbox.body_entered (body):
    take_damage(1)

def take_damage(amount):
    health -= amount
```
- Indentation blocks, `#` comments, no semicolons or braces. `True/False/None` or `true/false/null`.
- `extends Type` first; `var` at the top = a property of the script (saved per node later). Inside functions a new name is a local.
- Names resolve in order: locals, the script's vars and functions, the node's own properties and methods (from a generated table of every node type's members), engine globals (Input, Game, Vec2…), built-ins. A name that's none of these is a compile error with "did you mean". So typos are caught before the game runs.
- `snake_case` is converted to the engine's `camelCase` (`move_and_slide` → `moveAndSlide`); camelCase also works.
- Hooks: `on start`, `every frame`, `every physics frame`, `every N seconds` / `every second`, `on <own signal words> (args)`, `when <thing>.<signal> (args)`. `$Path/To/Node` is shorthand for `get_node("Path/To/Node")`.
- Statements: if/elif/else, while, for x in list, for i in range(n), return, break, continue, pass, `await`. Expressions: Python operators (`and or not in is`, `//`, `**`, `a if c else b`), f-strings `f"Coins: {coins}"`, lists, dicts `{name: "axe", damage: 3}`, inline functions `fn(x): x * 2`, indexing and simple slices. Calling a Type (`Vec2(1, 2)`, `Sprite2D()`) makes a new one.
- Built-ins: print, pressed, just_pressed, just_released, axis, range, len, abs, min, max, floor, ceil, round, sqrt, sin, cos, atan2, random, randint, choice, str, int, float, wait(seconds).
- Compiles to an ES module (`export default class … extends …`) with an inline source map (line-accurate).

## Debugger (my calls)
A web page can't freeze JavaScript mid-function, so Silk breakpoints are *snapshot* breakpoints: when the line runs, the debugger records the local values and the game pauses at the end of that frame. Plus: a live scene tree of the running game with its properties, pause/resume/step one frame, and errors whose Silk line you click to open. TypeScript scripts get the live tree, pausing and errors; breakpoints are Silk-only for now (browser devtools still work for TS).

## Non-goals
Silk's own package manager, classes inside Silk files, static types, mods/sandboxing (later, with plugins).

## Declaring values (Zeus, voice, 2026-12-20)

- No `let`. At the top of a script, `health = 100` makes a value; it can hold anything later. `var health = 100` still works.
- `int health = 100` (also `float`, `str`, `bool`) fixes what the value holds. Putting another kind in is a compile error that names the conversion (`int(…)`, `round(…)`, `str(…)`…). A float takes ints; an int never takes a decimal; `/=` on an int asks for `//=`. A typed value with no `= …` starts at 0, "" or False.
- `const MAX = 3` can't be set again and needs its value right away.
- Checked when compiling, wherever the new value's kind is knowable (literals, typed values, conversions, arithmetic, comparisons); values only known while the game runs are let through.
- Inside functions, `x = 1` makes a local unless x is the script's or the node's; `var x` forces a new local.
