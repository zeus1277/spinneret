# Audio

Drag sounds (.wav, .mp3, .ogg) into FileSystem, add an [AudioPlayer](help:ref-AudioPlayer), and set its **Stream**.

```ts
this.getNode<AudioPlayer>("JumpSound")?.play();
```

- Music: tick **Loop** and **Autoplay**, and put it in an autoload so it keeps playing between scenes ([Scenes, autoloads & saving](help:guide-scenes)).
- 3D: an [AudioPlayer3D](help:ref-AudioPlayer3D) sounds louder when the camera is near it.
- Volume groups: every player has a **Bus** (`sfx` by default; set music to `music`). `Audio.setBusVolume("music", 0.5)` changes the whole group; `"master"` changes everything ([Audio](help:ref-Audio)).
- **Pitch** and **Pitch Random** change how high a sound is; a little randomness keeps repeated sounds fresh.
- Browsers only allow sound after the player clicks or presses a key. The engine waits for that, then plays.

In **Assets**, ▶ lets you hear a sound before using it.
