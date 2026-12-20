import { CharacterBody2D, Input, AnimatedSprite2D, AnimationTree, AudioPlayer } from "@engine/runtime";

/** The little hopper you control. */
export default class Player extends CharacterBody2D {
  speed = 95; // pixels per second
  jumpVelocity = -265; // negative = up
  gravity = 720;

  private sprite: AnimatedSprite2D | null = null;
  private anim: AnimationTree | null = null;
  private jumpSound: AudioPlayer | null = null;
  private start: [number, number] = [0, 0];
  /** Forgiveness timers: jump a moment after leaving a ledge, or a moment before landing. */
  private coyote = 0;
  private jumpBuffer = 0;
  /** 1 = full flash (shaders/flash.shader on the sprite), fading back to 0. */
  private flashAmount = 0;

  _ready() {
    this.sprite = this.getNode<AnimatedSprite2D>("Sprite");
    this.anim = this.getNode<AnimationTree>("AnimationTree");
    this.jumpSound = this.getNode<AudioPlayer>("JumpSound");
    this.start = this.position.toArray();
  }

  _process(delta: number) {
    if (Input.isActionJustPressed("jump")) this.jumpBuffer = 0.12;
    this.animate();
    this.flashAmount = Math.max(0, this.flashAmount - delta * 4);
    this.sprite?.setShaderParam("amount", this.flashAmount);
  }

  /** A quick golden flash (when grabbing a coin). */
  flash() {
    this.flashAmount = 0.8;
    this.sprite?.setShaderParam("amount", this.flashAmount);
  }

  _physicsProcess(delta: number) {
    this.velocity.y += this.gravity * delta;
    this.velocity.x = Input.getAxis("move_left", "move_right") * this.speed;

    this.coyote = this.isOnFloor() ? 0.1 : this.coyote - delta;
    this.jumpBuffer -= delta;
    if (this.jumpBuffer > 0 && this.coyote > 0) {
      this.velocity.y = this.jumpVelocity;
      this.coyote = 0;
      this.jumpBuffer = 0;
      this.jumpSound?.play();
    }
    // Down on a one-way plank or the lift drops through it.
    if (Input.isActionJustPressed("move_back") && this.isOnFloor()) this.dropThrough();
    // Let go of jump early for a short hop.
    if (!Input.isActionPressed("jump") && this.velocity.y < -100) this.velocity.y = -100;

    this.moveAndSlide(delta);

    if (this.position.y > 260) this.respawn();
  }

  /**
   * Tell the AnimationTree what's going on; its state machine (select AnimationTree to see the graph)
   * picks idle / run / jump from the pixel editor's animations (assets/hero.pixel).
   */
  private animate() {
    if (this.sprite && this.velocity.x < 0) this.sprite.flipH = true;
    if (this.sprite && this.velocity.x > 0) this.sprite.flipH = false;
    this.anim?.set("onFloor", this.isOnFloor());
    this.anim?.set("moving", Math.abs(this.velocity.x) > 1);
  }

  private respawn() {
    this.position.set(this.start[0], this.start[1]);
    this.velocity = { x: 0, y: 0 };
  }
}
