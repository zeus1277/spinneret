# Animation

There are three tools, and you can mix them.

## AnimatedSprite2D: frame-by-frame art

Draw frames in the **pixel editor**, tag them (`idle`, `run`, `jump`) and export a `.sprite.json`. An [AnimatedSprite2D](help:ref-AnimatedSprite2D) plays them: `sprite.play("run")`.

## AnimationPlayer: keyframe any property

Add an [AnimationPlayer](help:ref-AnimationPlayer) and select it. The **Animation** panel opens at the bottom.

1. **＋** a new animation and set its **Length** and **Loop**.
2. Click the ruler to move the playhead. Select any node, change a property, then click **🔑** next to it in the Inspector. That's a key.
3. Drag ◆ keys to retime them, click one to change its value or easing, and press Space to preview.

Track paths are relative to the AnimationPlayer's parent. Saving never keeps a preview pose.

```ts
const anim = this.getNode<AnimationPlayer>("AnimationPlayer")!;
anim.play("door_open");
anim.animationFinished.connect((name) => console.log(name, "finished"));
```

## AnimationTree: rules for which animation plays

An [AnimationTree](help:ref-AnimationTree) is a **state machine**. Set its **Target** (an AnimationPlayer, AnimatedSprite2D or ModelInstance3D), then select it to edit the graph:

- **double-click** to add a state and pick its animation (the green one is where it starts);
- **Shift+drag** from one state to another to add a transition, then type a condition like `moving`, `!moving` or `onFloor && moving`, and/or tick **At end**;
- drag from **Any state** for transitions that can happen from anywhere, like getting hurt.

Your script only sets the parameters:

```ts
const tree = this.getNode<AnimationTree>("AnimationTree")!;
tree.set("onFloor", this.isOnFloor());
tree.set("moving", Math.abs(this.velocity.x) > 1);
```

## Tweens: animate from code

For quick effects, there's no need for an AnimationPlayer: `this.tween().to(this.scale, { x: 1.2, y: 1.2 }, 0.1).to(this.scale, { x: 1, y: 1 }, 0.1)`. See [Effects & juice](help:howto-effects).

## Blender

A `.glb` exported from Blender with actions plays them on [ModelInstance3D](help:ref-ModelInstance3D): `model.play("Run")`, which cross-fades.
