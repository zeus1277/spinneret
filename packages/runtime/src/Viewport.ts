import * as THREE from "three";
import { Node } from "./Node";
import { Node3D } from "./nodes/Node3D";
import { Camera3D } from "./nodes/Camera3D";
import { Control } from "./ui/Control";
import { getAudioListener } from "./audio/audio";
import { Node2D } from "./nodes2d/Node2D";
import { Camera2D, camera2dView } from "./nodes2d/Camera2D";
import { Parallax2D } from "./nodes2d/Parallax2D";
import { Sprite2D } from "./nodes2d/Sprite2D";
import { ScreenShader, collectScreenShaders } from "./nodes/ScreenShader";
import { CollisionDebugLines } from "./debug/debugDraw";
import { collectLighting, LightRenderer } from "./render2d/lighting";
import { computeDisplay, type DisplaySettings, type DisplayLayout } from "./display";
import { SpriteBatcher } from "./render2d/SpriteBatcher";
import { EnvironmentParts } from "./environment/EnvironmentParts";
import { findEnvironment, type WorldEnvironment } from "./environment/WorldEnvironment";
import type { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import type { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import type { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import type { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";

/** The bits of THREE.WebGLRenderer the viewport uses (lets tests run without WebGL). */
export type RendererLike = {
  render(scene: THREE.Scene, camera: THREE.Camera): void;
  setSize(width: number, height: number, updateStyle?: boolean): void;
  dispose(): void;
  autoClear?: boolean;
  clearDepth?(): void;
};

export type ViewportOptions = {
  createRenderer?: (canvas: HTMLCanvasElement) => RendererLike;
  /** Game resolution and scaling (from project.json "display"). */
  display?: DisplaySettings;
};

function defaultRenderer(canvas: HTMLCanvasElement): RendererLike {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true });
  r.setPixelRatio(Math.min(globalThis.devicePixelRatio ?? 1, 2));
  // Only lights with Shadows on draw shadow maps, so this costs nothing until one does.
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFSoftShadowMap;
  return r;
}

/** Draws a node tree with three.js. Used by the editor, Play and exported games. */
export class Viewport {
  readonly scene = new THREE.Scene();
  /** 2D things are drawn here, on top of the 3D scene. */
  readonly scene2d = new THREE.Scene();
  /** The camera used for the 2D pass (follows the current Camera2D). */
  readonly camera2d = new THREE.OrthographicCamera(0, 1, 0, 1, -100000, 100000);
  /** Editor: look at 2D through its own camera instead of the game's. */
  camera2dOverride: THREE.OrthographicCamera | null = null;
  draw3D = true;
  draw2D = true;
  display: DisplaySettings | undefined;
  layout: DisplayLayout = computeDisplay(1, 1);
  private canvas: HTMLCanvasElement;
  private attached2d = new Set<THREE.Object3D>();
  /** Draws every Sprite2D in a few batched draw calls. */
  readonly sprites = new SpriteBatcher();
  /** Draw every CollisionShape2D's outline on top (the F3 debug overlay turns this on). */
  showCollisionShapes = false;
  private debugLines: CollisionDebugLines | null = null;
  private lighting: LightRenderer | null = null;
  readonly renderer: RendererLike;
  root: Node;
  /** Set by the editor to draw through its own orbit camera instead of the game's. */
  cameraOverride: THREE.Camera | null = null;
  private defaultCamera = new THREE.PerspectiveCamera(75, 16 / 9, 0.05, 2000);
  private attached = new Set<THREE.Object3D>();
  /** HTML layer over the canvas where UI (Control nodes) is shown. */
  readonly uiLayer: HTMLElement | null = null;
  private uiAttached = new Set<HTMLElement>();
  private aspect = 16 / 9;
  private env: EnvironmentParts;
  /** Bloom: set up the first time a WorldEnvironment turns it on. */
  private post: {
    composer: EffectComposer;
    pass3d: RenderPass;
    pass2d: RenderPass;
    bloom: UnrealBloomPass;
    makeShaderPass(m: THREE.ShaderMaterial): ShaderPass;
    screen: { material: THREE.ShaderMaterial; pass: ShaderPass }[];
  } | null = null;
  private postLoading = false;

  constructor(canvas: HTMLCanvasElement, root: Node, opts: ViewportOptions = {}) {
    this.root = root;
    this.canvas = canvas;
    this.display = opts.display;
    this.renderer = (opts.createRenderer ?? defaultRenderer)(canvas);
    this.defaultCamera.position.set(0, 2, 5);
    this.defaultCamera.lookAt(0, 0, 0);
    // A soft sky/ground light and grey background until a WorldEnvironment says otherwise (like Godot's default).
    this.env = new EnvironmentParts(this.scene);
    this.scene2d.add(this.sprites.group);

    const host = canvas.parentElement;
    if (typeof document !== "undefined" && host) {
      const layer = document.createElement("div");
      Object.assign(layer.style, { position: "absolute", inset: "0", overflow: "hidden", pointerEvents: "none" });
      layer.className = "engine-ui";
      host.appendChild(layer);
      this.uiLayer = layer;
    }
  }

  /** false = UI can't be clicked (the editor uses this so clicks select things instead). */
  setInteractive(on: boolean): void {
    if (this.uiLayer) this.uiLayer.inert = !on;
  }

  activeCamera(): THREE.Camera {
    let found: Camera3D | null = null;
    const visit = (n: Node) => {
      if (found) return;
      if (n instanceof Camera3D && n.current) found = n;
      for (const c of n.children) visit(c);
    };
    visit(this.root);
    return (found as Camera3D | null)?.camera ?? this.defaultCamera;
  }

  /** Make sure every top-level 3D and 2D object is in its three.js scene. */
  sync(): void {
    const tops = new Set<THREE.Object3D>();
    const tops2d = new Set<THREE.Object3D>();
    const visit = (n: Node, in3d: boolean, in2d: boolean) => {
      if (n instanceof Node3D) {
        if (!in3d) tops.add(n.object3d);
        in3d = true;
      } else if (n instanceof Node2D) {
        if (!in2d) tops2d.add(n.object3d);
        in2d = true;
      }
      for (const c of n.children) visit(c, in3d, in2d);
    };
    visit(this.root, false, false);
    const reconcile = (scene: THREE.Scene, before: Set<THREE.Object3D>, now: Set<THREE.Object3D>) => {
      for (const obj of before) if (!now.has(obj) && obj.parent === scene) scene.remove(obj);
      for (const obj of now) if (obj.parent !== scene) scene.add(obj);
    };
    reconcile(this.scene, this.attached, tops);
    reconcile(this.scene2d, this.attached2d, tops2d);
    this.attached = tops;
    this.attached2d = tops2d;
    this.syncUI();
  }

  /** Top-level Controls (no Control above them) live on the UI layer. */
  private syncUI(): void {
    const layer = this.uiLayer;
    if (!layer) return;
    const tops = new Set<HTMLElement>();
    const visit = (n: Node, insideControl: boolean) => {
      if (n instanceof Control) {
        if (!insideControl && n.element) tops.add(n.element);
        insideControl = true;
      }
      for (const c of n.children) visit(c, insideControl);
    };
    visit(this.root, false);
    for (const el of this.uiAttached) if (!tops.has(el) && el.parentElement === layer) el.remove();
    for (const el of tops) if (el.parentElement !== layer) layer.appendChild(el);
    this.uiAttached = tops;
  }

  /** The current Camera2D, if any. */
  activeCamera2D(): Camera2D | null {
    let found: Camera2D | null = null;
    const visit = (n: Node) => {
      if (found) return;
      if (n instanceof Camera2D && n.current) found = n;
      for (const c of n.children) visit(c);
    };
    visit(this.root);
    return found;
  }

  /** Point the 2D camera at what the game should show. */
  private update2DCamera(): THREE.OrthographicCamera {
    if (this.camera2dOverride) return this.camera2dOverride;
    const { viewW, viewH } = this.layout;
    const cam = this.activeCamera2D();
    const v = cam ? camera2dView(cam, viewW, viewH) : { left: 0, right: viewW, top: 0, bottom: viewH };
    const c = this.camera2d;
    // top/bottom swapped on purpose: y points down in 2D.
    c.left = v.left;
    c.right = v.right;
    c.top = v.top;
    c.bottom = v.bottom;
    c.updateProjectionMatrix();
    return c;
  }

  render(): void {
    this.sync();
    const cam = this.cameraOverride ?? this.activeCamera();
    // 3D sound is heard from the camera.
    const ears = getAudioListener();
    if (ears && ears.parent !== cam) cam.add(ears);
    if (cam instanceof THREE.PerspectiveCamera && cam.aspect !== this.aspect) {
      cam.aspect = this.aspect;
      cam.updateProjectionMatrix();
    }
    const env = findEnvironment(this.root);
    this.env.apply(env);
    this.env.follow(cam);
    this.applyToneMapping(env);
    if (this.draw2D) {
      const v = this.update2DCamera();
      followParallax(this.root, { left: v.left, right: v.right, top: v.top, bottom: v.bottom });
      this.sprites.update(this.root);
      this.checkShaders(this.root, v);
      if (this.showCollisionShapes) {
        if (!this.debugLines) this.scene2d.add((this.debugLines = new CollisionDebugLines()).object);
        this.debugLines.update(this.root);
        this.debugLines.object.visible = true;
      } else if (this.debugLines) this.debugLines.object.visible = false;
      // 2D lighting: only when the scene has a CanvasModulate or lights.
      const lit = collectLighting(this.root);
      if (lit && this.renderer instanceof THREE.WebGLRenderer) {
        if (!this.lighting) this.scene2d.add((this.lighting = new LightRenderer()).overlay);
        this.lighting.render(this.renderer, lit, v, this.layout.canvasW, this.layout.canvasH);
      } else if (this.lighting) this.lighting.overlay.visible = false;
    }
    const draw2d = this.draw2D && (this.attached2d.size > 0 || !this.draw3D);

    const screens = collectScreenShaders(this.root);
    for (const sh of screens) this.checkShader(sh, cam);
    const usable = screens.filter((sh) => sh.usesShader());
    const viaPost = !!(env?.bloom || usable.length) && !!this.post;
    this.lighting?.setLinearOutput(viaPost);
    if ((env?.bloom || usable.length) && this.renderWithPost(env, cam, draw2d, usable)) return;
    if (this.draw3D) this.renderer.render(this.scene, cam);
    if (draw2d) {
      const before = this.renderer.autoClear;
      if (this.draw3D) {
        this.renderer.autoClear = false;
        this.renderer.clearDepth?.();
      }
      this.renderer.render(this.scene2d, this.update2DCamera());
      this.renderer.autoClear = before;
    }
  }

  private applyToneMapping(env: WorldEnvironment | null) {
    const r = this.renderer as Partial<THREE.WebGLRenderer>;
    if (!("toneMapping" in r)) return;
    const map = { none: THREE.NoToneMapping, aces: THREE.ACESFilmicToneMapping, agx: THREE.AgXToneMapping } as const;
    r.toneMapping = map[env?.toneMapping ?? "none"];
    r.toneMappingExposure = env?.exposure ?? 1;
  }

  /** Draw 3D, then 2D, then the glow and screen shaders on top. Returns false until the effect code has loaded. */
  private renderWithPost(env: WorldEnvironment | null, cam: THREE.Camera, draw2d: boolean, screens: ScreenShader[]): boolean {
    if (!(this.renderer instanceof THREE.WebGLRenderer)) return false;
    if (!this.post) {
      if (!this.postLoading) {
        this.postLoading = true;
        void this.loadPost(this.renderer);
      }
      return false;
    }
    const post = this.post;
    const { composer, pass3d, pass2d, bloom } = post;
    pass3d.enabled = this.draw3D;
    pass3d.camera = cam;
    pass2d.enabled = draw2d;
    pass2d.camera = this.update2DCamera();
    pass2d.clear = !this.draw3D;
    bloom.enabled = !!env?.bloom;
    if (env) {
      bloom.strength = env.bloomStrength;
      bloom.threshold = env.bloomThreshold;
      bloom.radius = env.bloomRadius;
    }
    // Screen shaders go after the glow and before the final colour conversion, in tree order.
    const want = screens.map((s) => s.material!);
    if (want.length !== post.screen.length || want.some((m, i) => post.screen[i].material !== m)) {
      for (const old of post.screen) composer.removePass(old.pass);
      post.screen = want.map((material) => ({ material, pass: post.makeShaderPass(material) }));
      const at = composer.passes.indexOf(bloom) + 1;
      post.screen.forEach((p, i) => composer.insertPass(p.pass, at + i));
    }
    for (const s of screens) s.prepare(this.layout.canvasW, this.layout.canvasH);
    composer.render();
    return true;
  }

  private async loadPost(renderer: THREE.WebGLRenderer) {
    const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }, { ShaderPass }] = await Promise.all([
      import("three/examples/jsm/postprocessing/EffectComposer.js"),
      import("three/examples/jsm/postprocessing/RenderPass.js"),
      import("three/examples/jsm/postprocessing/UnrealBloomPass.js"),
      import("three/examples/jsm/postprocessing/OutputPass.js"),
      import("three/examples/jsm/postprocessing/ShaderPass.js"),
    ]);
    const composer = new EffectComposer(renderer);
    const pass3d = new RenderPass(this.scene, this.activeCamera());
    const pass2d = new RenderPass(this.scene2d, this.camera2d);
    pass2d.clear = false;
    pass2d.clearDepth = true;
    const size = new THREE.Vector2(this.layout.canvasW, this.layout.canvasH);
    const bloom = new UnrealBloomPass(size, 0.6, 0.4, 0.8);
    composer.addPass(pass3d);
    composer.addPass(pass2d);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
    composer.setSize(this.layout.canvasW, this.layout.canvasH);
    // The picture so far arrives in the shader's TEXTURE.
    const makeShaderPass = (m: THREE.ShaderMaterial) => new ShaderPass(m, "TEXTURE");
    this.post = { composer, pass3d, pass2d, bloom, makeShaderPass, screen: [] };
  }

  /** Compile each new sprite shader once; one that fails goes back to the plain look and says why. */
  private checkShaders(n: Node, cam: THREE.Camera) {
    if (n instanceof Sprite2D) this.checkShader(n, cam);
    for (const c of n.children) this.checkShaders(c, cam);
  }

  private checkShader(n: Sprite2D | ScreenShader, cam: THREE.Camera) {
    {
      const mesh = n.shaderObject;
      if (mesh && !mesh.material.userData.checked && this.renderer instanceof THREE.WebGLRenderer) {
        mesh.material.userData.checked = true;
        const r = this.renderer;
        let failure: string | null = null;
        const before = r.debug.onShaderError;
        r.debug.onShaderError = (gl, program, _vs, fs) => {
          failure = gl.getShaderInfoLog(fs) || gl.getProgramInfoLog(program) || "the shader didn't compile";
        };
        try {
          r.compile(mesh, cam);
          // three.js only checks a program for errors on first use, so use it now, inside our hook.
          (r.properties.get(mesh.material) as { currentProgram?: { getUniforms(): unknown } }).currentProgram?.getUniforms();
        } finally {
          r.debug.onShaderError = before;
        }
        if (failure) n.shaderFailed(readableShaderError(failure));
      }
    }
  }

  /** A point on the page (e.g. the mouse) → 2D world coordinates, through the canvas and the 2D camera. */
  screenToWorld2D(clientX: number, clientY: number): { x: number; y: number } {
    const rect = (this.canvas as { getBoundingClientRect?: () => { left: number; top: number; width: number; height: number } }).getBoundingClientRect?.();
    if (!rect || !rect.width || !rect.height) return { x: clientX, y: clientY };
    const c = this.update2DCamera();
    const nx = (clientX - rect.left) / rect.width;
    const ny = (clientY - rect.top) / rect.height;
    return { x: c.left + nx * (c.right - c.left), y: c.top + ny * (c.bottom - c.top) };
  }

  /** Call with the size of the area the game is shown in. */
  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    const l = (this.layout = computeDisplay(width, height, this.display));
    this.aspect = l.canvasW / l.canvasH;
    this.renderer.setSize(l.canvasW, l.canvasH, false);
    this.post?.composer.setSize(l.canvasW, l.canvasH);
    const style = (this.canvas as { style?: CSSStyleDeclaration }).style;
    if (style && this.display && this.display.stretch !== "none") {
      Object.assign(style, {
        position: "absolute",
        width: `${l.cssW}px`,
        height: `${l.cssH}px`,
        left: `${l.offsetX}px`,
        top: `${l.offsetY}px`,
        imageRendering: this.display.stretch === "pixel" ? "pixelated" : "auto",
      });
    }
  }

  dispose(): void {
    this.post?.composer.dispose();
    this.renderer.dispose();
    this.sprites.dispose();
    this.debugLines?.dispose();
    this.lighting?.dispose();
    this.uiLayer?.remove();
  }
}

function followParallax(n: Node, view: { left: number; right: number; top: number; bottom: number }) {
  if (n instanceof Parallax2D) n.followView(view);
  for (const c of n.children) followParallax(c, view);
}

/** "ERROR: 0:9: 'COLR' : undeclared identifier" → "line 9: 'COLR' : undeclared identifier". */
export function readableShaderError(log: string): string {
  const lines = String(log)
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => /error/i.test(l))
    .map((l) => l.replace(/^ERROR:\s*\d+:(\d+):\s*/i, "line $1: "));
  return lines.join("\n") || String(log).trim();
}
