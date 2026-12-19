# Audio

Drag sounds (.wav, .mp3, .ogg) into FileSystem, add an [AudioPlayer](help:ref-AudioPlayer), and set its **Stream**.

```ts
this.getNode<AudioPlayer>("JumpSound")?.play();
```

- Music: tick **Loop** and **Autoplay**, and put it in an autoload so it keeps playing between scenes ([Scenes, autoloads & saving](help:guide-scenes)).
- 3D: an [AudioPlayer3D](help:ref-AudioPlayer3D) sounds louder when the camera is near it.
- Browsers only allow sound after the player clicks or presses a key. The engine waits for that, then plays.

In **Assets**, ▶ lets you hear a sound before using it.
