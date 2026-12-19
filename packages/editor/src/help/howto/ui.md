# HUD & menus

## How do I show the score on screen?
<!-- keywords: score text, points display, counter, hud text -->
Add a **Label** (anchor top-left), then from a script:

```ts
this.getNode<Label>("Score")!.text = `Score: ${this.score}`;
```

Put the Label inside a **Panel** for a background box.

## How do I make a health bar?
<!-- keywords: hp bar, life bar, progress bar, hearts -->
Add a **ProgressBar** with **Max** set to the full health. When health changes:

```ts
const bar = this.getNode<ProgressBar>("../HUD/HealthBar");
if (bar) bar.value = this.health;
```

For hearts, add one **Sprite2D** or **Label** per heart and set `visible = i < health`.

## How do I show a timer or countdown?
<!-- keywords: clock, stopwatch, time limit, seconds left -->
```ts
import { Label } from "@engine/runtime";

export default class Countdown extends Label {
  left = 60;

  _process(delta: number) {
    this.left = Math.max(0, this.left - delta);
    this.text = `⏱ ${Math.ceil(this.left)}`;
    if (this.left === 0) console.log("Time's up!");
  }
}
```

Because it uses `delta`, it stops while the game is paused.

## How do I make text pop up and float away (like "+10")?
<!-- keywords: damage numbers, floating text, popup score -->
UI stays put on screen. For text that floats in the world, use a small **Sprite2D** with a number image, or a **Label** you move by hand:

```ts
import { Label } from "@engine/runtime";

export default class Popup extends Label {
  life = 0.8;

  _process(delta: number) {
    this.offset = [this.offset[0], this.offset[1] - 40 * delta];
    if ((this.life -= delta) <= 0) this.queueFree();
  }
}
```

## How do I show a dialogue box?
<!-- keywords: npc talk, conversation, text box, speech, message -->
A **Panel** anchored at the bottom with a **Label** inside. Show one line at a time:

```ts
import { Panel, Label, Input } from "@engine/runtime";

export default class Dialogue extends Panel {
  lines: string[] = [];

  say(lines: string[]) {
    this.lines = [...lines];
    this.visible = true;
    this.next();
  }

  next() {
    const label = this.getNode<Label>("Text");
    const line = this.lines.shift();
    if (!line) {
      this.visible = false;
      return;
    }
    if (label) label.text = line;
  }

  _process() {
    if (this.visible && Input.isActionJustPressed("ui_accept")) this.next();
  }
}
```

## How do I make a button do something?
<!-- keywords: click button, on click, button press, menu button -->
```ts
this.getNode<Button>("Start")!.pressed.connect(() => {
  console.log("clicked!");
});
```

## How do I hide or show UI?
<!-- keywords: toggle visibility, hide hud, show menu -->
Set `visible`: `this.getNode<Panel>("Menu")!.visible = false;`. Hiding a Panel hides everything inside it.

## How do I place UI in a corner or the centre of the screen?
<!-- keywords: anchor, align, position ui, center text -->
Set **Anchor** (top-left, top, top-right, left, center, right, bottom-left, bottom, bottom-right or full), then **Offset** to nudge it in from there.

## How do I make a button that goes fullscreen?
<!-- keywords: full screen, maximize -->
```ts
this.getNode<Button>("Fullscreen")!.pressed.connect(() => {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen();
});
```

Browsers only allow this from a click or key press.
