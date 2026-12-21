# Silk, Spinneret's language

<!-- keywords: silk, language, python, syntax, beginner, var, int, const, hooks, every frame, on start, when -->

Silk is the language Spinneret scripts are written in. It reads like plain English, and you don't need to have coded before. **Script → New** in the Inspector makes a Silk script (`.silk`). The small **TS** button makes a TypeScript one instead, and both kinds work side by side. Every example in Help has a **Silk** tab and a **TypeScript** tab.

```silk
extends CharacterBody2D

speed = 100

# Runs once, when the game starts.
on start:
    print("Hello from", name)

# Runs 60 times a second: move here.
every physics frame:
    velocity.x = axis("move_left", "move_right") * speed
    if just_pressed("jump") and is_on_floor():
        velocity.y = -260
    move_and_slide(delta)
```

The first line says which kind of node the script is for. After it you can have values, `def` functions, signals and **hooks**: blocks that run at a certain time. The lines inside a block are indented, like Python.

## Values

There's no keyword to learn: write a name, `=`, and a value.

```silk
extends Node

health = 100
player_name = "Zeus"
alive = True
```

A plain value can hold anything later: a number now and text later. When something should always be one kind, put the kind in front:

```silk
extends Node

int lives = 3
float speed = 2.5
str title = "Level 1"
bool paused = False
const MAX_LIVES = 5
```

- `int` holds whole numbers. A decimal or text is an error, so convert it first with `round(…)`, `floor(…)` or `int(…)`.
- `float` holds any number.
- `str` holds text. Turn a number into text with `str(…)` or an f-string like `f"Lives: {lives}"`.
- `bool` holds `True` or `False`, or a comparison like `health > 0`.
- `const` can never be changed after it's set.

The code editor underlines a mistake as you type, and tells you how to fix it.

A value at the top can't reuse one of the node's own names (like `name` or `position`). To set one of those when the game starts, write it inside `on start:`.

Inside a function or hook, `x = 1` makes a value just for that block. If `x` is already one of the script's values or one of the node's properties (like `position`), it sets that instead. Write `var x = 1` when you want a new value with the same name as one of the node's.

A few of the node's names change something you'd rarely mean to change by accident: `name`, `script`, `owner`, `parent` and `children`. For those, `name = "dig"` is an error, because it would rename the node. Use another word for your own value (`kind = "dig"`), or `var name = "dig"` the first time. When you really mean it, write `self.name = "Hero"`.

## Hooks

```silk
extends Node2D

on start:
    print("the scene started")

every frame:
    rotation_degrees += 90 * delta

every physics frame:
    pass

every 2 seconds:
    print("tick")
```

- `on start:` runs once, when the scene starts.
- `every frame:` runs every frame. `delta` is the seconds since the last one, so `speed * delta` moves at the same speed on any screen.
- `every physics frame:` runs 60 times a second. Movement and physics go here.
- `every 2 seconds:` (or `every second:`) runs on a timer.
- `on press jump:` runs when the player presses an action from the Input Map. `on release jump:` runs when they let go, and `on hold run:` runs every frame while it's held. Write the action name in quotes if it has spaces: `on press "move left":`.

```silk
extends CharacterBody2D

on press jump:
    if is_on_floor():
        velocity.y = -260

on hold run:
    velocity.x *= 1.02
```

## When something happens

Signals tell you something happened, like a button being clicked or a body entering an area. Use `when` with a node and its signal, or `on` for the script's own node:

```silk
extends Area2D

signal collected

on body entered (body):
    if body.name == "Player":
        collected.emit()
        queue_free()

on start:
    when $"../Door".opened:
        print("the door opened")
```

`$Name` finds a child node, `$"../Name"` a sibling, and `$HUD/Score` one further down.

## Functions, lists and more

```silk
extends Node

coins = []

def add_coin(value = 1):
    coins.append(value)
    return len(coins)

def total():
    sum = 0
    for c in coins:
        sum += c
    return sum

def label():
    return f"{total()} coins" if total() > 0 else "no coins"
```

- `if` / `elif` / `else`, `while`, and `for x in list:` or `for i in range(10):`.
- `and`, `or`, `not`. Use `==` to compare.
- `fn(x): x * 2` is a small function you can pass around.
- `await wait(2)` waits 2 seconds, and `await` works inside any function.
- Lists, text and dictionaries have Python's methods:
  - lists: `append`, `extend`, `insert`, `remove`, `index`, `count`, `pop`, `sort`, `copy`, `clear`;
  - text: `", ".join(names)`, `lower`, `upper`, `strip`, `startswith`, `endswith`, `replace`, `find`, `split`, `count`;
  - dictionaries: `keys`, `values`, `items`, `get(key, default)`, `update`, `pop`.

  JavaScript's (`push`, `includes`, `toUpperCase` …) work too.
- Engine names keep their capital letters (`Game`, `Input`, `Vec2`). The node's own properties and functions use snake_case: `move_and_slide`, `global_position`.

## Handy built-ins

`print`, `pressed`, `just_pressed`, `just_released`, `axis`, `range`, `len`, `abs`, `min`, `max`, `floor`, `ceil`, `round`, `sqrt`, `sin`, `cos`, `atan2`, `random`, `randint`, `choice`, `clamp`, `lerp`, `str`, `int`, `float`, `wait`, `isinstance`, `keys`, `values` and `items`.

If you type a name Silk doesn't know, the error suggests the closest one: *I don't know what "positon" is. Did you mean "position"?*. When the game runs into an error, it names the `.silk` file and the line.
