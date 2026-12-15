import * as THREE from "three";
import { Node } from "./Node";
import { Node3D } from "./nodes/Node3D";
import { Camera3D } from "./nodes/Camera3D";

/** The bits of THREE.WebGLRenderer the viewport uses (lets tests run without WebGL). */
export type RendererLike = {
  render(scene: THREE.Scene, camera: THREE.Camera): void;
  setSize(width: number, height: number, updateStyle?: boolean): void;
  dispose(): void;
};

export type ViewportOptions = {
  createRenderer?: (canvas: HTMLCanvasElement) => RendererLike;
};

function defaultRenderer(canvas: HTMLCanvasElement): RendererLike {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true });
  r.setPixelRatio(Math.min(globalThis.devicePixelRatio ?? 1, 2));
  return r;
}

/** Draws a node tree with three.js. Used by the editor, Play and exported games. */
export class Viewport {
  readonly scene = new THREE.Scene();
  readonly renderer: RendererLike;
  root: Node;
  /** Set by the editor to draw through its own orbit camera instead of the game's. */
  cameraOverride: THREE.Camera | null = null;
  private defaultCamera = new THREE.PerspectiveCamera(75, 16 / 9, 0.05, 2000);
  private attached = new Set<THREE.Object3D>();
  private aspect = 16 / 9;

  constructor(canvas: HTMLCanvasElement, root: Node, opts: ViewportOptions = {}) {
    this.root = root;
    this.renderer = (opts.createRenderer ?? defaultRenderer)(canvas);
    this.defaultCamera.position.set(0, 2, 5);
    this.defaultCamera.lookAt(0, 0, 0);
    // A soft sky/ground light so scenes without lights aren't pitch black (like Godot's default environment).
    this.scene.background = new THREE.Color("#4d5566");
    this.scene.add(new THREE.HemisphereLight("#dfe8ff", "#3a3530", 0.6));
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

  /** Make sure every top-level Node3D's object is in the three.js scene. */
  sync(): void {
    const tops = new Set<THREE.Object3D>();
    const visit = (n: Node) => {
      if (n instanceof Node3D) {
        tops.add(n.object3d);
        return;
      }
      for (const c of n.children) visit(c);
    };
    visit(this.root);
    for (const obj of this.attached) {
      if (!tops.has(obj) && obj.parent === this.scene) this.scene.remove(obj);
    }
    for (const obj of tops) if (obj.parent !== this.scene) this.scene.add(obj);
    this.attached = tops;
  }

  render(): void {
    this.sync();
    const cam = this.cameraOverride ?? this.activeCamera();
    if (cam instanceof THREE.PerspectiveCamera && cam.aspect !== this.aspect) {
      cam.aspect = this.aspect;
      cam.updateProjectionMatrix();
    }
    this.renderer.render(this.scene, cam);
  }

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    this.aspect = width / height;
    this.renderer.setSize(width, height, false);
  }

  dispose(): void {
    this.renderer.dispose();
  }
}
