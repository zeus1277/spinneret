import { CharacterBody2D, Input, Sprite2D, AudioPlayer } from "@engine/runtime";

/** The little hopper you control. */
export default class Player extends CharacterBody2D {
  speed = 95; // pixels per second
  jumpVelocity = -265; // negative = up
  gravity = 720;

  private sprite: Sprite2D | null = null;
  private jumpSound: AudioPlayer | null = null;
  private start: [number, number] = [0, 0];
  private animTime = 0;
  /** Forgiveness timers: jump a moment after leaving a ledge, or a moment before landing. */
  private coyote = 0;
  private jumpBuffer = 0;

  _ready() {
    this.sprite = this.getNode<Sprite2D>("Sprite");
    this.jumpSound = this.getNode<AudioPlayer>("JumpSound");
    this.start = this.position.toArray();
  }

  _process(delta: number) {
    if (Input.isActionJustPressed("jump")) this.jumpBuffer = 0.12;
    this.animate(delta);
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

  private animate(delta: number) {
    const s = this.sprite;
    if (!s) return;
    if (this.velocity.x < 0) s.flipH = true;
    if (this.velocity.x > 0) s.flipH = false;
    if (!this.isOnFloor()) s.frame = 3;
    else if (Math.abs(this.velocity.x) > 1) {
      this.animTime += delta;
      s.frame = 1 + (Math.floor(this.animTime * 10) % 2);
    } else s.frame = 0;
  }

  private respawn() {
    this.position.set(this.start[0], this.start[1]);
    this.velocity = { x: 0, y: 0 };
  }
}
