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
<!-- keywords: mouse position, click, cursor, mouse button -->
Add `Mouse:Left` to an action (e.g. `shoot`) to react to clicks. `Input.mousePosition` is the pointer's position on the page and `Input.mouseDelta` how far it moved this frame.

**Not yet:** there's no built-in way to turn the mouse position into world coordinates (to click on a sprite or aim at the cursor). For clickable things, use UI **Buttons**.

## How do I let players change the controls?
<!-- keywords: rebind, remap keys, custom controls -->
**Not yet built in for players.** You choose the controls in the Input Map, and every action can have several keys and buttons.
