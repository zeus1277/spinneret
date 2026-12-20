/**
 * Exports of @engine/runtime that are engine plumbing (used by the editor, the player or tests), not something
 * game scripts need. Anything exported that isn't here must have a Script Reference entry; a test checks.
 * Moving something out of here means documenting it.
 */
export const INTERNAL: Record<string, string> = {
  registerKiteLines: "script loader: a compiled Kite script's line map",
  kiteLocation: "error messages: which Kite line an error came from",
  ELEVATION_PROP: "scene: the elevation property's definition",
  collectScreenShaders: "viewport: which screen shaders run this frame",
  setTextLoader: "tests: replace how text files load",
  parseShader: "engine: reads .shader files",
  fragmentSource: "engine: builds the GPU shader",
  buildShaderMaterial: "engine: shader material for sprites and the screen",
  uniformValue: "engine: shader setting → GPU value",
  loadShader: "engine: cached .shader loading",
  collectLighting: "viewport: what to light this frame",
  tileOccluderSegments: "lighting: tile shadow edges",
  shadowTriangles: "lighting: shadow shapes",
  LightRenderer: "viewport: draws the light map",
  setTouchscreenOverride: "editor and tests: force touch controls to show",
  busGain: "audio players: bus × master volume",
  onBusChange: "audio players: re-apply volume when a bus changes",
  setTextRasterizer: "tests: replace how Label2D draws text",
  // F3 debug overlay & parallax drawing
  parallaxCopies: "sprite batcher: where repeating Parallax2D copies go",
  debugStats: "player: F3 overlay numbers",
  collisionOutlines: "player: F3 collision shape drawing",
  CollisionDebugLines: "viewport: F3 collision shape drawing",
  // scene files & loading
  serializeScene: "editor/player: scene files",
  deserializeScene: "editor/player: scene files",
  getPropValue: "editor: Inspector",
  setPropValue: "editor: Inspector",
  propsOf: "editor: Inspector",
  PROCESS_MODE_PROP: "editor: Inspector",
  GROUPS_PROP: "editor: Inspector",
  createNode: "editor: Add Node",
  getNodeType: "editor: Add Node",
  listNodeTypes: "editor: Add Node",
  registerNodeType: "engine: node registry",
  attachScripts: "player: attaches scripts",
  collectInstancePaths: "player: prefabs",
  loadSceneBundle: "player: prefabs",
  createGameRuntime: "player: runs the game (scripts use Game)",
  runPlayer: "player / export entry point",
  SceneTree: "player: runs the tree",
  // resources
  loadJSON: "engine: resources",
  loadModel: "engine: resources",
  loadTexture: "engine: resources",
  reloadTexture: "editor: refresh after edits",
  loadTileSet: "engine: tilesets",
  setJSONLoader: "tests / editor",
  setModelLoader: "tests / editor",
  setTextureLoader: "tests / editor",
  setTextureFilter: "engine: pixel-art filtering",
  setResourceUrlResolver: "editor: dev-server file URLs",
  resolveResourceUrl: "editor: dev-server file URLs",
  // rendering
  Viewport: "player/editor: draws the tree",
  SpriteBatcher: "engine: sprite batching",
  collectDrawables: "engine: draw order",
  collectSprites: "engine: draw order",
  planBatches: "engine: sprite batching",
  MAX_SPRITES: "engine: sprite batching",
  MAX_TEXTURES: "engine: sprite batching",
  camera2dView: "engine: 2D camera",
  computeDisplay: "engine: display scaling",
  EnvironmentParts: "engine: WorldEnvironment rendering",
  findEnvironment: "engine: WorldEnvironment rendering",
  tileUV: "engine: tile drawing",
  mergeRects: "engine: tile collision",
  TILE_CHUNK: "engine: tile drawing",
  frameFor: "engine: particle flipbooks",
  ParticleSim: "engine: particle simulation",
  // physics
  PhysicsWorld: "player: 3D physics",
  PhysicsWorld2D: "player: 2D physics",
  PhysicsBody2D: "engine: base of the 2D bodies (documented via each body)",
  PhysicsBody3D: "engine: base of the 3D bodies (documented via each body)",
  sceneHasPhysics: "player: physics on demand",
  sceneHas2DPhysics: "player: physics on demand",
  PIXELS_PER_METER: "engine: physics scale",
  PHYSICS_STEP: "engine: physics rate (60/s, see _physicsProcess)",
  // animation & audio internals
  sampleTrack: "engine: AnimationPlayer",
  lerpValue: "engine: AnimationPlayer",
  isPlayable: "engine: AnimationTree targets",
  getAudioBackend: "engine: audio",
  setAudioBackend: "tests / custom audio",
  getAudioListener: "engine: 3D audio",
  whenAudioReady: "engine: audio unlock",
  // input
  DEFAULT_INPUT_MAP: "editor: new projects",
  GAMEPAD_BUTTONS: "editor: Input Map",
  ease: "documented on the Tween page (the easing names)",
  // math
  Vec2: "type of Node2D.position/scale (documented with Node2D)",
};

/**
 * Help sections whose heading matches one of these must no longer say "Not yet" — the feature exists now.
 * Add to this list whenever a "Not yet" feature lands.
 */
export const LANDED: RegExp[] = [/wait a few seconds/i, /one-way platforms/i, /moving platform/i, /use the mouse/i, /change the controls/i, /scrolls slower/i, /float away/i];
