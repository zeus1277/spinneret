# Input

Use **actions**, not keys. An action like `jump` can be Space, W or the gamepad's A button. Players get all of them, and you can change the keys later without touching code.

Set actions in **⚙ Project → Input Map**: name an action, then press **＋ Add input** and press the key, click or gamepad button you want.

```ts
import { Input } from "@engine/runtime";

_physicsProcess(delta: number) {
  // -1 (left) … 1 (right); analog on gamepad sticks
  const x = Input.getAxis("move_left", "move_right");
  this.velocity.x = x * 120;

  if (Input.isActionJustPressed("jump") && this.isOnFloor()) this.velocity.y = -260;
  if (Input.isActionPressed("run")) this.velocity.x *= 1.5;
}
```

- `isActionPressed`: held down.
- `isActionJustPressed` / `isActionJustReleased`: this frame only. Inside `_physicsProcess` they mean "this physics step", so no press is missed or counted twice.
- `getAxis(neg, pos)` and `getActionStrength(action)`: analog values.
- `this.getGlobalMousePosition()` / `Input.mouseWorldPosition`: where the mouse is in the world.
- Players can change controls in your game with `Input.captureNextInput()`, `Input.setBindings()` and `Input.saveBindings()` (see [Controls](help:howto-input)).

New projects come with `move_left`, `move_right`, `move_forward`, `move_back`, `jump` and `ui_accept`. See [Input](help:ref-Input) for everything.

## Phones and tablets
Add a **VirtualJoystick** and **TouchButton**s to your scene, anchored to the bottom corners. They press the same actions as keys, so `Input.isActionPressed` and `Input.getAxis` just work. See [Input recipes](help:howto-input).
