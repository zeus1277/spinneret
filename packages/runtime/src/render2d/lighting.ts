import * as THREE from "three";
import type { Node } from "../Node";
import { CanvasModulate, PointLight2D, LightOccluder2D } from "../nodes2d/Light2D";
import { TileMapLayer } from "../tiles/TileMapLayer";
import { Node2D } from "../nodes2d/Node2D";

/** An edge that blocks light: x1, y1, x2, y2 in world pixels. */
export type Segment = [number, number, number, number];
export type LightInfo = { x: number; y: number; color: [number, number, number]; energy: number; range: number; falloff: number; shadows: boolean };
export type LightingFrame = { ambient: [number, number, number]; lights: LightInfo[]; segments: Segment[]; tileLayers: TileMapLayer[] };
type Rect = { left: number; right: number; top: number; bottom: number };

/** Colour as 0–1 sRGB numbers (the light map multiplies the finished picture, which is sRGB). */
function rgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex ?? "").trim());
  const n = m ? parseInt(m[1], 16) : 0xffffff;
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const v = new THREE.Vector3();
function world(n: Node2D, x: number, y: number): [number, number] {
  v.set(x, y, 0).applyMatrix4(n.object3d.matrixWorld);
  return [v.x, v.y];
}

/** Edges of an occluder's shape, in world space. */
function occluderSegments(o: LightOccluder2D): Segment[] {
  o.object3d.updateWorldMatrix(true, false);
  const { kind, size } = o.shape;
  const pts: [number, number][] = [];
  if (kind === "rect") {
    const [hw, hh] = [size[0] / 2, size[1] / 2];
    for (const [x, y] of [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]) pts.push(world(o, x, y));
  } else {
    const r = size[0] / 2;
    const straight = kind === "capsule" ? Math.max(0, size[1] / 2 - r) : 0;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      pts.push(world(o, Math.cos(a) * r, Math.sin(a) * r + (Math.sin(a) >= 0 ? straight : -straight)));
    }
  }
  return pts.map((p, i) => {
    const q = pts[(i + 1) % pts.length];
    return [p[0], p[1], q[0], q[1]];
  });
}

/** What the light map needs this frame, or null when the scene has no lighting at all. */
export function collectLighting(root: Node): LightingFrame | null {
  let ambient: [number, number, number] | null = null;
  const lights: LightInfo[] = [];
  const segments: Segment[] = [];
  const tileLayers: TileMapLayer[] = [];
  let any = false;
  const visit = (n: Node) => {
    if (n instanceof Node2D && !n.visible) return;
    if (n instanceof CanvasModulate) {
      if (!n.enabled) return;
      ambient ??= rgb(n.color);
      any = true;
    } else if (n instanceof PointLight2D) {
      any = true;
      if (n.enabled && n.energy > 0 && n.range > 0) {
        n.object3d.updateWorldMatrix(true, false);
        const [x, y] = world(n, 0, 0);
        lights.push({ x, y, color: rgb(n.color), energy: Number(n.energy) || 0, range: Number(n.range) || 0, falloff: Math.max(0.1, Number(n.falloff) || 1), shadows: !!n.shadows });
      }
    } else if (n instanceof LightOccluder2D) {
      segments.push(...occluderSegments(n));
    } else if (n instanceof TileMapLayer && n.castShadows) {
      tileLayers.push(n);
    }
    for (const c of n.children) visit(c);
  };
  visit(root);
  if (!any) return null;
  return { ambient: ambient ?? [1, 1, 1], lights, segments, tileLayers };
}

/** The outside edges of a tilemap's solid tiles inside `area` (edges between two solid tiles don't block anything). */
export function tileOccluderSegments(layer: TileMapLayer, area: Rect): Segment[] {
  const [tw, th] = layer.cellPixelSize;
  const g = layer.globalPosition;
  const solid = (x: number, y: number) => layer.getCell(x, y) >= 0 && layer.isSolid(x, y);
  const out: Segment[] = [];
  if (layer.shape === "isometric") {
    for (const [x, y] of layer.getUsedCells()) {
      if (!solid(x, y)) continue;
      const c = layer.mapToLocal({ x, y });
      const cx = g.x + c.x, cy = g.y + c.y;
      if (cx + tw / 2 < area.left || cx - tw / 2 > area.right || cy + th / 2 < area.top || cy - th / 2 > area.bottom) continue;
      const top: [number, number] = [cx, cy - th / 2], right: [number, number] = [cx + tw / 2, cy];
      const bottom: [number, number] = [cx, cy + th / 2], left: [number, number] = [cx - tw / 2, cy];
      // Clockwise, each edge with the neighbour across it.
      if (!solid(x, y - 1)) out.push([...top, ...right]);
      if (!solid(x + 1, y)) out.push([...right, ...bottom]);
      if (!solid(x, y + 1)) out.push([...bottom, ...left]);
      if (!solid(x - 1, y)) out.push([...left, ...top]);
    }
    return out;
  }
  for (const [x, y] of layer.getUsedCells()) {
    const l = g.x + x * tw, t = g.y + y * th, r = l + tw, b = t + th;
    if (r < area.left || l > area.right || b < area.top || t > area.bottom) continue;
    if (!solid(x, y)) continue;
    if (!solid(x, y - 1)) out.push([l, t, r, t]);
    if (!solid(x + 1, y)) out.push([r, t, r, b]);
    if (!solid(x, y + 1)) out.push([r, b, l, b]);
    if (!solid(x - 1, y)) out.push([l, b, l, t]);
  }
  return out;
}

/**
 * The shadow each edge throws away from the light, as triangles ([x,y] × 3 per triangle), `far` pixels long.
 * Edges go clockwise round their shape (y down), so only the far side of a wall casts: the side facing the light stays lit.
 */
export function shadowTriangles(light: { x: number; y: number }, segments: Segment[], far: number): Float32Array {
  const out = new Float32Array(segments.length * 12);
  let k = 0;
  const push = (dx: number, dy: number, x: number, y: number) => {
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) return [x, y];
    return [x + (dx / len) * far, y + (dy / len) * far];
  };
  for (const [x1, y1, x2, y2] of segments) {
    // Outward normal (y2 - y1, x1 - x2); skip edges that face the light.
    const facing = (y2 - y1) * ((x1 + x2) / 2 - light.x) + (x1 - x2) * ((y1 + y2) / 2 - light.y);
    if (facing <= 0) continue;
    const [fx1, fy1] = push(x1 - light.x, y1 - light.y, x1, y1);
    const [fx2, fy2] = push(x2 - light.x, y2 - light.y, x2, y2);
    out.set([x1, y1, x2, y2, fx2, fy2, x1, y1, fx2, fy2, fx1, fy1], k);
    k += 12;
  }
  return out.subarray(0, k);
}

const lightVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const lightFragment = /* glsl */ `
  uniform vec3 color;
  uniform float falloff;
  varying vec2 vUv;
  void main() {
    float d = length(vUv - 0.5) * 2.0;
    float a = pow(clamp(1.0 - d, 0.0, 1.0), falloff * 1.6);
    gl_FragColor = vec4(color * a, 1.0);
  }
`;
const overlayFragment = /* glsl */ `
  uniform sampler2D lightMap;
  uniform bool linearOutput;
  varying vec2 vUv;
  void main() {
    vec3 f = texture2D(lightMap, vUv).rgb;
    // The light map holds sRGB numbers. A linear picture (post-processing) needs the linear equivalent.
    if (linearOutput) f = pow(f, vec3(2.2));
    gl_FragColor = vec4(f, 1.0);
  }
`;

/**
 * Draws the light map (ambient + every light, with stencil shadows) into a texture, and a full-screen quad
 * that multiplies the 2D picture by it. Add `overlay` to the 2D scene; call render() before drawing it.
 */
export class LightRenderer {
  readonly overlay: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private target = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: true, stencilBuffer: true });
  private scene = new THREE.Scene();
  private light: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private shadow: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private shadowBuf = new Float32Array(0);
  private clearColor = new THREE.Color();

  constructor() {
    this.light = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.ShaderMaterial({
        uniforms: { color: { value: new THREE.Vector3(1, 1, 1) }, falloff: { value: 1 } },
        vertexShader: lightVertex,
        fragmentShader: lightFragment,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
        // Only where no shadow was stamped into the stencil.
        stencilWrite: true,
        stencilWriteMask: 0,
        stencilRef: 0,
        stencilFunc: THREE.EqualStencilFunc,
        stencilFail: THREE.KeepStencilOp,
        stencilZFail: THREE.KeepStencilOp,
        stencilZPass: THREE.KeepStencilOp,
      }),
    );
    this.shadow = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshBasicMaterial({
        colorWrite: false,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
        stencilWrite: true,
        stencilRef: 1,
        stencilFunc: THREE.AlwaysStencilFunc,
        stencilZPass: THREE.ReplaceStencilOp,
      }),
    );
    for (const m of [this.light, this.shadow]) {
      m.frustumCulled = false;
      this.scene.add(m);
    }
    this.light.renderOrder = 1;
    this.overlay = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.ShaderMaterial({
        uniforms: { lightMap: { value: this.target.texture }, linearOutput: { value: false } },
        vertexShader: lightVertex,
        fragmentShader: overlayFragment,
        // result = picture × light map
        blending: THREE.CustomBlending,
        blendSrc: THREE.DstColorFactor,
        blendDst: THREE.ZeroFactor,
        blendEquation: THREE.AddEquation,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.overlay.frustumCulled = false;
    this.overlay.renderOrder = 5e5; // over the game, under the F3 collision outlines
  }

  /** True when the 2D picture is drawn into a linear buffer (bloom / screen shaders), false when straight to the screen. */
  setLinearOutput(linear: boolean): void {
    this.overlay.material.uniforms.linearOutput.value = linear;
  }

  render(renderer: THREE.WebGLRenderer, frame: LightingFrame, cam: THREE.OrthographicCamera, width: number, height: number): void {
    // Half resolution: lights are soft anyway, and it's four times cheaper.
    const w = Math.max(1, Math.ceil(width / 2));
    const h = Math.max(1, Math.ceil(height / 2));
    if (this.target.width !== w || this.target.height !== h) this.target.setSize(w, h);

    const prevTarget = renderer.getRenderTarget();
    const prevAuto = renderer.autoClear;
    renderer.getClearColor(this.clearColor);
    const prevAlpha = renderer.getClearAlpha();

    renderer.setRenderTarget(this.target);
    renderer.autoClear = false;
    renderer.setClearColor(new THREE.Color().setRGB(...frame.ambient, THREE.LinearSRGBColorSpace), 1);
    // The light map holds plain sRGB numbers: no colour conversion on the way in or out.
    renderer.clear(true, true, true);

    for (const l of frame.lights) {
      renderer.clearStencil();
      this.shadow.visible = false;
      if (l.shadows) {
        const area = { left: l.x - l.range, right: l.x + l.range, top: l.y - l.range, bottom: l.y + l.range };
        const segs = frame.segments.slice();
        for (const layer of frame.tileLayers) segs.push(...tileOccluderSegments(layer, area));
        if (segs.length) {
          this.setShadow(shadowTriangles(l, segs, l.range * 4));
          this.shadow.visible = true;
        }
      }
      this.light.position.set(l.x, l.y, 0);
      this.light.scale.set(l.range * 2, l.range * 2, 1);
      this.light.material.uniforms.color.value.set(l.color[0] * l.energy, l.color[1] * l.energy, l.color[2] * l.energy);
      this.light.material.uniforms.falloff.value = l.falloff;
      renderer.render(this.scene, cam);
    }

    renderer.setRenderTarget(prevTarget);
    renderer.setClearColor(this.clearColor, prevAlpha);
    renderer.autoClear = prevAuto;

    // Cover exactly what the camera shows. y points down in 2D, so the quad is flipped to keep uv (0,0) at the bottom.
    this.overlay.position.set((cam.left + cam.right) / 2, (cam.top + cam.bottom) / 2, 0);
    this.overlay.scale.set(cam.right - cam.left, cam.top - cam.bottom, 1);
    this.overlay.visible = true;
  }

  private setShadow(tris: Float32Array) {
    const n = tris.length / 2;
    if (this.shadowBuf.length < n * 3) this.shadowBuf = new Float32Array(Math.max(n * 3, this.shadowBuf.length * 2));
    for (let i = 0; i < n; i++) {
      this.shadowBuf[i * 3] = tris[i * 2];
      this.shadowBuf[i * 3 + 1] = tris[i * 2 + 1];
      this.shadowBuf[i * 3 + 2] = 0;
    }
    const g = this.shadow.geometry;
    const attr = g.getAttribute("position") as THREE.BufferAttribute | undefined;
    if (!attr || attr.array !== this.shadowBuf) g.setAttribute("position", new THREE.BufferAttribute(this.shadowBuf, 3));
    else attr.needsUpdate = true;
    g.setDrawRange(0, n);
  }

  dispose(): void {
    this.target.dispose();
    this.light.geometry.dispose();
    this.light.material.dispose();
    this.shadow.geometry.dispose();
    this.shadow.material.dispose();
    this.overlay.geometry.dispose();
    this.overlay.material.dispose();
  }
}
