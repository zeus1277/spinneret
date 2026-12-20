import * as THREE from "three";
import type { PropDef } from "../Node";
import { Node } from "../Node";
import { loadShader, buildShaderMaterial, uniformValue, shaderVersion, shaderTime, type ParsedShader, type ShaderValue, type UniformDef } from "../render2d/shader2d";

/**
 * Runs a .shader over the whole screen after everything is drawn: CRT lines, vignette, grayscale when paused…
 * Same format as sprite shaders; TEXTURE is the finished picture. Several run in tree order.
 */
export class ScreenShader extends Node {
  static override readonly typeName: string = "ScreenShader";
  static override props: PropDef[] = [
    ...Node.props,
    { name: "shader", kind: "file", options: [".shader"] },
    { name: "shaderParams", kind: "shaderParams" },
    { name: "enabled", kind: "boolean" },
  ];

  /** Off = skip it (e.g. turn a pause effect on and off). */
  enabled = true;
  shaderParams: Record<string, ShaderValue | string> = {};
  shaderError: string | null = null;
  shaderLoaded: Promise<void> = Promise.resolve();
  /** The material the screen is drawn with (null until the shader loads). */
  material: THREE.ShaderMaterial | null = null;
  private _shader = "";
  private parsed: ParsedShader | null = null;
  private loadedVersion = -1;
  private loadId = 0;
  private probe: THREE.Mesh | null = null;

  get shader(): string {
    return this._shader;
  }
  set shader(path: string) {
    path = path ?? "";
    if (path === this._shader) return;
    this._shader = path;
    this.load();
  }

  private load() {
    const id = ++this.loadId;
    this.loadedVersion = shaderVersion();
    this.parsed = null;
    this.shaderError = null;
    this.material?.dispose();
    this.material = null;
    this.probe = null;
    if (!this._shader) {
      this.shaderLoaded = Promise.resolve();
      return;
    }
    this.shaderLoaded = loadShader(this._shader).then((p) => {
      if (id !== this.loadId) return;
      this.parsed = p;
      if (p.error) this.shaderFailed(p.error);
      else this.material = buildShaderMaterial(p);
    });
  }

  usesShader(): boolean {
    if (this._shader && this.loadedVersion !== shaderVersion()) this.load();
    return !!this.material && !this.shaderError;
  }

  shaderUniforms(): UniformDef[] {
    return this.parsed?.uniforms ?? [];
  }

  setShaderParam(name: string, value: ShaderValue | string | undefined): void {
    const next = { ...this.shaderParams };
    if (value === undefined) delete next[name];
    else next[name] = Array.isArray(value) ? [...value] : value;
    this.shaderParams = next;
  }

  getShaderParam(name: string): ShaderValue | string | undefined {
    if (name in this.shaderParams) return this.shaderParams[name];
    return this.parsed?.uniforms.find((u) => u.name === name)?.default;
  }

  shaderFailed(message: string): void {
    if (this.shaderError === message) return;
    this.shaderError = message;
    console.error(`Screen shader "${this._shader}" on ${this.name}: ${message}`);
  }

  /** Something the engine can compile to check the shader (the screen quad itself belongs to the post-processing). */
  get shaderObject(): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | null {
    if (!this.material) return null;
    this.probe ??= new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    return this.probe as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  }

  /** Fill the built-ins and settings before the screen is drawn (width/height of the picture in pixels). */
  prepare(width: number, height: number): void {
    const m = this.material;
    if (!m || !this.parsed) return;
    const u = m.uniforms;
    u.TIME.value = shaderTime();
    (u.TEXTURE_PIXEL_SIZE.value as THREE.Vector2).set(1 / Math.max(1, width), 1 / Math.max(1, height));
    for (const def of this.parsed.uniforms) if (u[def.name]) u[def.name].value = uniformValue(def, this.shaderParams[def.name]);
  }
}

/** The screen shaders to run this frame, in tree order. */
export function collectScreenShaders(root: Node): ScreenShader[] {
  const out: ScreenShader[] = [];
  const visit = (n: Node) => {
    if (n instanceof ScreenShader && n.enabled && n.usesShader()) out.push(n);
    for (const c of n.children) visit(c);
  };
  visit(root);
  return out;
}
