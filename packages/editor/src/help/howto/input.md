# Controls

## How do I add a new control, like "shoot"?
<!-- keywords: input map, new action, add key, bind key -->
Open **⚙ Project → Input Map**, type `shoot`, press **＋ Add action**, then **＋ Add input** and press the key, mouse button or gamepad button. In scripts: `Input.isActionJustPressed("shoot")`.

## How do I check if a key is held down?
<!-- keywords: key held, pressed, holding -->
`Input.isActionPressed("run")` is true while it's held. `Input.isActionJustPressed("jump")` is true only on the frame it went down, and `Input.isActionJustReleased` on the frame it came up.

## How do I support a gamepad?
<!-- keywords: controller, xbox, playstation, joystick, joypad -->
Add gamepad buttons and sticks to your actions in the Input Map (e.g. `Gamepad:A` for jump, `Gamepad:LeftStickLeft` for move_left). `Input.getAxis` gives analog values from sticks automatically.

## How do I read a specific key without an action?
<!-- keywords: keycode, raw key -->
`Input.isKeyPressed("KeyR")`. Key names follow the browser's codes: `KeyA`, `Digit1`, `Space`, `ArrowUp`, `ShiftLeft`, `Escape`. Actions are better, because players can use a gamepad too.

## How do I use the mouse?
<!-- keywords: mouse position, click, cursor, mouse button, mouse world -->
Add `Mouse:Left` to an action (e.g. `shoot`) to react to clicks. `this.getGlobalMousePosition()` (on any 2D node) or `Input.mouseWorldPosition` tells you where the mouse is **in the world**, with the camera, zoom and screen scaling taken into account. `Input.mousePosition` is the raw position on the page.

## How do I make something face or aim at the mouse?
<!-- keywords: look at mouse, aim, rotate toward cursor, twin stick aim, turret -->
```ts
_process() {
  const m = this.getGlobalMousePosition();
  const p = this.globalPosition;
  this.rotation = Math.atan2(m.y - p.y, m.x - p.x); // radians; 0 = facing right
}
```

## How do I click on a sprite or object in the world?
<!-- keywords: click sprite, select unit, mouse over, hover, point and click -->
```ts
_process() {
  if (!Input.isActionJustPressed("click")) return; // an action with Mouse:Left
  const m = this.getGlobalMousePosition();
  const sprite = this.getNode<Sprite2D>("Sprite")!;
  if (sprite.containsPoint(m.x, m.y)) console.log("clicked", this.name);
}
```

For physics bodies, `Physics2D.pointQuery(this.getGlobalMousePosition())` lists everything solid under the mouse.

## How do I let players change the controls?
<!-- keywords: rebind, remap keys, custom controls, controls menu, key bindings, settings -->
Make a menu with a **Button** for each action. When one is pressed, wait for the new key:

```ts
import { Panel, Button, Input } from "@engine/runtime";

export default class ControlsMenu extends Panel {
  actions = ["jump", "move_left", "move_right"];

  _ready() {
    Input.loadBindings(); // the player's saved choices, if any
    for (const action of this.actions) {
      const button = this.getNode<Button>(action)!;
      const show = () => {
        button.text = `${action}: ${Input.getBindings(action).map((b) => Input.bindingLabel(b)).join(" / ")}`;
      };
      show();
      button.pressed.connect(async () => {
        button.text = `${action}: press a key…`;
        const key = await Input.captureNextInput(); // Escape = cancel
        if (key) {
          Input.setBindings(action, [key]);
          Input.saveBindings();
        }
        show();
      });
    }
  }
}
```

Call `Input.loadBindings()` once at startup (e.g. in an autoload) so saved controls apply everywhere.

## How do I make my game work on phones and tablets?
<!-- keywords: mobile, phone, tablet, touch, touchscreen, on-screen controls, virtual joystick, ios, android -->
Add on-screen controls to the scene. They press the same actions as the keyboard, so your scripts stay the same:

1. Add a **VirtualJoystick** to the scene's top node (not inside a small Panel: a control's **Anchor** is a corner of its parent). **Anchor** `bottom-left`, **Offset** `[20, 20]` (20 px in from each edge).
2. Add a **TouchButton** the same way, **Anchor** `bottom-right`, **Offset** `[24, 28]`, **Action** `jump`, **Text** `▲`.
3. Leave **Show On** at `touch`: they only appear on touch screens (and in the editor, so you can place them).

Taps on the game also count as the left mouse button. Pinch-zoom and page scrolling are switched off on the game page.

## How do I add my own on-screen button, like "shoot"?
<!-- keywords: touch button, fire button, mobile button, custom touch control -->
Add a **TouchButton** and set **Action** to `shoot`. Anything that checks `Input.isActionPressed("shoot")` now works with it. From code you can press actions yourself:

```ts
import { Input } from "@engine/runtime";

Input.pressAction("shoot");
Input.releaseAction("shoot");
if (Input.isTouchscreen()) console.log("playing on a phone");
```

## How do I make a key do something, without writing the check myself?
<!-- keywords: key does something, bind key to function, controller mapping, on press, keybind, map key, jump on space -->
1. Open **⚙ Project → Input Map**. Add an action (say `jump`), press **＋ Add input** and press Space.
2. Under the action, press **＋ Do something**. Choose **press**, **release** or **hold**, the script, and the function to call (pick one of its functions, or type a new name).
3. Press **Add**. The script opens on the new lines:

```silk
extends CharacterBody2D

on press jump:
    jump()

def jump():
    velocity.y = -260
```

If the function was new, an empty `def jump():` is added too, ready to fill in. Under each action, the Input Map lists every script line that uses it; click one to go there. If you give a key to two actions, it warns you. Both actions happen when the key is pressed.

## How do I let players change the keys?
<!-- keywords: rebind, remap, change controls, key settings, options menu, controls menu -->
In **Project → Input Map**, press **Advanced: controls in code**. That makes `scripts/controls.silk`, which runs for the whole game, with `rebind(action)` ("press a key…") and `label_for(action)` ready to use from a settings menu: `Controls.rebind("jump")`. The player's choice is saved and comes back next time.
