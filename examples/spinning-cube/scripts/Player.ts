import { RigidBody3D, Input, Label, ProgressBar, Button, AudioPlayer } from "@engine/runtime";

/** The crate you control: push it around and jump. */
export default class Player extends RigidBody3D {
  speed = 8; // how hard you push
  jumpStrength = 5; // how high you jump

  private startPosition: [number, number, number] = [0, 3, 0];
  private heightLabel: Label | null = null;
  private heightBar: ProgressBar | null = null;
  private jumpSound: AudioPlayer | null = null;

  _ready() {
    this.startPosition = [this.position.x, this.position.y, this.position.z];
    this.heightLabel = this.getNode<Label>("../HUD/Height");
    this.heightBar = this.getNode<ProgressBar>("../HUD/HeightBar");
    this.jumpSound = this.getNode<AudioPlayer>("JumpSound");
    this.getNode<Button>("../ResetButton")?.pressed.connect(() => this.reset());
  }

  _physicsProcess(delta: number) {
    // Push in the direction of the keys / stick.
    const dir = Input.getVector("move_left", "move_right", "move_forward", "move_back");
    this.applyImpulse([dir.x * this.speed * delta, 0, dir.y * this.speed * delta]);
  }

  _process() {
    const onGround = Math.abs(this.linearVelocity.y) < 0.05 && this.position.y < 1;
    if (Input.isActionJustPressed("jump") && onGround) {
      this.applyImpulse([0, this.jumpStrength, 0]);
      this.jumpSound?.play();
    }
    if (Input.isActionJustPressed("reset") || this.position.y < -10) this.reset();

    const height = Math.max(0, this.position.y - 0.5);
    if (this.heightLabel) this.heightLabel.text = `Height: ${height.toFixed(1)} m`;
    if (this.heightBar) this.heightBar.value = height * 40;
  }

  reset() {
    this.teleport(this.startPosition, [0, 0, 0]);
  }
}
