/**
 * The Script Reference shown in Help: every node type and scripting API.
 * A test checks that every node type, and every property the Inspector shows, is described here.
 */
export type RefMember = { name: string; signature?: string; doc: string };
export type RefEntry = {
  name: string;
  /** Parent entry whose properties and methods also apply. */
  extends?: string;
  kind: "node" | "api";
  summary: string;
  /** Inspector properties (same names scripts use). */
  props?: Record<string, string>;
  methods?: RefMember[];
  signals?: RefMember[];
  example?: string;
};

const TRANSFORM_2D = {
  position: "Where it is, in pixels, relative to its parent. `this.position.x += 10`.",
  rotationDegrees: "Turn, in degrees (clockwise, because y points down). Scripts can also use `rotation` in radians.",
  scale: "Size multiplier on x and y. `[2, 2]` is twice as big; a negative x flips it.",
  zIndex: "Draw order: higher numbers draw on top. Children add their parent's zIndex.",
  ySort: "Draw this node's children by their height on screen (lower ones in front), for top-down and isometric games. TileMapLayers among the children are sorted row by row, so the player goes behind walls and trees.",
  elevation: "Raise its picture by this many pixels (height in isometric/top-down games: on a cliff, over a bridge). Only the drawing moves; its position and collisions stay on the ground. With Y Sort, ties draw the higher one on top. Works for sprites and tilemaps.",
  visible: "Hide or show this node and everything under it.",
};

export const REFERENCE: RefEntry[] = [
  // ---------------------------------------------------------------- base
  {
    name: "Node",
    kind: "node",
    summary:
      "The building block of every scene. Nodes form a tree; each has a name, a parent and children. A script is a class that extends a node type, with lifecycle methods the engine calls for you.",
    props: {
      processMode:
        "What it does while the game is paused (`Game.paused`): **inherit** follows its parent, **pausable** stops, **always** keeps running, **whenPaused** only runs while paused (pause menus).",
      groups: 'Groups this node belongs to, comma-separated ("enemies, flying"). Find all of them with `Game.getNodesInGroup("enemies")`.',
    },
    methods: [
      { name: "_ready", signature: "_ready(): void", doc: "Called once when the node and its children are in the running scene. Set things up here." },
      { name: "_process", signature: "_process(delta: number): void", doc: "Called every frame. `delta` is the seconds since the last frame; multiply speeds by it." },
      {
        name: "_physicsProcess",
        signature: "_physicsProcess(delta: number): void",
        doc: "Called 60 times a second, in step with physics. Move bodies and read jump presses here.",
      },
      { name: "getNode", signature: "getNode<T>(path: string): T | null", doc: 'Find another node: `"Sprite"` (child), `"../Coins"` (sibling), `"/root/Global"` (from the top).' },
      { name: "addChild", signature: "addChild(child: Node, index?: number): void", doc: "Put a node under this one. In a running game it gets `_ready` on the next frame." },
      { name: "removeChild", signature: "removeChild(child: Node): void", doc: "Take a child out of the tree (you can add it somewhere else)." },
      { name: "queueFree", signature: "queueFree(): void", doc: "Remove this node at the end of the frame. Safe to call from its own script." },
      { name: "name", doc: "The node's name, used in paths." },
      { name: "parent / children", doc: "The node above this one (or null) and the nodes under it." },
      { name: "getPath", signature: "getPath(): string", doc: 'Where it is in the tree, like "/root/Main/Player".' },
      { name: "tween", signature: "tween(): Tween", doc: "Animate values from code. The tween pauses with this node and stops if it's removed. See [Tween](help:ref-Tween)." },
      { name: "findChild", signature: "findChild<T>(name: string, recursive = true): T | null", doc: "The first node below this one with that name, however deep." },
      { name: "addToGroup", signature: "addToGroup(group: string): void", doc: "Put this node in a group." },
      { name: "removeFromGroup", signature: "removeFromGroup(group: string): void", doc: "Take it out of a group." },
      { name: "isInGroup", signature: "isInGroup(group: string): boolean", doc: "Whether it's in a group." },
    ],
    example: `import { Node } from "@engine/runtime";

export default class Timer extends Node {
  time = 0;

  _ready() {
    console.log("Hello from", this.name);
  }

  _process(delta: number) {
    this.time += delta;
  }
}`,
  },
  {
    name: "Node2D",
    extends: "Node",
    kind: "node",
    summary: "A node with a 2D position, rotation and scale. Everything you see in 2D is built on it. 1 unit = 1 pixel, and y points down.",
    props: TRANSFORM_2D,
    methods: [
      { name: "globalPosition", doc: "Position in the world (not relative to the parent). Read it, or set it to move the node there." },
      { name: "rotation", doc: "Rotation in radians (same as rotationDegrees, for math)." },
      { name: "isVisibleInTree", signature: "isVisibleInTree(): boolean", doc: "True if this node and all its parents are visible." },
      { name: "getGlobalMousePosition", signature: "getGlobalMousePosition(): {x, y}", doc: "Where the mouse is in the world." },
      { name: "getLocalMousePosition", signature: "getLocalMousePosition(): {x, y}", doc: "Where the mouse is relative to this node (its position, rotation and scale undone)." },
    ],
    example: `// Spin a node and move it right
_process(delta: number) {
  this.rotationDegrees += 90 * delta;
  this.position.x += 30 * delta;
}`,
  },
  {
    name: "Node3D",
    extends: "Node",
    kind: "node",
    summary: "A node with a 3D position, rotation and scale (three.js under the hood). 1 unit is about 1 metre, y is up.",
    props: {
      position: "Where it is, relative to its parent: `this.position.y = 2`.",
      rotation: "Turn in degrees around x, y and z (scripts get a three.js Euler in radians).",
      scale: "Size multiplier on each axis.",
    },
    methods: [{ name: "object3d", doc: "The underlying three.js object, for anything the engine doesn't wrap." }],
  },

  // ---------------------------------------------------------------- 2D drawing
  {
    name: "Sprite2D",
    extends: "Node2D",
    kind: "node",
    summary: "Shows an image. With hframes / vframes it shows one frame of a sprite sheet.",
    props: {
      texture: "The image file (.png, .jpg, .webp).",
      centered: "Draw the image centred on the node's position (otherwise its top-left corner is there).",
      flipH: "Mirror left–right (e.g. when the character turns around).",
      flipV: "Mirror upside down.",
      hframes: "How many frames across the sprite sheet.",
      vframes: "How many frames down the sprite sheet.",
      frame: "Which frame to show (0 = top-left, counting across, then down).",
      modulate: "Tint colour multiplied with the image (white = unchanged).",
      opacity: "1 = solid, 0 = invisible.",
      offset: "Moves the picture, not the node, in pixels. [0, -16] lifts a 32-tall character so its feet are on its position (good for Y Sort).",
      shader: "A .shader file that changes how it looks: hit flash, outline, dissolve, wave… Make one with ✨＋ in FileSystem.",
      shaderParams: "The shader's settings (its uniforms). Only the ones you change are saved; ↺ puts one back to the shader's default.",
    },
    methods: [
      { name: "containsPoint", signature: "containsPoint(x: number, y: number): boolean", doc: "True if the world point is inside the drawn image." },
      { name: "setShaderParam", signature: "setShaderParam(name: string, value)", doc: "Change a shader setting from code, e.g. setShaderParam(\"amount\", 1). Numbers, true/false, [x, y…] lists or \"#rrggbb\" colours. undefined = back to the default." },
      { name: "getShaderParam", signature: "getShaderParam(name: string)", doc: "A shader setting's current value (the shader's default if never changed)." },
      { name: "shaderError", signature: "shaderError: string | null", doc: "Why the shader isn't working (it's also shown in Output), or null. While it's broken the sprite looks normal." },
      { name: "usesShader", signature: "usesShader(): boolean", doc: "True when the shader has loaded and compiled." },
      { name: "shaderLoaded", signature: "shaderLoaded: Promise<void>", doc: "Resolves when the shader file has loaded." },
      { name: "shaderUniforms", signature: "shaderUniforms(): UniformDef[]", doc: "The shader's settings: name, type and default (what the Inspector lists)." },
    ],
  },
  {
    name: "AnimatedSprite2D",
    extends: "Node2D",
    kind: "node",
    summary:
      "Plays animations from a .sprite.json made in the pixel editor (tag frames as idle, run…). In the pixel editor, drag a sound file onto a frame to play it whenever that frame shows (footsteps). For switching animations by rules, add an AnimationTree.",
    props: {
      opacity: "1 = solid, 0 = invisible.",
      offset: "Moves the picture, not the node, in pixels (see Sprite2D).",
      shader: "A .shader file that changes how it looks (see Sprite2D).",
      shaderParams: "The shader's settings.",
      spriteFrames: "The .sprite.json with the sheet and its animations.",
      animation: "Which animation to show / play.",
      autoplay: "Start playing when the game starts.",
      speedScale: "Playback speed (2 = twice as fast).",
      centered: "Draw centred on the node's position.",
      flipH: "Mirror left–right.",
      flipV: "Mirror upside down.",
      modulate: "Tint colour.",
    },
    methods: [
      { name: "play", signature: "play(name?: string): void", doc: "Play an animation. Playing the one already running doesn't restart it; a finished one-shot starts over." },
      { name: "stop", signature: "stop(): void", doc: "Stop on the current frame." },
      { name: "isPlaying", signature: "isPlaying(): boolean", doc: "Whether it's playing." },
      { name: "animationNames", signature: "animationNames(): string[]", doc: "The animations in the sprite sheet." },
    ],
    signals: [{ name: "animationFinished", signature: "Signal<[name: string]>", doc: "A non-looping animation reached its last frame." }],
    example: `const sprite = this.getNode<AnimatedSprite2D>("Sprite")!;
sprite.play("run");
sprite.flipH = this.velocity.x < 0;`,
  },
  {
    name: "Camera2D",
    extends: "Node2D",
    kind: "node",
    summary: "What the 2D game shows. Put it under the player to follow them. Only the camera with Current on is used.",
    props: {
      current: "Use this camera.",
      zoom: "Bigger = closer (2 shows half as much).",
      smoothing: "0 = snaps to its target; higher values glide (e.g. 5).",
      limitLeft: "The camera never shows left of this x (leave very large to switch off).",
      limitTop: "Never shows above this y.",
      limitRight: "Never shows right of this x.",
      limitBottom: "Never shows below this y.",
    },
    methods: [
      { name: "shake", signature: "shake(strength = 6, seconds = 0.3)", doc: "Shake the view by up to `strength` pixels, calming down over `seconds`. Great for hits and explosions." },
      { name: "isShaking", signature: "isShaking(): boolean", doc: "True while a shake is still going." },
      { name: "shakeOffset", signature: "shakeOffset: {x, y}", doc: "How far the shake is pushing the view right now." },
    ],
    example: `// In the player, when hit:
this.getNode<Camera2D>("Camera2D")!.shake(8, 0.4);`,
  },
  {
    name: "CanvasModulate",
    extends: "Node",
    kind: "node",
    summary: "Darkens (or tints) the whole 2D world, for night, caves and dungeons. Lights brighten it back up. Use one per scene.",
    props: {
      color: "The colour of unlit places: #000000 = pitch black, #ffffff = no change.",
      enabled: "Turned off, it tints nothing. Switch between two of them, e.g. daylight outside and darkness underground.",
    },
  },
  {
    name: "PointLight2D",
    extends: "Node2D",
    kind: "node",
    summary: "A round light: torches, lamps, glowing pickups. LightOccluder2Ds and tilemaps with Cast Shadows block it. Put one under the player for a lantern.",
    props: {
      color: "The light's colour.",
      energy: "Brightness: 1 = normal, 2 = twice as bright.",
      range: "How far it reaches, in pixels (the dashed circle in the editor).",
      falloff: "How quickly it fades towards the edge: 1 = smooth, 3 = a tight bright centre.",
      shadows: "Blocked by occluders and shadow-casting tiles.",
      enabled: "Off = no light (handy for switches).",
    },
    example: `// Flicker like a torch
_process() {
  this.energy = 1 + Math.random() * 0.15;
}`,
  },
  {
    name: "LightOccluder2D",
    extends: "Node2D",
    kind: "node",
    summary: "Blocks light and casts a shadow behind it (drawn purple in the editor). For walls made of tiles, tick Cast Shadows on the TileMapLayer instead.",
    props: { shape: "A box (rect), circle or capsule, like a CollisionShape2D." },
  },
  {
    name: "ScreenShader",
    extends: "Node",
    kind: "node",
    summary: "Runs a .shader over the whole screen after everything is drawn: an old-TV CRT look, dark corners (vignette), grayscale while paused. Same format as sprite shaders; TEXTURE is the finished picture. Several run one after another, in scene-tree order. The HUD isn't affected.",
    props: {
      shader: "The .shader file. Make one with ✨＋ in FileSystem (Vignette, CRT, Grayscale).",
      shaderParams: "The shader's settings.",
      enabled: "Off = skipped. Turn it on and off from code (e.g. while paused).",
    },
    methods: [
      { name: "setShaderParam", signature: "setShaderParam(name: string, value)", doc: "Change a setting from code." },
      { name: "getShaderParam", signature: "getShaderParam(name: string)", doc: "A setting's current value." },
      { name: "shaderError", signature: "shaderError: string | null", doc: "Why it isn't working (also shown in Output), or null." },
      { name: "usesShader", signature: "usesShader(): boolean", doc: "True when it loaded and compiled." },
      { name: "shaderLoaded", signature: "shaderLoaded: Promise<void>", doc: "Resolves when the file has loaded." },
      { name: "shaderUniforms", signature: "shaderUniforms(): UniformDef[]", doc: "The shader's settings." },
      { name: "material / prepare / shaderObject / shaderFailed", signature: "(engine)", doc: "Used by the engine to draw and check it." },
    ],
  },
  {
    name: "BuildGhost",
    extends: "Sprite2D",
    kind: "node",
    summary: "A see-through preview for building. It snaps to the cell under the mouse on a TileMapLayer (square or isometric), green where something can go, red where it can't. Give it the same image as what you're building.",
    props: {
      map: "Path to the TileMapLayer whose grid it snaps to, e.g. ../Ground.",
      needsGround: "Only cells with a tile on that map are buildable.",
      followMouse: "Follow the mouse. Off = move it yourself with moveTo(cell), for gamepads and keyboards.",
      validColor: "Tint where it can be built.",
      blockedColor: "Tint where it can't.",
    },
    methods: [
      { name: "cell", signature: "cell: {x, y} | null", doc: "The cell it's over." },
      { name: "valid", signature: "valid: boolean", doc: "True when that cell is free to build on." },
      { name: "canPlace", signature: "canPlace: ((cell) => boolean) | null", doc: "Your own extra rule, e.g. only near the player, or only if they have enough wood." },
      { name: "moveTo", signature: "moveTo(cell: {x, y})", doc: "Put it on a cell yourself (with Follow Mouse off)." },
      { name: "targetMap", signature: "targetMap(): TileMapLayer | null", doc: "The map it snaps to." },
    ],
  },
  {
    name: "Label2D",
    extends: "Node2D",
    kind: "node",
    summary: "Text that lives in the 2D world and moves with the camera: damage numbers, signs, names over heads. For menus and the HUD, use Label.",
    props: {
      text: "What it says. Use \\n for a new line.",
      fontSize: "Letter size in world pixels.",
      color: "Text colour.",
      outlineColor: "Colour of the outline.",
      outlineSize: "Pixels of outline around each letter (0 = none). Helps text stand out over busy backgrounds.",
      align: "Which part sits on the node's position: centre, left edge or right edge.",
      opacity: "1 = solid, 0 = invisible. Tween it to fade text out.",
    },
    methods: [{ name: "size", signature: "size: {width, height}", doc: "How big the text is, in world pixels (after it's first drawn)." }],
    example: `const label = new Label2D();
label.text = "+1";
this.addChild(label);`,
  },
  {
    name: "Parallax2D",
    extends: "Node2D",
    kind: "node",
    summary: "A background layer that scrolls at its own speed as the camera moves, and can repeat forever. Put Sprite2Ds (mountains, clouds) inside it. Don't rotate or scale it.",
    props: {
      scrollScale: "How fast it moves compared to the world: 1 = with the world, 0.5 = half as fast (looks far away), 0 = fixed to the screen. Separate x and y.",
      repeatSize: "Width and height of one copy of the picture. The layer repeats endlessly in that direction; 0 = don't repeat.",
      autoscroll: "Pixels per second it drifts by itself (clouds, a scrolling shooter).",
    },
    methods: [
      { name: "copies", signature: "copies: {x, y}", doc: "How many copies are being drawn to cover the screen (read only)." },
      { name: "followView", signature: "followView(view)", doc: "Called by the engine every frame; you don't need it." },
    ],
  },
  {
    name: "TileMapLayer",
    extends: "Node2D",
    kind: "node",
    summary: "A grid of tiles from a tileset, painted in the 2D view. Solid tiles collide automatically. Use several layers for background, level and decoration.",
    props: {
      tileSet: "The .tileset.json (make one with 🧱＋ in FileSystem).",
      shape: "square = a normal grid; isometric = diamonds, for isometric games.",
      cellSize: "Size of one grid cell in pixels. [0, 0] = the tile size. Isometric maps usually use a 2:1 diamond like [32, 16], with tile images that can be taller (a 32×32 block).",
      cells: "The painted tiles (paint them in the 2D view; scripts use setCell / eraseCell).",
      collisionLayer: "Layers the solid tiles are on.",
      collisionMask: "Layers the solid tiles collide with.",
      castShadows: "Solid tiles block PointLight2D light and cast shadows.",
      blockBelow: "Every painted cell is solid (on Collision Layer), whatever its tile. For a raised plateau: things on the ground can't walk into it.",
      edgeLayer: "Layers that get an invisible wall around the outside of the painted area, so things up on it (with that layer in their mask) can't walk off.",
    },
    methods: [
      { name: "setCell", signature: "setCell(x: number, y: number, tile: number): void", doc: "Put a tile (by its index in the tileset) at a cell." },
      { name: "setTerrain", signature: "setTerrain(x: number, y: number, terrain: number): void", doc: "Paint terrain; it and its neighbours pick matching edge tiles." },
      { name: "eraseCell", signature: "eraseCell(x: number, y: number): void", doc: "Remove the tile at a cell." },
      { name: "paintGrid", signature: "paintGrid(grid: number[][], origin = { x: 0, y: 0 }, tileFor?): void", doc: "Paint rows of tile ids (like a generated map) with the top-left at `origin`; -1 empties a cell. `tileFor(value, x, y)` can turn each value into a tile first, e.g. a noise map into water and grass." },
      { name: "readGrid", signature: "readGrid(x, y, width, height): number[][]", doc: "Rows of tile ids from an area of the layer (-1 = empty). Paint a small example, read it, and learn wave function collapse rules from it." },
      { name: "getCell", signature: "getCell(x: number, y: number): number", doc: "Tile index at a cell, or -1 if empty." },
      { name: "isSolid", signature: "isSolid(x: number, y: number): boolean", doc: "Whether that cell's tile collides." },
      { name: "isOneWay", signature: "isOneWay(x: number, y: number): boolean", doc: "Whether that cell's tile is a one-way (jump-through) tile." },
      { name: "globalToMap", signature: "globalToMap(p: {x, y}): {x, y}", doc: "Which cell a world point is in." },
      { name: "mapToLocal", signature: "mapToLocal(c: {x, y}): {x, y}", doc: "The centre of a cell, in the layer's own space (works for square and isometric)." },
      { name: "mapToGlobal", signature: "mapToGlobal(c: {x, y}): {x, y}", doc: "The centre of a cell, in world coordinates. Use it to put something on a cell." },
      { name: "cellPixelSize", signature: "cellPixelSize: [w, h]", doc: "The cell size in use (Cell Size, or the tile size)." },
      { name: "getUsedCells", signature: "getUsedCells(): [number, number][]", doc: "Every cell that has a tile." },
      { name: "occupy", signature: "occupy(x, y, node)", doc: "Mark a cell as taken by something you built. When that node is freed, the cell is free again by itself." },
      { name: "vacate", signature: "vacate(x, y)", doc: "Free a cell." },
      { name: "occupant", signature: "occupant(x, y): Node | null", doc: "What's on a cell (for removing it, or opening a chest)." },
      { name: "isCellFree", signature: "isCellFree(x, y, { needsGround = true }?): boolean", doc: "Can something be built here: there's a tile (unless needsGround is false), it isn't solid, and nothing occupies it." },
      { name: "clear", signature: "clear(): void", doc: "Remove every tile." },
    ],
    example: `const level = this.getNode<TileMapLayer>("../Level")!;
const cell = level.globalToMap(this.globalPosition);
level.eraseCell(cell.x, cell.y + 1); // break the block below`,
  },
  {
    name: "Particles2D",
    extends: "Node2D",
    kind: "node",
    summary: "Sparks, dust, smoke, confetti: many small particles from one emitter. Previews live in the editor.",
    props: {
      emitting: "Whether new particles are made.",
      amount: "How many particles per lifetime.",
      lifetime: "Seconds each particle lives.",
      oneShot: "Emit one burst, then stop and send `finished`.",
      explosiveness: "0 = spread out evenly, 1 = all at once.",
      direction: "Which way particles go (x, y). [0, -1] is up.",
      spread: "Degrees around the direction they may head off in (360 = every way).",
      speedMin: "Slowest starting speed (pixels/second).",
      speedMax: "Fastest starting speed.",
      gravity: "Constant pull (x, y), e.g. [0, 98] falls down.",
      damping: "Slows particles down over time.",
      radius: "Particles start anywhere within this distance of the emitter.",
      size: "Particle size in pixels.",
      scaleStart: "Size multiplier when born.",
      scaleEnd: "Size multiplier when it dies.",
      colorStart: "Colour when born.",
      colorEnd: "Colour when it dies.",
      fadeOut: "Fade to transparent over its life.",
      blend: "**add** makes glows (colours add up); **normal** for solid bits.",
      angleMin: "Lowest starting rotation (degrees).",
      angleMax: "Highest starting rotation.",
      spinMin: "Slowest spin (degrees/second).",
      spinMax: "Fastest spin.",
      hframes: "Flipbook frames across the texture.",
      vframes: "Flipbook frames down the texture.",
      animate: "Play the flipbook once over each particle's life (otherwise each picks a frame).",
      texture: "Image for each particle (a soft dot if empty).",
      localCoords: "Particles move with the emitter instead of staying in the world.",
    },
    methods: [{ name: "restart", signature: "restart(): void", doc: "Start over (and turn emitting on). Use it to fire a one-shot again." }],
    signals: [{ name: "finished", signature: "Signal<[]>", doc: "A one-shot has finished and every particle is gone." }],
    example: `// A burst that removes itself (attach to a one-shot Particles2D)
_ready() {
  this.finished.connect(() => this.queueFree());
}`,
  },

  // ---------------------------------------------------------------- 2D physics
  {
    name: "CollisionShape2D",
    extends: "Node2D",
    kind: "node",
    summary: "The shape of a physics body or area. Put one (or more) under a StaticBody2D, RigidBody2D, CharacterBody2D or Area2D.",
    props: {
      shape: "Rectangle, circle or capsule, and its size in pixels.",
      oneWay: "Only block things coming from above: players jump up through it and land on top (jump-through platforms).",
    },
  },
  {
    name: "StaticBody2D",
    extends: "Node2D",
    kind: "node",
    summary: "Something solid: floors, walls, platforms. Give it a CollisionShape2D. Move it from a script or an AnimationPlayer and its collision follows (moving platforms).",
    props: {
      collisionLayer: "Which collision layers this is on (click the numbers). Most things stay on layer 1.",
      collisionMask: "Which layers it collides with. Two things touch when each one's mask includes the other's layer.",
    },
  },
  {
    name: "RigidBody2D",
    extends: "Node2D",
    kind: "node",
    summary: "Moved by physics: falls, bounces, gets pushed. Give it a CollisionShape2D.",
    props: {
      mass: "How heavy it is (heavier things push lighter ones).",
      gravityScale: "1 = normal gravity, 0 = floats, 2 = falls twice as fast.",
      lockRotation: "Never tip over or spin.",
      collisionLayer: "Which collision layers this is on (click the numbers). Most things stay on layer 1.",
      collisionMask: "Which layers it collides with. Two things touch when each one's mask includes the other's layer.",
    },
    methods: [
      { name: "linearVelocity", doc: "Its speed and direction in pixels/second ({x, y}); set it to launch the body." },
      { name: "applyImpulse", signature: "applyImpulse(i: [x, y]): void", doc: "Give it a push." },
      { name: "teleport", signature: "teleport(position: [x, y], rotationDegrees?: number): void", doc: "Move it instantly (don't set position on a rigid body)." },
    ],
  },
  {
    name: "CharacterBody2D",
    extends: "Node2D",
    kind: "node",
    summary: "A body you move from a script (players, enemies). It slides along walls and floors instead of going through them. To jump it somewhere instantly (a respawn), just set `position`.",
    props: {
      collisionLayer: "Which collision layers this is on (click the numbers). Most things stay on layer 1.",
      collisionMask: "Which layers it collides with. Two things touch when each one's mask includes the other's layer.",
    },
    methods: [
      { name: "velocity", doc: "Speed in pixels/second ({x, y}). Set it, then call moveAndSlide." },
      { name: "moveAndSlide", signature: "moveAndSlide(delta: number): void", doc: "Move by velocity × delta, stopping at walls and sliding along them." },
      { name: "isOnFloor", signature: "isOnFloor(): boolean", doc: "Standing on something (after the last moveAndSlide)." },
      { name: "isOnWall", signature: "isOnWall(): boolean", doc: "Touching a wall." },
      { name: "isOnCeiling", signature: "isOnCeiling(): boolean", doc: "Bumped its head." },
      { name: "dropThrough", signature: "dropThrough(seconds = 0.25): void", doc: "Fall through one-way platforms for a moment (Down + Jump)." },
      { name: "riding platforms", doc: "Standing on something that moves (a moving platform, even one moved by an AnimationPlayer) carries the character with it automatically." },
    ],
    example: `import { CharacterBody2D, Input } from "@engine/runtime";

export default class Player extends CharacterBody2D {
  speed = 95;
  gravity = 720;

  _physicsProcess(delta: number) {
    this.velocity.y += this.gravity * delta;
    this.velocity.x = Input.getAxis("move_left", "move_right") * this.speed;
    if (Input.isActionJustPressed("jump") && this.isOnFloor()) this.velocity.y = -265;
    this.moveAndSlide(delta);
  }
}`,
  },
  {
    name: "Area2D",
    extends: "Node2D",
    kind: "node",
    summary: "An invisible zone that notices bodies (and other areas) going in and out: coins, checkpoints, danger zones, sight ranges. Give it a CollisionShape2D.",
    props: {
      collisionLayer: "Which collision layers this is on (click the numbers). Most things stay on layer 1.",
      collisionMask: "Which layers it collides with. Two things touch when each one's mask includes the other's layer.",
    },
    methods: [
      { name: "getOverlappingBodies", signature: "getOverlappingBodies(): Node[]", doc: "Bodies inside it right now." },
      { name: "getOverlappingAreas", signature: "getOverlappingAreas(): Area2D[]", doc: "Other areas overlapping it right now." },
    ],
    signals: [
      { name: "bodyEntered", signature: "Signal<[body: Node]>", doc: "A body came into the area." },
      { name: "bodyExited", signature: "Signal<[body: Node]>", doc: "A body left the area." },
      { name: "areaEntered", signature: "Signal<[area: Area2D]>", doc: "Another area started overlapping (hitboxes vs hurtboxes)." },
      { name: "areaExited", signature: "Signal<[area: Area2D]>", doc: "Another area stopped overlapping." },
    ],
    example: `_ready() {
  this.bodyEntered.connect((body) => {
    if (body.name === "Player") this.queueFree();
  });
}`,
  },

  {
    name: "RayCast2D",
    extends: "Node2D",
    kind: "node",
    summary: "A line that reports what it hits: ledge checks, line of sight, lasers, ground checks. It checks again every time you ask.",
    props: {
      targetPosition: "Where the line ends, relative to this node, in pixels. [0, 50] points 50 px down.",
      collisionMask: "Layers it can hit.",
      enabled: "Whether it checks at all.",
      excludeParent: "Ignore the body it's attached to.",
      hitAreas: "Also hit Area2Ds.",
    },
    methods: [
      { name: "isColliding", signature: "isColliding(): boolean", doc: "Something is in the way." },
      { name: "getCollider", signature: "getCollider(): Node2D | null", doc: "What it hits." },
      { name: "getCollisionPoint", signature: "getCollisionPoint(): {x, y} | null", doc: "Where it hits, in world pixels." },
      { name: "getCollisionNormal", signature: "getCollisionNormal(): {x, y} | null", doc: "Which way the hit surface faces." },
    ],
    example: `// Turn around at the edge of a platform: a RayCast2D "LedgeCheck" pointing down in front of the enemy
if (!this.getNode<RayCast2D>("LedgeCheck")!.isColliding()) this.dir *= -1;`,
  },

  // ---------------------------------------------------------------- 3D
  {
    name: "MeshInstance3D",
    extends: "Node3D",
    kind: "node",
    summary: "A simple 3D shape: box, sphere or plane.",
    props: {
      mesh: "Which shape, and its size.",
      color: "Its colour.",
      castShadow: "Casts shadows (from lights with Shadows on).",
      receiveShadow: "Shows shadows falling on it.",
    },
  },
  {
    name: "ModelInstance3D",
    extends: "Node3D",
    kind: "node",
    summary: "Shows a 3D model file (.glb / .gltf, e.g. exported from Blender) and plays its animations.",
    props: {
      model: "The model file.",
      animation: "Which animation (Blender action) to play.",
      autoplay: "Play it when the game starts.",
      loop: "Repeat the animation.",
      speedScale: "Playback speed.",
      castShadow: "The model's meshes cast shadows.",
      receiveShadow: "The model's meshes show shadows on them.",
    },
    methods: [
      { name: "play", signature: "play(name?: string, fade = 0.2): void", doc: "Play an animation, cross-fading from the current one over `fade` seconds." },
      { name: "stop", signature: "stop(): void", doc: "Stop the animation." },
      { name: "animationNames", signature: "animationNames(): string[]", doc: "The animations in the file." },
    ],
    signals: [{ name: "animationFinished", signature: "Signal<[name: string]>", doc: "A non-looping animation ended." }],
  },
  {
    name: "Camera3D",
    extends: "Node3D",
    kind: "node",
    summary: "What the 3D game shows. Only the one with Current on is used.",
    props: { fov: "Field of view in degrees (bigger = wider).", current: "Use this camera." },
  },
  {
    name: "DirectionalLight3D",
    extends: "Node3D",
    kind: "node",
    summary: "Sunlight: shines in one direction everywhere. Rotate the node to aim it.",
    props: { color: "Light colour.", intensity: "Brightness.", shadows: "Cast shadows." },
  },
  {
    name: "OmniLight3D",
    extends: "Node3D",
    kind: "node",
    summary: "A light bulb: shines in every direction up to its range.",
    props: { color: "Light colour.", intensity: "Brightness.", shadows: "Cast shadows.", range: "How far the light reaches." },
  },
  {
    name: "WorldEnvironment",
    extends: "Node",
    kind: "node",
    summary: "How the 3D world looks: sky or background colour, ambient light, fog, tone mapping and bloom (glow). One per scene.",
    props: {
      background: "**sky** = a gradient sky; **color** = a plain colour.",
      color: "Background colour (when background is color).",
      skyTop: "Sky colour straight up.",
      skyHorizon: "Sky colour at the horizon.",
      skyBottom: "Colour below the horizon.",
      ambientColor: "Soft light that reaches everything.",
      ambientEnergy: "How strong that light is.",
      fog: "Fade far things into the fog colour.",
      fogColor: "Fog colour.",
      fogNear: "Distance where fog starts.",
      fogFar: "Distance where things are fully fogged.",
      toneMapping: "How bright colours are squeezed to the screen: none, aces (filmic) or agx.",
      exposure: "Overall brightness with tone mapping.",
      bloom: "Make bright things glow.",
      bloomStrength: "How strong the glow is.",
      bloomThreshold: "Only things brighter than this (0–1) glow.",
      bloomRadius: "How far the glow spreads.",
    },
  },
  {
    name: "Particles3D",
    extends: "Node3D",
    kind: "node",
    summary: "Particles in 3D: camera-facing sprites (sparks, smoke, magic). Same settings as Particles2D, sizes in world units.",
    props: {
      emitting: "Whether new particles are made.",
      amount: "Particles per lifetime.",
      lifetime: "Seconds each particle lives.",
      oneShot: "Emit one burst, then stop.",
      explosiveness: "0 = evenly, 1 = all at once.",
      direction: "Which way particles go (x, y, z).",
      spread: "Degrees around the direction.",
      speedMin: "Slowest starting speed.",
      speedMax: "Fastest starting speed.",
      gravity: "Constant pull (x, y, z).",
      damping: "Slows particles down.",
      radius: "Start anywhere within this distance.",
      size: "Particle size in world units.",
      scaleStart: "Size when born.",
      scaleEnd: "Size when it dies.",
      colorStart: "Colour when born.",
      colorEnd: "Colour when it dies.",
      fadeOut: "Fade out over its life.",
      blend: "add = glow, normal = solid.",
      angleMin: "Lowest starting rotation.",
      angleMax: "Highest starting rotation.",
      spinMin: "Slowest spin.",
      spinMax: "Fastest spin.",
      hframes: "Flipbook frames across.",
      vframes: "Flipbook frames down.",
      animate: "Play the flipbook over each particle's life.",
      texture: "Image for each particle.",
      localCoords: "Move with the emitter.",
    },
    methods: [{ name: "restart", signature: "restart(): void", doc: "Start over." }],
    signals: [{ name: "finished", signature: "Signal<[]>", doc: "A one-shot finished." }],
  },
  {
    name: "CollisionShape3D",
    extends: "Node3D",
    kind: "node",
    summary: "The shape of a 3D physics body: box, sphere or capsule.",
    props: { shape: "Which shape and its size." },
  },
  { name: "StaticBody3D", extends: "Node3D", kind: "node", summary: "Something solid that doesn't move: floors, walls. Give it a CollisionShape3D." },
  {
    name: "CharacterBody3D",
    extends: "Node3D",
    kind: "node",
    summary: "A body you move from a script: the player, creatures. Give it a CollisionShape3D (a capsule is best). Set `velocity` and call `moveAndSlide(delta)` every physics frame: it slides along walls, walks up small steps and slopes, and stays on the ground going downhill. Add gravity yourself. To jump it somewhere (a respawn), set `position`.",
    props: {},
    methods: [
      { name: "velocity", doc: "Speed and direction in metres per second (x, y, z). Change it, then call moveAndSlide." },
      { name: "moveAndSlide", signature: "moveAndSlide(delta: number): void", doc: "Move by velocity × delta, sliding along whatever it bumps into." },
      { name: "isOnFloor", signature: "isOnFloor(): boolean", doc: "Standing on something: you can jump." },
      { name: "isOnCeiling", signature: "isOnCeiling(): boolean", doc: "Bumped its head." },
      { name: "getFloorNormal", signature: "getFloorNormal(): Vector3", doc: "The way the floor under it faces: (0, 1, 0) on flat ground and in the air. On a slope, its x and z point downhill (for sliding)." },
      { name: "setHeight", signature: "setHeight(height: number): boolean", doc: "Make it shorter or taller, in metres (crouching). The feet stay put and the node doesn't move; its CollisionShape3D changes size. Returns false, changing nothing, when there's no room to stand up." },
    ],
    example: `_physicsProcess(delta: number) {
  this.velocity.y -= 20 * delta; // gravity
  if (this.isOnFloor() && Input.isActionJustPressed("jump")) this.velocity.y = 7;
  this.velocity.x = Input.getAxis("move_left", "move_right") * 5;
  this.moveAndSlide(delta);
}`,
  },
  {
    name: "RigidBody3D",
    extends: "Node3D",
    kind: "node",
    summary: "Moved by 3D physics: falls, rolls, gets pushed.",
    props: { mass: "How heavy it is.", gravityScale: "Gravity multiplier." },
    methods: [
      { name: "linearVelocity", doc: "Speed and direction (a three.js Vector3)." },
      { name: "applyImpulse", signature: "applyImpulse(i: [x, y, z]): void", doc: "Give it a push." },
      { name: "teleport", signature: "teleport(position: [x, y, z]): void", doc: "Move it instantly." },
    ],
    example: `// Jump when Space is pressed
_physicsProcess() {
  if (Input.isActionJustPressed("jump")) this.applyImpulse([0, 5, 0]);
}`,
  },

  {
    name: "Timer",
    extends: "Node",
    kind: "node",
    summary: "Counts down and fires `timeout`. Use it for delays, cooldowns, spawn waves and repeating events. It stops while the game is paused.",
    props: { waitTime: "Seconds until it fires.", oneShot: "Fire once and stop (otherwise it repeats).", autostart: "Start counting when the game starts." },
    methods: [
      { name: "start", signature: "start(seconds?: number): void", doc: "Start (or restart) counting, optionally with a new wait time." },
      { name: "stop", signature: "stop(): void", doc: "Stop counting." },
      { name: "isStopped", signature: "isStopped(): boolean", doc: "Not counting." },
      { name: "timeLeft", doc: "Seconds until it fires (0 when stopped)." },
    ],
    signals: [{ name: "timeout", signature: "Signal<[]>", doc: "The time ran out." }],
    example: `// A Timer child named "SpawnTimer" (Wait Time 3, Autostart on)
_ready() {
  this.getNode<Timer>("SpawnTimer")!.timeout.connect(() => this.spawnEnemy());
}`,
  },

  // ---------------------------------------------------------------- survival
  {
    name: "Inventory",
    extends: "Node",
    kind: "node",
    summary: "A bag of item stacks in numbered slots: the player's backpack, a chest, a furnace's output. Items stack up to their limit (see Items). `changed` fires whenever the contents change, so a HUD can redraw.",
    props: { size: "How many slots.", startWith: 'Items it starts with when the game starts, written like `wood: 5, stone: 2`.' },
    methods: [
      { name: "add", signature: "add(item: string, count = 1): number", doc: "Put items in. Returns how many didn't fit (0 when everything did), so nothing disappears when it's full." },
      { name: "remove", signature: "remove(item: string, count = 1): boolean", doc: "Take items out, but only if there are enough. True when they were taken." },
      { name: "count", signature: "count(item: string): number", doc: "How many of an item it holds." },
      { name: "has", signature: "has(item: string, count = 1): boolean", doc: "Whether it holds at least that many." },
      { name: "isFull", signature: "isFull(): boolean", doc: "No empty slot left." },
      { name: "slots", doc: "The slots in order, each `{ item, count }` or null. Read it to draw an inventory screen." },
      { name: "moveSlot", signature: "moveSlot(from: number, to: number): void", doc: "Move a stack to another slot: joins the same item, or swaps." },
      { name: "setSlot", signature: "setSlot(index: number, slot: { item, count } | null): void", doc: "Put a stack straight into one slot (or null to empty it), replacing what was there. Kept to the item's stack limit. Inventory screens use it." },
      { name: "clear", signature: "clear(): void", doc: "Empty every slot." },
      { name: "toJSON / load", signature: "toJSON() / load(data)", doc: "The contents as plain data and back, for SaveData." },
    ],
    signals: [{ name: "changed", signature: "Signal<[]>", doc: "The contents changed." }],
    example: `const bag = this.getNode<Inventory>("Inventory")!;
const left = bag.add("wood", 3);
if (left > 0) console.log("backpack full!", left, "wood left on the ground");
if (bag.remove("wood", 2)) console.log("used 2 wood");`,
  },
  {
    name: "CraftingStation",
    extends: "Node",
    kind: "node",
    summary: "Something that crafts over time: a furnace, kiln, workbench or anvil. `start` takes a recipe's inputs right away, and after the recipe's time the outputs go into the inventory. If the inventory is full they wait until there's room, so nothing is lost. Several jobs queue up.",
    props: { station: 'Which recipes it makes: those added with this station, like `"furnace"`.' },
    methods: [
      { name: "start", signature: "start(recipe: string, from: Inventory, into = from): boolean", doc: "Begin a recipe, taking its inputs from `from`. False if it's not this station's recipe or the inputs aren't there." },
      { name: "busy", doc: "Something is being made." },
      { name: "current", doc: "The recipe being made now (or null)." },
      { name: "progress", doc: "How far the current job is, 0 to 1. Good for a ProgressBar." },
      { name: "queued", doc: "Jobs waiting behind the current one." },
      { name: "cancel", signature: "cancel(): void", doc: "Stop everything (inputs already taken are not given back)." },
    ],
    signals: [
      { name: "started", signature: "Signal<[id: string]>", doc: "A job began." },
      { name: "crafted", signature: "Signal<[id: string]>", doc: "A job finished and its outputs went into the inventory." },
    ],
    example: `const furnace = this.getNode<CraftingStation>("../Furnace")!;
const bag = this.getNode<Inventory>("Inventory")!;
if (!furnace.start("iron_bar", bag)) console.log("need 2 iron ore and 1 coal");`,
  },
  {
    name: "Stat",
    extends: "Node",
    kind: "node",
    summary: "A number that stays between 0 and a maximum: health, hunger, stamina, oxygen. Change `value` from scripts and it's kept in range. `regen` changes it every second; a negative regen drains it, like hunger. `emptied` and `filled` fire once each time it gets there.",
    props: { max: "The most it can be.", value: "How much there is now (kept between 0 and max).", regen: "Change per second: positive fills it back up, negative drains it." },
    methods: [
      { name: "fraction", doc: "value ÷ max, from 0 to 1. Put it on a ProgressBar." },
      { name: "isEmpty", doc: "value is 0." },
    ],
    signals: [
      { name: "changed", signature: "Signal<[value: number]>", doc: "The value changed." },
      { name: "emptied", signature: "Signal<[]>", doc: "It reached 0 (out of health, starving)." },
      { name: "filled", signature: "Signal<[]>", doc: "It reached its maximum." },
    ],
    example: `// A Stat child named "Health" (Max 10)
const health = this.getNode<Stat>("Health")!;
health.value -= 3; // ouch
health.emptied.connect(() => this.queueFree());`,
  },
  {
    name: "DayNightCycle",
    extends: "CanvasModulate",
    kind: "node",
    summary: "Day and night. It tints the whole 2D world by the time of day: bright at noon, warm at sunrise and sunset, dark blue at night. Because it is a CanvasModulate, PointLight2D torches glow in the dark. Use one per scene.",
    props: {
      dayLength: "Seconds for one whole day and night.",
      time: "The time of day: 0 is midnight, 0.25 is 6 am, 0.5 is noon, 0.75 is 6 pm. Set it to start at a certain time.",
      running: "Time passes. Turn it off to hold the sky still.",
      dayColor: "The tint at midday (white = no change).",
      twilightColor: "The tint around sunrise and sunset.",
      nightColor: "The tint at night.",
    },
    methods: [
      { name: "hour", doc: "The time as an hour, 0 to 24." },
      { name: "isNight", doc: "Between sunset (18:00) and sunrise (6:00)." },
      { name: "day", doc: "Which day it is, starting at 1." },
    ],
    signals: [
      { name: "sunrise", signature: "Signal<[]>", doc: "It's 6 am." },
      { name: "sunset", signature: "Signal<[]>", doc: "It's 6 pm. A good moment to spawn monsters." },
      { name: "newDay", signature: "Signal<[day: number]>", doc: "Midnight passed." },
    ],
    example: `const sky = this.getNode<DayNightCycle>("../DayNight")!;
sky.sunset.connect(() => console.log("night is coming"));
if (sky.isNight) this.speed = 40;`,
  },

  // ---------------------------------------------------------------- animation
  {
    name: "AnimationPlayer",
    extends: "Node",
    kind: "node",
    summary:
      "Plays keyframed animations of any property (position, color, frame, visible…). Select it to open the Animation panel; key properties with 🔑 in the Inspector. Drag a sound file from the FileSystem onto the timeline to play it at that moment (a 🔊 Sounds track).",
    props: {
      animations: "The animations (edit them in the Animation panel).",
      autoplay: "Animation to start when the game starts.",
      speedScale: "Playback speed.",
    },
    methods: [
      { name: "play", signature: "play(name?: string): void", doc: "Play from the start (or resume the current one)." },
      { name: "stop", signature: "stop(reset = false): void", doc: "Stop; with reset, go back to the first frame." },
      { name: "pause", signature: "pause(): void", doc: "Pause where it is." },
      { name: "seek", signature: "seek(time: number, apply = false): void", doc: "Jump to a time (seconds)." },
      { name: "isPlaying", signature: "isPlaying(): boolean", doc: "Whether it's playing." },
      { name: "currentAnimation / currentTime", doc: "What's playing and where." },
    ],
    signals: [{ name: "animationFinished", signature: "Signal<[name: string]>", doc: "A non-looping animation reached its end." }],
    example: `const anim = this.getNode<AnimationPlayer>("AnimationPlayer")!;
anim.play("open");
anim.animationFinished.connect(() => console.log("door open"));`,
  },
  {
    name: "AnimationTree",
    extends: "Node",
    kind: "node",
    summary:
      "A state machine that picks which animation plays. Select it to edit the graph: states (idle, run, jump), and transitions with conditions. Your script only sets parameters.",
    props: {
      target: "What plays the animations: an AnimationPlayer, AnimatedSprite2D or ModelInstance3D (a path like ../Sprite).",
      machine: "The states and transitions (edit them in the State Machine panel).",
      active: "Run the state machine.",
    },
    methods: [
      { name: "set", signature: "set(param: string, value: boolean): void", doc: 'Set a parameter used by conditions, e.g. `set("moving", true)`.' },
      { name: "get", signature: "get(param: string): boolean", doc: "Read a parameter." },
      { name: "travel", signature: "travel(state: string): void", doc: "Jump straight to a state." },
      { name: "currentState", doc: "The state playing now." },
    ],
    signals: [{ name: "stateChanged", signature: "Signal<[from: string, to: string]>", doc: "The state changed." }],
    example: `const tree = this.getNode<AnimationTree>("AnimationTree")!;
tree.set("onFloor", this.isOnFloor());
tree.set("moving", Math.abs(this.velocity.x) > 1);`,
  },

  // ---------------------------------------------------------------- audio
  {
    name: "AudioPlayer",
    extends: "Node",
    kind: "node",
    summary: "Plays a sound (.wav, .mp3, .ogg). Browsers start sound after the player's first click or key press.",
    props: { stream: "The sound file.", volume: "0 = silent, 1 = full.", loop: "Repeat (for music).", autoplay: "Start when the game starts.", bus: 'Which volume group it is in: "sfx" (default), "music", or your own name. Change a whole group with Audio.setBusVolume.', pitch: "Playback speed: 1 = normal, 1.5 = higher and faster, 0.5 = lower and slower.", pitchRandom: "Each play picks a pitch up to this much higher or lower (0.1 = ±10%), so repeated sounds (footsteps, coins) don't get boring." },
    methods: [
      { name: "play", signature: "play(): void", doc: "Play from the start." },
      { name: "stop", signature: "stop(): void", doc: "Stop." },
      { name: "playing", doc: "Whether it's playing." },
    ],
    example: `this.getNode<AudioPlayer>("JumpSound")?.play();`,
  },
  {
    name: "AudioPlayer3D",
    extends: "Node3D",
    kind: "node",
    summary: "A sound that comes from a place in the 3D world: louder when the camera is near.",
    props: { stream: "The sound file.", volume: "0–1.", loop: "Repeat.", autoplay: "Start when the game starts.", bus: 'Which volume group it is in: "sfx" (default), "music", or your own name. Change a whole group with Audio.setBusVolume.', pitch: "Playback speed: 1 = normal, 1.5 = higher and faster, 0.5 = lower and slower.", pitchRandom: "Each play picks a pitch up to this much higher or lower (0.1 = ±10%), so repeated sounds (footsteps, coins) don't get boring." },
    methods: [
      { name: "play", signature: "play(): void", doc: "Play." },
      { name: "stop", signature: "stop(): void", doc: "Stop." },
    ],
  },

  // ---------------------------------------------------------------- UI
  {
    name: "Control",
    extends: "Node",
    kind: "node",
    summary: "Base of all UI. UI is drawn on top of the game and stays put when the camera moves.",
    props: {
      anchor: "Which corner or edge of the screen it sticks to (top-left, center, bottom, …).",
      offset: "Distance from that anchor, in pixels.",
      size: "Width and height (0 = fit the content).",
      visible: "Show or hide it.",
      style: "How it looks: background, textColor, borderColor, borderWidth, radius, padding, fontSize, font, bold, shadow and opacity. Set only what you want to change; the rest stays the node's own look (or the theme's). In code: `$PlayButton.style.background = \"gold\"`.",
      classes: "CSS classes, space-separated (`danger big`). The theme's `.danger` style applies to it, and so does your own CSS. Every UI node also has the class `sp-` and its type, like `sp-Button`.",
    },
    methods: [
      { name: "style", signature: "style.background = \"gold\"", doc: "Change one part of how it looks while the game runs (any of the style names). Set it to None/undefined to go back to the node's own look." },
      { name: "computedStyle", signature: "computedStyle(): StyleValues", doc: "The style it ends up with: the theme for its type, then for its classes, then its own style." },
      { name: "refreshStyle", signature: "refreshStyle(): void", doc: "Put the style on screen again (it happens by itself when the style, classes or theme change)." },
    ],
    example: `const play = this.getNode<Button>("PlayButton")!;
play.style.background = "gold";
play.style.radius = 12;
this.getNode<Label>("Warning")!.classes = "danger";`,
  },
  {
    name: "HtmlBox",
    extends: "Control",
    kind: "node",
    summary: "Your own HTML, for when the other UI nodes aren't enough: a table, a card, a credits page. Style it with its style, the theme, or your own CSS.",
    props: { html: "The HTML inside it.", clickable: "Let the mouse click things inside it (links, buttons). Off: clicks go through to the game." },
    example: `this.getNode<HtmlBox>("Credits")!.html = "<h2>Made by Zeus</h2><p>Thanks for playing!</p>";`,
  },
  { name: "Label", extends: "Control", kind: "node", summary: "Text on screen.", props: { text: "What it says.", fontSize: "Text size.", color: "Text colour." }, example: `this.getNode<Label>("Score")!.text = \`Coins: \${coins}\`;` },
  {
    name: "Button",
    extends: "Control",
    kind: "node",
    summary: "A clickable button.",
    props: { text: "Button text.", fontSize: "Text size." },
    signals: [{ name: "pressed", signature: "Signal<[]>", doc: "It was clicked." }],
    example: `this.getNode<Button>("Play")!.pressed.connect(() => Game.changeScene("scenes/level1.scene.json"));`,
  },
  {
    name: "TouchButton",
    extends: "Control",
    kind: "node",
    summary: "An on-screen button for phones and tablets. Holding it holds an input action, so your scripts don't change: Input.isActionPressed(\"jump\") works for the key and the button.",
    props: {
      action: "The input action it presses (\"jump\", \"shoot\", …).",
      text: "What's written on it.",
      showOn: "touch = only on phones and tablets (always shown in the editor so you can place it); always = on every device.",
    },
    methods: [{ name: "isPressed", signature: "isPressed: boolean", doc: "True while a finger is on it." }],
  },
  {
    name: "VirtualJoystick",
    extends: "Control",
    kind: "node",
    summary: "An on-screen thumb stick for phones and tablets. Pushing it presses the move actions by how far it's pushed, so Input.getAxis works with it.",
    props: {
      leftAction: "Action for pushing left (move_left).",
      rightAction: "Action for pushing right (move_right).",
      upAction: "Action for pushing up (move_forward).",
      downAction: "Action for pushing down (move_back).",
      deadzone: "How far (0–1) it must be pushed before anything happens.",
      showOn: "touch = only on phones and tablets; always = on every device.",
    },
    methods: [{ name: "vector", signature: "vector: {x, y}", doc: "Where it's pushed, from -1 to 1 on each axis (y points down)." }],
  },
  { name: "Panel", extends: "Control", kind: "node", summary: "A coloured box, e.g. behind a score.", props: { color: "Fill colour.", opacity: "0 = see-through, 1 = solid." } },
  { name: "ProgressBar", extends: "Control", kind: "node", summary: "A bar that fills up: health, loading, height.", props: { value: "How full.", max: "Value when it's full.", color: "Fill colour." } },

  // ---------------------------------------------------------------- APIs
  {
    name: "Game",
    kind: "api",
    summary: "The running game: switch scenes, spawn scenes, reach autoloads, pause.",
    methods: [
      { name: "changeScene", signature: "Game.changeScene(path, { fade?, color? }?): Promise<void>", doc: "Swap the current scene for another (autoloads stay). `{ fade: 0.6 }` fades out and back in over 0.6 s through black; `color: \"#fff\"` picks another colour." },
      { name: "reloadScene", signature: "Game.reloadScene({ fade?, color? }?): Promise<void>", doc: "Start the current scene over (fades the same way as changeScene)." },
      { name: "instantiate", signature: "Game.instantiate(path: string): Promise<Node>", doc: "Make a copy of a scene (with its scripts) to add with addChild." },
      { name: "autoload", signature: "Game.autoload<T>(name: string): T | null", doc: "An autoload by name (set them in ⚙ Project → Autoload)." },
      { name: "currentScene", signature: "Game.currentScene: Node | null", doc: "The scene that's running." },
      { name: "physicsFraction", signature: "Game.physicsFraction: number", doc: "How far this frame is between the last physics step and the next, 0 to 1. Physics runs 60 times a second; use this to move a camera smoothly on faster screens." },
      { name: "paused", signature: "Game.paused: boolean", doc: "Pause or unpause (see Node.processMode)." },
      { name: "getNodesInGroup", signature: "Game.getNodesInGroup<T>(group: string): T[]", doc: "Every node in the running game that's in a group." },
    ],
    example: `import { Game, Node2D } from "@engine/runtime";

// Spawn an explosion where this node is
const fx = (await Game.instantiate("scenes/boom.scene.json")) as Node2D;
const { x, y } = this.globalPosition;
fx.position.set(x, y);
Game.currentScene?.addChild(fx);`,
  },
  {
    name: "Input",
    kind: "api",
    summary: "Read the keyboard, mouse and gamepads through named actions (⚙ Project → Input Map), so players can use any of them.",
    methods: [
      { name: "isActionPressed", signature: "Input.isActionPressed(action: string): boolean", doc: "Held down right now." },
      { name: "isActionJustPressed", signature: "Input.isActionJustPressed(action: string): boolean", doc: "Pressed this frame (or this physics step, inside _physicsProcess). Use for jumping and shooting." },
      { name: "isActionJustReleased", signature: "Input.isActionJustReleased(action: string): boolean", doc: "Let go this frame." },
      { name: "getAxis", signature: "Input.getAxis(negative: string, positive: string): number", doc: "-1 to 1 from two actions, e.g. move_left / move_right (analog on sticks)." },
      { name: "getMouseMotion", signature: "Input.getMouseMotion(): { x, y }", doc: "How far the mouse moved this frame, in pixels. Turn the camera by it for mouse look." },
      { name: "captureMouse", signature: "Input.captureMouse(on = true)", doc: "Mouse look: hide the pointer and keep it in the game from the player's next click (browsers need a click). Escape lets go." },
      { name: "isMouseCaptured", signature: "Input.isMouseCaptured(): boolean", doc: "The pointer is locked to the game right now." },
      { name: "getActionStrength", signature: "Input.getActionStrength(action: string): number", doc: "0 to 1 (analog for sticks and triggers)." },
      { name: "isKeyPressed", signature: "Input.isKeyPressed(code: string): boolean", doc: 'A specific key by code, e.g. "KeyW". Prefer actions.' },
      { name: "mousePosition / mouseDelta", doc: "Where the mouse is on the page, and how far it moved this frame." },
      { name: "mouseWorldPosition", signature: "Input.mouseWorldPosition: {x, y}", doc: "Where the mouse is in the 2D world (camera, zoom and screen scaling taken into account)." },
      { name: "pressAction", signature: "Input.pressAction(action, strength = 1)", doc: "Press an action from code (it stays pressed until releaseAction). This is how on-screen controls work." },
      { name: "releaseAction", signature: "Input.releaseAction(action)", doc: "Let go of an action pressed with pressAction." },
      { name: "isTouchscreen", signature: "Input.isTouchscreen(): boolean", doc: "True on phones and tablets." },
      { name: "getBindings", signature: "Input.getBindings(action): string[]", doc: "The keys/buttons bound to an action." },
      { name: "setBindings", signature: "Input.setBindings(action, bindings: string[])", doc: "Change them (for an in-game controls menu)." },
      { name: "captureNextInput", signature: "Input.captureNextInput(): Promise<string | null>", doc: "Wait for the player's next key, click or gamepad button (Escape gives null). It doesn't trigger any action." },
      { name: "saveBindings / loadBindings", signature: "Input.saveBindings() / Input.loadBindings()", doc: "Keep the player's controls between plays (uses SaveData)." },
      { name: "bindingLabel", signature: "Input.bindingLabel(binding): string", doc: 'A friendly name to show: "KeyA" → "A", "ArrowLeft" → "←", "Gamepad:A" → "🎮 A".' },
      { name: "setPointerMapper", signature: "Input.setPointerMapper(fn | null)", doc: "Used by the engine to turn page coordinates into world coordinates; games don't need it." },
    ],
    example: `if (Input.isActionJustPressed("jump")) this.velocity.y = -265;
const x = Input.getAxis("move_left", "move_right");`,
  },
  {
    name: "Audio",
    kind: "api",
    summary: 'Volume for groups of sounds ("buses"). Every AudioPlayer has a bus: "sfx" unless you change it, "music" for music, or any name you like. "master" scales everything.',
    methods: [
      { name: "setBusVolume", signature: "Audio.setBusVolume(bus: string, volume: number): void", doc: "0 = silent, 1 = normal. Sounds already playing change straight away." },
      { name: "getBusVolume", signature: "Audio.getBusVolume(bus: string): number", doc: "The current volume of a bus (1 if never set)." },
      { name: "resetBuses", signature: "Audio.resetBuses(): void", doc: "Every bus back to 1." },
    ],
    example: `Audio.setBusVolume("music", 0.4);
Audio.setBusVolume("master", 0); // mute everything`,
  },
  {
    name: "AStarGrid2D",
    kind: "api",
    summary: "Grid pathfinding: mark walls, then ask for the shortest way around them. Make one from a tilemap with AStarGrid2D.fromTileMap(layer). Good for top-down enemies, tactics games and mazes.",
    methods: [
      { name: "constructor", signature: "new AStarGrid2D(width, height, cellSize = 16, origin = {x: 0, y: 0})", doc: "A grid of width × height cells; cell (0, 0) starts at origin." },
      { name: "fromTileMap", signature: "AStarGrid2D.fromTileMap(layer, { needsGround?, blockers? }?): AStarGrid2D", doc: "Covers the painted area (plus a border) with the layer's solid tiles as walls. Works for square and isometric maps, with the same cell numbers. needsGround: cells with no tile are holes. blockers: other layers (e.g. Walls) whose solid tiles block too. Things built with occupy() block the way." },
      { name: "setSolid", signature: "setSolid(x, y, solid = true): void", doc: "Make a cell a wall (or free it again)." },
      { name: "isSolid", signature: "isSolid(x, y): boolean", doc: "A wall, or outside the grid." },
      { name: "findPath", signature: "findPath(from: {x, y}, to: {x, y}, { allowPartial? }?): {x, y}[]", doc: "World points (cell centres) from start to goal. Empty if there's no way. allowPartial: if the goal is blocked (a chest, a tree), stop at the closest cell you can reach." },
      { name: "findCellPath", signature: "findCellPath(from: Cell, to: Cell, { allowPartial? }?): Cell[]", doc: "The same, in cell numbers. The start may be blocked (you're standing on it)." },
      { name: "layer / blockers / needsGround", signature: "layer: TileMapLayer | null", doc: "Set by fromTileMap. Walls painted later on blockers, and things built later, are noticed straight away." },
      { name: "cellAt / cellCenter", signature: "cellAt(point): Cell / cellCenter(cell): {x, y}", doc: "Convert between world pixels and cells." },
      { name: "inBounds", signature: "inBounds(x, y): boolean", doc: "Whether a cell is on the grid." },
      { name: "diagonal", signature: "diagonal: boolean", doc: "Allow diagonal steps (never squeezing past a wall's corner). Off by default." },
    ],
    example: `const grid = AStarGrid2D.fromTileMap(this.getNode<TileMapLayer>("../Level")!);
const path = grid.findPath(this.globalPosition, player.globalPosition);`,
  },
  {
    name: "reloadShaders",
    kind: "api",
    summary: "Load every .shader file again. The editor does this when you save one, so you rarely need it.",
    methods: [{ name: "reloadShaders", signature: "reloadShaders(): void", doc: "Sprites and ScreenShaders using a shader pick up the new version on the next frame." }],
  },
  {
    name: "loadText",
    kind: "api",
    summary: "Load any text file from the project, e.g. a level written as text or a list of names.",
    methods: [{ name: "loadText", signature: "loadText(path: string): Promise<string>", doc: "The file's text. Fails if the file doesn't exist." }],
    example: `const rows = (await loadText("levels/level1.txt")).split("\\n");`,
  },
  {
    name: "Theme",
    kind: "api",
    summary: "The game's theme: one style for every UI node of a type (\"Button\", \"Label\", \"Control\" for all of them) or with a class (\".danger\"). A node's classes win over its type, and its own style wins over both. Pick a theme file in Project Settings → General → Look, and it's used before the first scene.",
    methods: [
      { name: "set", signature: "Theme.set(theme: Record<string, StyleValues>): void", doc: "Use this theme now (every UI node restyles itself)." },
      { name: "load", signature: "Theme.load(path: string): Promise<void>", doc: "Load a theme file (JSON) and use it." },
      { name: "get", signature: "Theme.get(): Record<string, StyleValues>", doc: "The theme in use." },
      { name: "clear", signature: "Theme.clear(): void", doc: "No theme: every node goes back to its own look." },
      { name: "styleFor", signature: "Theme.styleFor(types: string[], classes: string[]): StyleValues", doc: "The theme's style for a node of these types with these classes." },
      { name: "changed", signature: "Theme.changed: Signal", doc: "Fires when the theme changes." },
    ],
    example: `import { Theme } from "@engine/runtime";

// a dark mode button in a settings menu
Theme.set({ Button: { background: "#222", textColor: "#eee" }, Label: { textColor: "#eee" } });`,
  },
  {
    name: "SaveData",
    kind: "api",
    summary: "Keep progress between plays (best scores, unlocked levels, settings). Values are saved as JSON for this game only.",
    methods: [
      { name: "set", signature: "SaveData.set(key: string, value: unknown): void", doc: "Save a value." },
      { name: "get", signature: "SaveData.get<T>(key: string, fallback: T): T", doc: "Read a value, or the fallback if there's none." },
      { name: "has", signature: "SaveData.has(key: string): boolean", doc: "Whether something is saved under that key." },
      { name: "remove", signature: "SaveData.remove(key: string): void", doc: "Forget one value." },
      { name: "clear", signature: "SaveData.clear(): void", doc: "Forget everything this game saved." },
    ],
    example: `const best = SaveData.get("best", 0);
if (score > best) SaveData.set("best", score);`,
  },
  {
    name: "Rng",
    kind: "api",
    summary: "Seeded random numbers: the same seed always gives the same numbers, so the same seed makes the same world. `new Rng()` with no seed picks one at random (read it back from `seed`).",
    methods: [
      { name: "next", signature: "rng.next(): number", doc: "A number from 0 up to (not including) 1." },
      { name: "int", signature: "rng.int(min, max): number", doc: "A whole number from min to max, both included: `rng.int(1, 6)` is a dice roll." },
      { name: "range", signature: "rng.range(min, max): number", doc: "A number from min up to max." },
      { name: "chance", signature: "rng.chance(p): boolean", doc: "True with probability p: `rng.chance(0.1)` is true about one time in ten." },
      { name: "pick", signature: "rng.pick(list)", doc: "A random item from a list (null if it's empty)." },
      { name: "shuffle", signature: "rng.shuffle(list)", doc: "A shuffled copy of a list (the list itself isn't changed)." },
      { name: "seed", signature: "rng.seed: number", doc: "The seed it started from. Save it to make the same world again." },
    ],
    example: `const rng = new Rng("my world");
const trees = rng.int(5, 10);
if (rng.chance(0.25)) console.log("a rare flower!");
const loot = rng.pick(["coin", "gem", "key"]);`,
  },
  {
    name: "Noise",
    kind: "api",
    summary: "Smooth random noise for terrain, caves, clouds and wobble. Nearby points give nearby values, so it makes hills, not static. Divide positions by a scale: the bigger the scale, the bigger the hills.",
    methods: [
      { name: "get", signature: "noise.get(x, y): number", doc: "The noise at a point, from -1 to 1." },
      { name: "fbm", signature: "noise.fbm(x, y, { octaves?, lacunarity?, gain? }): number", doc: "Several layers of noise, each finer and fainter, for natural-looking terrain. -1 to 1. More octaves, more detail." },
      { name: "get3d", signature: "noise.get3d(x, y, z): number", doc: "3D noise, -1 to 1: caves, ore veins, clouds." },
      { name: "fbm3d", signature: "noise.fbm3d(x, y, z, { octaves?, lacunarity?, gain? }): number", doc: "Layered 3D noise." },
    ],
    example: `const noise = new Noise(42);
// A wobbling light: gentle, never jumpy
this.t += delta;
this.energy = 1 + noise.get(this.t * 2, 0) * 0.2;`,
  },
  {
    name: "noiseMap",
    kind: "api",
    summary: "A whole grid of noise in one call: `height` rows of `width` values from 0 to 1, the same every time for the same seed. Turn the numbers into tiles: water below 0.35, sand below 0.42, grass, then hills.",
    methods: [{ name: "noiseMap", signature: "noiseMap(width, height, { seed?, scale?, octaves? }): number[][]", doc: "`scale` is roughly how many cells wide a hill is (default 16). Read a value with `map[y][x]`." }],
    example: `const map = noiseMap(40, 30, { seed: 7, scale: 10, octaves: 4 });
const ground = this.getNode<TileMapLayer>("Ground")!;
for (let y = 0; y < 30; y++)
  for (let x = 0; x < 40; x++) ground.setCell(x, y, map[y][x] < 0.35 ? 0 : 1); // 0 water, 1 grass`,
  },
  {
    name: "wfcRulesFromExample",
    kind: "api",
    summary: "Learn wave function collapse rules from a small example: which tiles sat next to which, and how often. Paint a little sample in a TileMapLayer, read it with `readGrid`, and let `solveWfc` grow a bigger area that looks like it.",
    methods: [{ name: "wfcRulesFromExample", signature: "wfcRulesFromExample(grid: number[][])", doc: "Rows of tile ids; -1 cells are skipped." }],
    example: `const sample = this.getNode<TileMapLayer>("Sample")!;
const rules = wfcRulesFromExample(sample.readGrid(0, 0, 8, 8));`,
  },
  {
    name: "wfcRulesFromSockets",
    kind: "api",
    summary: "Wave function collapse rules from tiles with labelled edges. Two tiles may be neighbours when the edges that touch have the same label (a road edge meets a road edge). `weight` makes a tile more common.",
    methods: [{ name: "wfcRulesFromSockets", signature: "wfcRulesFromSockets([{ id, up, right, down, left, weight? }, …])", doc: "One entry per tile; edge labels are any text." }],
    example: `const rules = wfcRulesFromSockets([
  { id: 0, up: "grass", right: "grass", down: "grass", left: "grass", weight: 5 },
  { id: 1, up: "grass", right: "road", down: "grass", left: "road" }, // road going left-right
  { id: 2, up: "road", right: "grass", down: "road", left: "grass" }, // road going up-down
]);`,
  },
  {
    name: "solveWfc",
    kind: "api",
    summary: "Wave function collapse: fill a grid with tiles so every pair of neighbours follows the rules. It decides the most certain cell first, then narrows down its neighbours, and starts again on a dead end. Same seed, same result.",
    methods: [
      {
        name: "solveWfc",
        signature: "solveWfc({ width, height, rules, seed?, tries?, fixed? }): number[][] | null",
        doc: "Rows of tile ids, or null if every try hit a dead end. `fixed` is a list of `{ x, y, tile }` cells decided in advance (an entrance, the coast). `tries` defaults to 10.",
      },
    ],
    example: `const rules = wfcRulesFromExample(this.getNode<TileMapLayer>("Sample")!.readGrid(0, 0, 8, 8));
const map = solveWfc({ width: 40, height: 30, rules, seed: 12 });
if (map) this.getNode<TileMapLayer>("Ground")!.paintGrid(map);`,
  },
  {
    name: "modelFromLoom",
    kind: "api",
    summary: "Read the voxel model out of a Loom file (.loom): every voxel object in it, where it sits.",
    methods: [{ name: "modelFromLoom", signature: "modelFromLoom(file: string | object): VoxelModel | null", doc: "The model, or null if the file has no voxel objects." }],
    example: `const model = modelFromLoom(await loadText("models/items/lantern.loom"));`,
  },
  {
    name: "modelGeometry",
    kind: "api",
    summary: "A mesh shape for a voxel model (centred, standing on y = 0, coloured corners; hidden faces left out).",
    methods: [{ name: "modelGeometry", signature: "modelGeometry(model: VoxelModel): THREE.BufferGeometry", doc: "Use it with a material that has vertex colours on." }],
    example: `const mesh = new THREE.Mesh(modelGeometry(model), new THREE.MeshStandardMaterial({ vertexColors: true }));`,
  },
  {
    name: "modelIcon",
    kind: "api",
    summary: "A picture of a voxel model, as a PNG data URL: face on for flat models, a 3/4 view for chunky ones.",
    methods: [{ name: "modelIcon", signature: "modelIcon(model: VoxelModel, px = 64): string | null", doc: "Null where there's no canvas to draw on." }],
    example: `img.src = modelIcon(model, 64) ?? "";`,
  },
  {
    name: "modelBounds",
    kind: "api",
    summary: "How big a voxel model is: its lowest corner and its size, in cubes.",
    methods: [{ name: "modelBounds", signature: "modelBounds(model: VoxelModel): { min: [x, y, z]; size: [x, y, z] }", doc: "Both in cubes (multiply by model.size for metres)." }],
    example: `const { size } = modelBounds(model); // e.g. [16, 16, 2] for a tool`,
  },
  {
    name: "ENGINE_VERSION",
    kind: "api",
    summary: "This Spinneret's version. A game can ask for at least a version in its project.json (`\"engine\": \"0.8.0\"`): an older Spinneret then says to update instead of failing with errors.",
    methods: [{ name: "ENGINE_VERSION", signature: "ENGINE_VERSION: string", doc: "For example \"0.8.1\"." }],
    example: `console.log("Made with Spinneret " + ENGINE_VERSION);`,
  },
  {
    name: "ProjectFiles",
    kind: "api",
    summary: "The game's own project files, while it's played from the editor (Play or the desktop app): a game can save files into its project folder, like a level it made or a building saved as a design. An exported game has no project folder: `canWrite` is false there.",
    methods: [
      { name: "canWrite", signature: "ProjectFiles.canWrite: boolean", doc: "True while the game is played from the editor." },
      { name: "readText", signature: "ProjectFiles.readText(path: string): Promise<string | null>", doc: "A project file as text (a path inside the project, like \"buildings/cottage.json\"), or null if it isn't there." },
      { name: "writeText", signature: "ProjectFiles.writeText(path: string, text: string): Promise<void>", doc: "Save a file into the project (folders are made as needed). Throws when the game isn't played from the editor." },
    ],
    example: `if (ProjectFiles.canWrite) await ProjectFiles.writeText("levels/level1.json", JSON.stringify(level));`,
  },
  {
    name: "isOlderVersion",
    kind: "api",
    summary: "Compare two versions like \"0.7.0\" and \"0.10.0\" (number by number, not as text).",
    methods: [{ name: "isOlderVersion", signature: "isOlderVersion(a: string, b: string): boolean", doc: "True if a is older than b." }],
    example: `isOlderVersion("0.9.0", "0.10.0"); // true`,
  },
  {
    name: "engineTooOld",
    kind: "api",
    summary: "The message to show when a game needs a newer Spinneret than this one (or null if this one is new enough).",
    methods: [{ name: "engineTooOld", signature: "engineTooOld(needed: string): string | null", doc: "needed is the game's project.json \"engine\" version." }],
    example: `const why = engineTooOld("0.8.0"); // null on 0.8.0 or newer`,
  },
  {
    name: "ItemModels",
    kind: "api",
    summary: "What items look like: a voxel model (little coloured cubes, made in Loom) per item, used in the player's hand, on the ground and as the item's picture in the inventory. Flat models (tools, ingots) get a face-on picture like a block game's item sprites; chunky ones a 3/4 view.",
    methods: [
      { name: "load", signature: "ItemModels.load(id: string, path: string): Promise<VoxelModel | null>", doc: "Read an item's model from a Loom file (.loom). Save it again in Loom and press Play to see the change." },
      { name: "set", signature: "ItemModels.set(id: string, model: VoxelModel): void", doc: "Give an item a model: { size (metres per cube), palette: [\"#rrggbb\", …], cells: { \"x,y,z\": colour number (1 = the first colour) } }." },
      { name: "get / has / list", signature: "ItemModels.get(id) / ItemModels.has(id) / ItemModels.list()", doc: "An item's model (or null), whether it has one, and every item that does." },
      { name: "geometry", signature: "ItemModels.geometry(id: string): THREE.BufferGeometry | null", doc: "The model as a mesh shape (centred, standing on y = 0, coloured corners). It's shared: don't dispose it." },
      { name: "icon", signature: "ItemModels.icon(id: string, px = 64): string | null", doc: "The item's picture, as a PNG data URL." },
      { name: "version", signature: "ItemModels.version: number", doc: "Goes up whenever a model changes." },
      { name: "clear", signature: "ItemModels.clear(): void", doc: "Forget every model." },
    ],
    example: `await ItemModels.load("iron_pick", "models/items/iron_pick.loom");
const shape = ItemModels.geometry("iron_pick");`,
  },
  {
    name: "Items",
    kind: "api",
    summary: "The game's list of items: a name, and how many fit in one inventory slot (`maxStack`). Define them once, for example in an autoload's start. Items nobody defined still work, with their id as the name and stacks of 99.",
    methods: [
      { name: "define", signature: 'Items.define({ id, name?, maxStack?, … })', doc: "Add an item. Extra fields (an icon path, food value) are kept, for your own scripts." },
      { name: "get", signature: "Items.get(id)", doc: "An item's definition: `{ id, name, maxStack, … }`." },
      { name: "all", signature: "Items.all()", doc: "Every defined item." },
      { name: "clear", signature: "Items.clear()", doc: "Forget every definition." },
    ],
    example: `Items.define({ id: "wood", name: "Wood", maxStack: 50 });
Items.define({ id: "sword", name: "Iron sword", maxStack: 1 });
Items.define({ id: "berry", name: "Berry", food: 10 });`,
  },
  {
    name: "Recipes",
    kind: "api",
    summary: "The game's crafting recipes: what goes in, what comes out, and optionally which station makes it and how long it takes. Craft by hand with `craft`, or over time at a CraftingStation.",
    methods: [
      { name: "add", signature: "Recipes.add({ id, inputs, outputs, station?, time? })", doc: 'Inputs and outputs are like `{ wood: 2 }`. `station` (like `"furnace"`) means only that CraftingStation makes it; `time` is its seconds there.' },
      { name: "craft", signature: "Recipes.craft(id, inventory): boolean", doc: "Craft right now: takes the inputs and gives the outputs. False, with nothing changed, if the inputs aren't there or the result wouldn't fit." },
      { name: "canCraft", signature: "Recipes.canCraft(id, inventory): boolean", doc: "Whether craft would work." },
      { name: "available", signature: 'Recipes.available(inventory, station = "")', doc: "The recipes you could make right now, by hand or at a station. Good for a crafting menu." },
      { name: "addShaped", signature: "Recipes.addShaped({ id, shape, key, output, station? })", doc: 'A crafting-grid recipe with a shape, like Minecraft\'s. `shape` is rows of characters (a space is an empty cell), `key` says which item each character is, `output` is `{ item, count }`. It matches anywhere in the grid, and mirrored.' },
      { name: "addShapeless", signature: "Recipes.addShapeless({ id, items, output, station? })", doc: "A crafting-grid recipe without a shape: these items, one per cell, in any cells." },
      { name: "matchGrid", signature: 'Recipes.matchGrid(cells, width, station = "")', doc: "What a crafting grid makes: `cells` are the items in it row by row (null for empty), `width` how many across. Gives `{ recipe, output }` or null. The Inventory UI plugin's crafting grid uses this." },
      { name: "get / all / clear", signature: "Recipes.get(id) / Recipes.all() / Recipes.clear()", doc: "Look up, list or forget recipes." },
    ],
    example: `Recipes.add({ id: "planks", inputs: { wood: 1 }, outputs: { plank: 4 } });
Recipes.add({ id: "iron_bar", inputs: { iron_ore: 2, coal: 1 }, outputs: { iron_bar: 1 }, station: "furnace", time: 3 });
// a crafting-grid recipe: three planks across the top, two sticks down the middle
Recipes.addShaped({ id: "wood_pick", shape: ["###", " | ", " | "], key: { "#": "planks", "|": "stick" }, output: { item: "wood_pick", count: 1 } });`,
  },
  {
    name: "definePlugin",
    kind: "api",
    summary: "Write a plugin's main module with this: list the node types the plugin adds, and optionally a `start` function that runs once when the game loads the plugin. See the Plugins guide.",
    methods: [{ name: "definePlugin", signature: "definePlugin({ nodes?, start? })", doc: "`nodes` is a list of node classes (each with a static `typeName`)." }],
    example: `// plugins/weather/main.ts
import { Node2D, definePlugin } from "@engine/runtime";

class Rain extends Node2D {
  static readonly typeName = "Rain";
  strength = 1;
}

export default definePlugin({ nodes: [Rain] });`,
  },
  {
    name: "playSound",
    kind: "api",
    summary: "Play a sound file once, without adding a node: a coin, a click, a hit. For music, or a sound you start and stop, use an AudioPlayer.",
    methods: [{ name: "playSound", signature: "playSound(path, { volume?, bus?, pitch?, pitchRandom? })", doc: "`bus` defaults to \"sfx\". `pitchRandom` (like 0.1) changes the pitch a little each time, so repeats don't sound the same." }],
    example: `playSound("assets/coin.wav");
playSound("assets/hit.wav", { volume: 0.6, pitchRandom: 0.1 });`,
  },
  {
    name: "Physics3D",
    kind: "api",
    summary: "Ask the 3D physics what's along a line: what the player is looking at, line of sight, the ground under something.",
    methods: [
      {
        name: "raycast",
        signature: "Physics3D.raycast(from, to, { exclude? }): { node, position, normal, distance } | null",
        doc: "The first solid thing from `from` to `to` (both { x, y, z }). `exclude` skips a node's own body, usually the player's.",
      },
    ],
    example: `// What is 5 metres in front of the camera?
const cam = this.getNode<Camera3D>("Camera3D")!;
const from = cam.object3d.getWorldPosition(new THREE.Vector3());
const ahead = cam.object3d.getWorldDirection(new THREE.Vector3()).multiplyScalar(5).add(from);
const hit = Physics3D.raycast(from, ahead, { exclude: this });
if (hit) console.log("looking at", hit.node.name);`,
  },
  {
    name: "Physics2D",
    kind: "api",
    summary: "Ask the 2D physics world questions from a script. Positions are world pixels.",
    methods: [
      {
        name: "raycast",
        signature: "Physics2D.raycast(from, to, { mask?, exclude?, includeAreas? })",
        doc: "The first thing along the line from `from` to `to`: `{ node, point, normal, distance }`, or null.",
      },
      { name: "pointQuery", signature: "Physics2D.pointQuery(point, { mask?, exclude?, includeAreas? })", doc: "Everything solid at a point." },
    ],
    example: `// Can the enemy see the player? (nothing solid in between)
const me = this.globalPosition, target = player.globalPosition;
const hit = Physics2D.raycast(me, target, { exclude: [this] });
const canSee = !hit || hit.node === player;`,
  },
  {
    name: "Tween",
    kind: "api",
    summary:
      "Animate any value from code: slide, fade, pop, bob, flash. Make one with `this.tween()`, then chain steps; they run one after another. Tweens pause with their node and stop if it's removed.",
    methods: [
      {
        name: "to",
        signature: "to(target, { prop: value }, seconds, ease = \"linear\")",
        doc: "Change properties of `target` to these values. Numbers, \"#rrggbb\" colours and number lists animate. For a position, tween its x and y: `to(this.position, { x: 100 }, 0.5)`.",
      },
      { name: "parallel", signature: "parallel()", doc: "The next step runs together with the previous one." },
      { name: "delay", signature: "delay(seconds)", doc: "Wait before the next step." },
      { name: "call", signature: "call(fn)", doc: "Run a function at this point." },
      { name: "loop", signature: "loop(times?)", doc: "Repeat the whole tween (no number = forever)." },
      { name: "kill", signature: "kill()", doc: "Stop it where it is." },
      { name: "done", signature: "await tween.done", doc: "Wait for it to finish (or be killed)." },
      {
        name: "eases",
        doc: "linear, inQuad, outQuad, inOutQuad, inCubic, outCubic, inOutCubic, inBack, outBack (overshoots), outElastic (wobbles), outBounce (bounces).",
      },
    ],
    signals: [{ name: "finished", signature: "Signal<[]>", doc: "Every step ran to the end." }],
    example: `// Pop in, wait, shrink away, then remove
this.scale.set(0, 0);
this.tween()
  .to(this.scale, { x: 1, y: 1 }, 0.3, "outBack")
  .delay(1)
  .to(this.scale, { x: 0, y: 0 }, 0.2, "inQuad")
  .call(() => this.queueFree());`,
  },
  {
    name: "Signal",
    kind: "api",
    summary: "Something that happened, that other code can listen for (like Godot signals): Button.pressed, Area2D.bodyEntered, animationFinished. Make your own too.",
    methods: [
      { name: "connect", signature: "signal.connect(fn): () => void", doc: "Listen. Returns a function that stops listening." },
      { name: "disconnect", signature: "signal.disconnect(fn): void", doc: "Stop listening." },
      { name: "emit", signature: "signal.emit(...args): void", doc: "Tell every listener." },
    ],
    example: `import { Node, Signal } from "@engine/runtime";

export default class Health extends Node {
  readonly died = new Signal<[]>();
  hp = 3;

  hurt() {
    this.hp -= 1;
    if (this.hp <= 0) this.died.emit();
  }
}`,
  },
];
