# Debugging

## How do I see what my game is doing while it runs?
<!-- keywords: debugger, debug, inspect, live values, scene tree, watch variables, running game -->
Press **▶ Play**, then open the **Debugger** tab at the bottom of the editor. While the game runs it shows:

- every node in the running scene. A 🧵 marks a Silk script and a 📜 a TypeScript one.
- the live values of the node you click: its Inspector properties, and its script's own values (like `health` or `coins`).

The values update a few times a second, so you can watch `velocity` change as you play.

## How do I pause the game and go one frame at a time?
<!-- keywords: pause, freeze, step, frame by frame, slow motion, debugger -->
In the **Debugger** tab, **⏸ Pause** holds the game still, **⏭ Step frame** runs exactly one frame and holds again, and **▶ Resume** carries on. Click nodes while it's paused to look at their values.

## How do I stop on a line of my script (a breakpoint)?
<!-- keywords: breakpoint, break point, stop at line, red dot, inspect variables, locals -->
In a Silk script, click just left of a line number. A red dot appears: that's a breakpoint. When that line runs, the **Debugger** tab shows the values that line can see (its own names, and the script's values), and the game pauses at the end of that frame. Press **▶ Resume** to go on, or click the dot again to remove it.

```silk
extends CharacterBody2D

health = 3

def hurt(amount):
    health -= amount    # put a breakpoint here to see amount and health
    if health <= 0:
        queue_free()
```

Breakpoints are remembered between sessions. They work in Silk scripts. For TypeScript scripts, use the Debugger's live values or the browser's developer tools. Exported games never stop on breakpoints.

## How do I find the line that caused an error?
<!-- keywords: error, crash, script stopped, exception, which line, stack trace -->
When a script hits an error, that node's script stops and the error shows in **Output** and the **Debugger** tab. For a Silk script, the error names the file and line, like `scripts/player.silk line 12`. Click it in the Debugger to open the script at that line.
