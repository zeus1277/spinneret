# Exporting

From the engine folder:

```
npm run export -- "Game Projects/My Game" dist/my-game
```

The output folder is a complete website. Put it on any static host (itch.io, GitHub Pages, Netlify), or open it with a local server. It includes your scenes, assets, autoloads and input map, and your scripts are bundled.

The editor-only files (`.pixel` drawings, dot-files) are left out.

Coming next: a desktop app version of the editor, and exporting games as downloadable apps.
