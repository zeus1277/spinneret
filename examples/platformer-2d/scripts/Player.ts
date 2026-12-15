import { CharacterBody2D, Input, AnimatedSprite2D, AudioPlayer } from "@engine/runtime";

/** The little hopper you control. */
export default class Player extends CharacterBody2D {
  speed = 95; // pixels per second
  jumpVelocity = -265; // negative = up
  gravity = 720;

  private sprite: AnimatedSprite2D | null = null;
  private jumpSound: AudioPlayer | null = null;
  private start: [number, number] = [0, 0];
  /** Forgiveness timers: jump a moment after leaving a ledge, or a moment before landing. */
  private coyote = 0;
  private jumpBuffer = 0;

  _ready() {
    this.sprite = this.getNode<AnimatedSprite2D>("Sprite");
    this.jumpSound = this.getNode<AudioPlayer>("JumpSound");
    this.start = this.position.toArray();
  }

  _process() {
    if (Input.isActionJustPressed("jump")) this.jumpBuffer = 0.12;
    this.animate();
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
    // Let go of jump early for a short hop.
    if (!Input.isActionPressed("jump") && this.velocity.y < -100) this.velocity.y = -100;

    this.moveAndSlide(delta);

    if (this.position.y > 260) this.respawn();
  }

  /** Pick the animation made in the pixel editor (assets/hero.pixel). */
  private animate() {
    const s = this.sprite;
    if (!s) return;
    if (this.velocity.x < 0) s.flipH = true;
    if (this.velocity.x > 0) s.flipH = false;
    if (!this.isOnFloor()) s.play("jump");
    else if (Math.abs(this.velocity.x) > 1) s.play("run");
    else s.play("idle");
  }

  private respawn() {
    this.position.set(this.start[0], this.start[1]);
    this.velocity = { x: 0, y: 0 };
  }
}
