# Sound & music

## How do I play a sound effect?
<!-- keywords: sfx, play sound, jump sound, beep -->
Add an **AudioPlayer** under the node, set its **Stream** to the sound file, and:

```ts
this.getNode<AudioPlayer>("JumpSound")?.play();
```

## How do I play background music?
<!-- keywords: soundtrack, bgm, loop music, theme -->
Add an **AudioPlayer** with the music as **Stream** and tick **Loop** and **Autoplay**. Browsers start sound after the player's first click or key press, and the engine waits for it.

## How do I keep music playing when the scene changes?
<!-- keywords: music between levels, persistent music, music across scenes -->
Make a scene with just the music AudioPlayer and add it as an **autoload** (**⚙ Project → Autoload**). Autoloads aren't replaced when the scene changes. To keep it going while paused too, set its **Process Mode** to `always`.

## How do I change the volume?
<!-- keywords: louder, quieter, mute, sound settings -->
One sound: set its `volume` (0 = silent, 1 = full). A whole group: use a bus.

```ts
import { AudioPlayer, Audio } from "@engine/runtime";

const music = this.getNode<AudioPlayer>("/root/Music/Player");
if (music) music.volume = 0.3;
Audio.setBusVolume("sfx", 0.5); // every sound effect at half volume
```

## How do I make music and sound effect volume sliders?
<!-- keywords: volume slider, options menu, settings, music volume, sfx volume, mute button, buses -->
Set each music player's **Bus** to `music` (sound effects are on `sfx` already). Then a settings menu changes whole groups at once and remembers them:

```ts
import { Panel, Button, Audio, SaveData } from "@engine/runtime";

export default class SoundMenu extends Panel {
  _ready() {
    Audio.setBusVolume("music", SaveData.get("musicVolume", 1));
    Audio.setBusVolume("sfx", SaveData.get("sfxVolume", 1));
    this.getNode<Button>("MusicDown")!.pressed.connect(() => this.change("music", -0.1));
    this.getNode<Button>("MusicUp")!.pressed.connect(() => this.change("music", 0.1));
    this.getNode<Button>("Mute")!.pressed.connect(() => Audio.setBusVolume("master", Audio.getBusVolume("master") > 0 ? 0 : 1));
  }

  change(bus: string, by: number) {
    const v = Math.min(1, Math.max(0, Audio.getBusVolume(bus) + by));
    Audio.setBusVolume(bus, v);
    SaveData.set(`${bus}Volume`, v);
  }
}
```

## How do I make repeated sounds less boring?
<!-- keywords: pitch, random pitch, variation, footsteps, coin sound, pitch shift -->
Set **Pitch Random** on the AudioPlayer to `0.1`: every play is up to 10% higher or lower. **Pitch** on its own changes the sound for good (`1.5` = higher and faster, `0.5` = lower and slower). A rising coin combo:

```ts
const coin = this.getNode<AudioPlayer>("CoinSound")!;
coin.pitch = 1 + Math.min(this.combo, 10) * 0.05;
coin.play();
```

## How do I stop a sound?
<!-- keywords: stop music, silence -->
`this.getNode<AudioPlayer>("Music")?.stop();`

## How do I play a sound when something is collected or hit?
<!-- keywords: coin sound, hit sound, pickup sound -->
Play it right where it happens: in the coin's `bodyEntered` handler, or in `hurt()`. If the node frees itself (`queueFree`), put the AudioPlayer on something that stays (like the HUD) so the sound isn't cut off. Pixel Hop plays its coin sound from the HUD.

## How do I make a sound come from a place in 3D?
<!-- keywords: positional audio, 3d sound, spatial -->
Use **AudioPlayer3D** instead. It gets louder as the camera gets closer.

## How do I play a sound on a certain step of an animation (footsteps)?
<!-- keywords: footsteps, sound on animation, animation sound, frame sound, step sound, sync sound, timeline sound -->
Drag the sound file from the **FileSystem** onto the spot where it should play.

- **On a sprite's frames** (pixel editor): drop the sound onto a frame in the frame strip. A 🔊 shows on that frame, and the sound plays every time any animation shows that frame. Click 🔊 to remove it.
- **On an AnimationPlayer timeline**: drop the sound onto the timeline at the moment it should play. It goes on a **🔊 Sounds** track; drag the key to move it, or pick another sound for it on the right.

Looping animations play each sound once per loop.

## How do I play a quick sound without adding a node?
<!-- keywords: play sound, one shot, sfx, quick sound, coin sound -->
```ts
import { Area2D, playSound } from "@engine/runtime";

export default class Coin extends Area2D {
  _ready() {
    this.bodyEntered.connect(() => {
      playSound("assets/coin.wav", { pitchRandom: 0.1 });
      this.queueFree();
    });
  }
}
```
