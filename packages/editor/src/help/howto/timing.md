# Timing & randomness

## How do I wait a few seconds before doing something?
<!-- keywords: delay, timer, after seconds, wait, later, settimeout -->
Add a **Timer** child, set **Wait Time** and tick **One Shot**, then:

```ts
_ready() {
  const timer = this.getNode<Timer>("Timer")!;
  timer.timeout.connect(() => console.log("2 seconds later!"));
  timer.start(2);
}
```

Timers stop while the game is paused. Without a Timer node, count down with `delta`:

```ts
private wait = 2;

_process(delta: number) {
  if (this.wait <= 0) return;
  this.wait -= delta;
  if (this.wait <= 0) console.log("2 seconds later!");
}
```

## How do I do something every few seconds?
<!-- keywords: repeat, interval, every second, loop timer -->
A **Timer** with **One Shot** off repeats: set **Wait Time** 3 and **Autostart**, then connect `timeout`. Or count yourself:

```ts
private t = 0;

_process(delta: number) {
  this.t += delta;
  if (this.t >= 3) {
    this.t -= 3;
    console.log("tick");
  }
}
```

## How do I add a cooldown to an action?
<!-- keywords: ability cooldown, can't spam, rate limit -->
```ts
private ready = 0;

_process(delta: number) {
  this.ready -= delta;
  if (Input.isActionJustPressed("dash") && this.ready <= 0) {
    this.ready = 1.5;
    // dash!
  }
}
```

## How do I get a random number?
<!-- keywords: random, rng, dice, chance, randomize -->
```ts
Math.random();                       // 0 … 1
const x = 50 + Math.random() * 100;  // 50 … 150
const roll = 1 + Math.floor(Math.random() * 6); // dice: 1 … 6
if (Math.random() < 0.25) console.log("25% chance");
const pick = ["red", "green", "blue"][Math.floor(Math.random() * 3)];
```

## How do I make movement the same speed on every computer?
<!-- keywords: frame rate, fps, delta time, framerate independent -->
Multiply by `delta` (seconds since the last frame): `this.position.x += 100 * delta` moves 100 pixels per second at any frame rate. Physics code in `_physicsProcess` always runs 60 times a second.

## How do I print values to check what's happening?
<!-- keywords: debug, console log, print, logging -->
`console.log("speed", this.velocity.x)`. It shows in the editor's **Output** tab while the game runs. `console.warn` and `console.error` show in colour.
