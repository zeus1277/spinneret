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
<!-- keywords: damage numbers, floating text, popup score, world text, label2d -->
Use a **Label2D**: it's text in the world, so it appears where the thing was hit. Tween it up and fade it out:

```ts
import { Node2D, Label2D } from "@engine/runtime";

export function popText(where: Node2D, text: string) {
  const label = new Label2D();
  label.text = text;
  label.fontSize = 10;
  label.outlineSize = 2;
  label.position.set(0, -12);
  where.addChild(label);
  label
    .tween()
    .to(label.position, { y: -36 }, 0.7, "outQuad")
    .parallel()
    .to(label, { opacity: 0 }, 0.7)
    .call(() => label.queueFree());
}
```

Call it with `popText(enemy, "-3")`. To keep the text when the enemy is freed, add it to the enemy's parent at the enemy's position instead.

## How do I put a name or sign in the level?
<!-- keywords: sign, world label, name tag, text over head -->
Add a **Label2D** and type into **Text**. Put it under a character to follow them (a name over their head). Turn up **Outline Size** so it reads over any background.

## How do I show a dialogue box?
<!-- keywords: npc talk, conversation, text box, speech, message -->
A **Panel** anchored at the bottom with a **Label** inside. Show one line at a time:

```ts
import { Panel, Label, Input } from "@engine/runtime";

export default class Dialogue extends Panel {
  lines: string[] = [];

  say(lines: string[]) {
    this.lines = lines.slice();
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
