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
<!-- keywords: louder, quieter, mute, volume slider, sound settings -->
Set `volume` (0 = silent, 1 = full):

```ts
const music = this.getNode<AudioPlayer>("/root/Music/Player");
if (music) music.volume = 0.3;
```

Save the player's choice with SaveData ([How do I save settings?](help:howto-saving)).

## How do I stop a sound?
<!-- keywords: stop music, silence -->
`this.getNode<AudioPlayer>("Music")?.stop();`

## How do I play a sound when something is collected or hit?
<!-- keywords: coin sound, hit sound, pickup sound -->
Play it right where it happens: in the coin's `bodyEntered` handler, or in `hurt()`. If the node frees itself (`queueFree`), put the AudioPlayer on something that stays (like the HUD) so the sound isn't cut off. Pixel Hop plays its coin sound from the HUD.

## How do I make a sound come from a place in 3D?
<!-- keywords: positional audio, 3d sound, spatial -->
Use **AudioPlayer3D** instead. It gets louder as the camera gets closer.
